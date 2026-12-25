import AVFAudio
import AudioToolbox
import Foundation

private enum JuneAudioError: LocalizedError {
    case invalidPCM, full, denied, noInput, noRecording

    var errorDescription: String? {
        switch self {
        case .invalidPCM: "Unable to play this audio."
        case .full: "Pause while June finishes speaking."
        case .denied: "Allow microphone access in Settings, or type your question."
        case .noInput: "Microphone unavailable. Try typing your question."
        case .noRecording: "No recording. Speak after the microphone opens."
        }
    }
}

// The render thread only copies prepared floats and publishes clock readings.
// All mutation is behind the lock. The audio callback never waits for the UI.
private final class JunePlayback: @unchecked Sendable {
    static let rate = 48_000
    typealias Start = @MainActor (Double) -> Void
    typealias End = @MainActor () -> Void

    private final class Clip {
        let samples: [Float]
        var start: Start?
        let end: End
        var cursor = 0
        var first: Double?
        var last: Double?

        init(_ samples: [Float], _ start: @escaping Start, _ end: @escaping End) {
            self.samples = samples
            self.start = start
            self.end = end
        }
    }

    private let lock = NSLock()
    private var clips: [Clip] = []
    private var queued = 0

    func enqueue(_ pcm: Data, rate: Int, start: @escaping Start, end: @escaping End) throws {
        guard rate == 16_000 || rate == 24_000, !pcm.isEmpty, pcm.count.isMultiple(of: 2),
            pcm.count <= rate * 2 * 30
        else { throw JuneAudioError.invalidPCM }
        // Both supported input rates are integer divisors of the common render clock.
        let step = Self.rate / rate
        let count = pcm.count / 2
        let samples = pcm.withUnsafeBytes { raw in
            [Float](unsafeUninitializedCapacity: count * step) { dest, initialized in
                func value(_ i: Int) -> Float {
                    Float(Int16(littleEndian: raw.loadUnaligned(fromByteOffset: 2 * i, as: Int16.self))) / 32768
                }
                var from = value(0)
                for i in 0..<count {
                    let to = i + 1 < count ? value(i + 1) : from
                    dest[i * step] = from
                    for k in 1..<step { dest[i * step + k] = from + (to - from) * Float(k) / Float(step) }
                    from = to
                }
                initialized = dest.count
            }
        }
        let clip = Clip(samples, start, end)
        try lock.withLock {
            guard clips.count < 64, queued + samples.count <= Self.rate * 60 else { throw JuneAudioError.full }
            queued += samples.count
            clips.append(clip)
        }
    }

    func makeSource(format: AVAudioFormat) -> AVAudioSourceNode {
        AVAudioSourceNode(format: format) { [self] silence, timestamp, frames, data in
            guard let dst = data.pointee.mBuffers.mData else { return kAudio_ParamError }
            let time = timestamp.pointee
            let tick = time.mFlags.contains(.hostTimeValid) ? time.mHostTime : mach_absolute_time()
            let copied = render(
                dst.assumingMemoryBound(to: Float.self), frames: Int(frames),
                host: AVAudioTime.seconds(forHostTime: tick))
            silence.pointee = ObjCBool(copied == 0)
            return noErr
        }
    }

    func render(_ dst: UnsafeMutablePointer<Float>, frames: Int, host: Double) -> Int {
        dst.initialize(repeating: 0, count: frames)
        guard lock.try() else { return 0 }
        defer { lock.unlock() }
        var written = 0
        for clip in clips {
            guard written < frames else { break }
            let n = min(frames - written, clip.samples.count - clip.cursor)
            guard n > 0 else { continue }
            if clip.cursor == 0 { clip.first = host + Double(written) / Double(Self.rate) }
            clip.samples.withUnsafeBufferPointer { samples in
                if let source = samples.baseAddress {
                    (dst + written).update(from: source + clip.cursor, count: n)
                }
            }
            written += n
            clip.cursor += n
            if clip.cursor == clip.samples.count {
                clip.last = host + Double(written) / Double(Self.rate)
            }
        }
        return written
    }

    // Deliver callbacks outside the lock. They can enqueue, interrupt or close.
    @MainActor func pump() -> Bool {
        while true {
            let host = AVAudioTime.seconds(forHostTime: mach_absolute_time())
            let epoch = Date().timeIntervalSince1970 - host
            lock.lock()
            guard let clip = clips.first else {
                lock.unlock()
                return false
            }
            if let first = clip.first, let callback = clip.start {
                clip.start = nil
                lock.unlock()
                callback(epoch + first)
            } else if let last = clip.last, last <= host {
                queued -= clip.samples.count
                clips.removeFirst()
                lock.unlock()
                clip.end()
            } else {
                lock.unlock()
                return true
            }
        }
    }

    var level: Float {
        let host = AVAudioTime.seconds(forHostTime: mach_absolute_time())
        let snapshot: ([Float], Int)? = lock.withLock {
            guard let clip = clips.first, let first = clip.first, host >= first else { return nil }
            return (clip.samples, Int((host - first) * Double(Self.rate)))
        }
        guard let (samples, index) = snapshot, index < samples.count else { return 0 }
        let window = samples[index..<min(samples.count, index + 720)]
        let rms = sqrt(window.reduce(Float.zero) { $0 + $1 * $1 } / Float(window.count))
        return min(1, max(0, (rms - 0.006) * 6))
    }

    func reset() {
        lock.withLock {
            clips.removeAll(keepingCapacity: true)
            queued = 0
        }
    }
}

// AVAudioEngine owns the microphone buffers. Copy the first channel into a bounded
// mono buffer within the tap, then resample once after removing the tap.
private final class JuneCapture: @unchecked Sendable {
    private let lock = NSLock()
    private let input: AVAudioPCMBuffer

    init(rate: Double) throws {
        guard rate.isFinite, (8_000...192_000).contains(rate),
            let format = AVAudioFormat(standardFormatWithSampleRate: rate, channels: 1),
            let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(rate * 15))
        else { throw JuneAudioError.noInput }
        input = buffer
    }

    var tap: AVAudioNodeTapBlock {
        { [self] buffer, _ in
            guard let src = buffer.floatChannelData?[0], lock.try() else { return }
            defer { lock.unlock() }
            let n = min(buffer.frameLength, input.frameCapacity - input.frameLength)
            guard n > 0, let dst = input.floatChannelData?[0] else { return }
            (dst + Int(input.frameLength)).update(from: src, count: Int(n))
            input.frameLength += n
        }
    }

    func pcm() throws -> Data {
        lock.lock()
        defer { lock.unlock() }
        guard input.frameLength > 0,
            let format = AVAudioFormat(
                commonFormat: .pcmFormatInt16, sampleRate: 16000, channels: 1, interleaved: false),
            let output = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: 16000 * 15),
            let converter = AVAudioConverter(from: input.format, to: format)
        else { throw JuneAudioError.noRecording }
        let provider = JuneInput(input)
        var error: NSError?
        let status = converter.convert(to: output, error: &error, withInputFrom: provider.block)
        guard status != .error, error == nil, output.frameLength > 0,
            let samples = output.int16ChannelData?[0]
        else { throw JuneAudioError.noRecording }
        return Data(bytes: samples, count: Int(output.frameLength) * 2)
    }

    // Synchronously consumed by one converter. Signal EOF to drain the resampler.
    private final class JuneInput: @unchecked Sendable {
        private var buffer: AVAudioPCMBuffer?
        init(_ buffer: AVAudioPCMBuffer) { self.buffer = buffer }
        var block: AVAudioConverterInputBlock {
            { [self] _, status in
                guard let buffer else {
                    status.pointee = .endOfStream
                    return nil
                }
                self.buffer = nil
                status.pointee = .haveData
                return buffer
            }
        }
    }
}

#if os(visionOS)
@MainActor final class JuneAudio {
    private let playback = JunePlayback()
    private var engine: AVAudioEngine?
    private var pump: Task<Void, Never>?
    private var mic: AVAudioEngine?
    private var capture: JuneCapture?
    private var cutoff: Task<Void, Never>?
    private var micRequest: UUID?
    private var sessionActive = false
    private var generation = 0
    var level: Float { playback.level }

    func prepare() throws {
        guard engine?.isRunning != true else { return }
        let session = AVAudioSession.sharedInstance()
        if mic == nil { try session.setCategory(.playback, mode: .default, options: [.mixWithOthers]) }
        try session.setActive(true)
        sessionActive = true
        let output = AVAudioEngine()
        guard let format = AVAudioFormat(standardFormatWithSampleRate: Double(JunePlayback.rate), channels: 1)
        else { throw JuneAudioError.invalidPCM }
        let source = playback.makeSource(format: format)
        output.attach(source)
        output.connect(source, to: output.mainMixerNode, format: format)
        output.prepare()
        try output.start()
        engine = output
    }

    func play(
        _ pcm: Data, rate: Int, onStart: @escaping @MainActor (Double) -> Void,
        onEnd: @escaping @MainActor () -> Void
    ) throws {
        try prepare()
        try playback.enqueue(pcm, rate: rate, start: onStart, end: onEnd)
        guard pump == nil else { return }
        let current = generation
        pump = Task { [weak self] in
            while !Task.isCancelled {
                guard let self, self.generation == current else { return }
                if !self.playback.pump() {
                    if self.generation == current { self.pump = nil }
                    return
                }
                try? await Task.sleep(for: .milliseconds(5))
            }
        }
    }

    func interrupt() {
        generation += 1
        pump?.cancel()
        pump = nil
        playback.reset()
        stopMic()
        capture = nil
    }

    func beginMic() async throws {
        interrupt()
        // Releasing push-to-talk during the system prompt cancels this request.
        let request = UUID()
        micRequest = request
        let allowed = await AVAudioApplication.requestRecordPermission()
        guard micRequest == request else { throw CancellationError() }
        micRequest = nil
        try Task.checkCancellation()
        guard allowed else { throw JuneAudioError.denied }
        engine?.stop()
        engine = nil
        let session = AVAudioSession.sharedInstance()
        try session.setCategory(.playAndRecord, mode: .default, options: [.mixWithOthers])
        try session.setActive(true)
        sessionActive = true
        let input = AVAudioEngine()
        let node = input.inputNode
        let format = node.outputFormat(forBus: 0)
        guard format.channelCount > 0, !format.isInterleaved, format.commonFormat == .pcmFormatFloat32
        else { throw JuneAudioError.noInput }
        let recorder = try JuneCapture(rate: format.sampleRate)
        node.installTap(onBus: 0, bufferSize: 1024, format: format, block: recorder.tap)
        do { try input.start() } catch {
            node.removeTap(onBus: 0)
            throw error
        }
        capture = recorder
        mic = input
        cutoff = Task { [weak self] in
            do { try await Task.sleep(for: .seconds(15)) } catch { return }
            self?.stopMic()
        }
    }

    private func stopMic() {
        micRequest = nil
        cutoff?.cancel()
        cutoff = nil
        if let mic {
            mic.stop()
            mic.inputNode.removeTap(onBus: 0)
            self.mic = nil
        }
    }

    func finishMic() throws -> Data {
        stopMic()
        guard let capture else { throw JuneAudioError.noRecording }
        self.capture = nil
        return try capture.pcm()
    }

    func close() {
        interrupt()
        engine?.stop()
        engine = nil
        guard sessionActive else { return }
        sessionActive = false
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }
}
#endif
