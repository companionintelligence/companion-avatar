import AVFAudio
import Foundation

// The runner compiles this with JuneAudio in a single file for private access.
// No microphone, network or physical speakers are used.

@main struct JuneAudioTests {
    @MainActor static func main() throws {
        try Mixer.check()
        let playback = JunePlayback()

        var order = [Int]()
        var times = [Double]()
        func integers(_ samples: [Int16]) -> Data { samples.withUnsafeBytes { Data($0) } }
        let words = integers([0, 16384, -16384, 8192])
        try playback.enqueue(
            words, rate: 16_000,
            start: {
                times.append($0)
                order.append(1)
            }, end: { order.append(2) })
        try playback.enqueue(
            words, rate: 24_000,
            start: {
                times.append($0)
                order.append(3)
            }, end: { order.append(4) })
        let host = AVAudioTime.seconds(forHostTime: mach_absolute_time()) - 1
        let epoch = Date().timeIntervalSince1970
        var dst = [Float](repeating: 99, count: 23)
        let first = playback.render(&dst, frames: 7, host: host)
        let next = dst.withUnsafeMutableBufferPointer { buf in
            playback.render(buf.baseAddress! + 7, frames: 16, host: host + 7 / 48_000.0)
        }
        precondition(first == 7 && next == 13 && dst[3] == 0.5 && dst[6] == -0.5 && dst[14] == 0.5)
        precondition(dst[20...].allSatisfy { $0 == 0 })
        precondition(!playback.pump() && order == [1, 2, 3, 4])
        precondition(abs(times[0] - epoch + 1) < 0.2)
        let delta = times[1] - times[0]
        precondition(abs(delta - 12 / 48_000.0) < 0.00001)
        print("16 kHz -> 24 kHz gapless scheduling across callback boundaries. Start offset seconds", delta)
        try playback.enqueue(
            integers(Array(repeating: 4000, count: 24_000)), rate: 24000, start: { _ in order.append(5) },
            end: { order.append(6) })
        var loud = [Float](repeating: 0, count: 48000)
        let now = AVAudioTime.seconds(forHostTime: mach_absolute_time())
        _ = playback.render(&loud, frames: loud.count, host: now)
        precondition(playback.pump() && order.last == 5 && playback.level > 0.4 && playback.level < 1)
        playback.reset()
        precondition(
            playback.render(&dst, frames: dst.count, host: now) == 0 && !playback.pump() && playback.level == 0)
        precondition(order.last == 5 && dst.allSatisfy { $0 == 0 })
        print("Envelope, callback ordering, cancel and silence passed")
        for (rate, raw) in [
            (8000, words), (24000, Data()), (24000, Data([0])), (16000, Data(count: 16000 * 2 * 31)),
        ] {
            do {
                try playback.enqueue(raw, rate: rate, start: { _ in }, end: {})
                fatalError("Accepted invalid PCM")
            } catch JuneAudioError.invalidPCM {}
        }
        print("Malformed, oversized and unsupported PCM rejected")
        for rate: Double in [16000, 44100, 48000] {
            let format = AVAudioFormat(standardFormatWithSampleRate: rate, channels: 1)!
            let stamp = AVAudioTime(sampleTime: 0, atRate: rate)
            let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(rate))!
            buffer.frameLength = buffer.frameCapacity
            let channel = buffer.floatChannelData![0]
            for i in 0..<Int(rate) { channel[i] = Float(sin(2 * Double.pi * Double(i) * 1000.0 / rate) * 0.6) }
            for seconds in [1, 16] {
                let capture = try JuneCapture(rate: rate)
                for _ in 0..<seconds { capture.tap(buffer, stamp) }
                let pcm = try capture.pcm()
                let output = pcm.withUnsafeBytes { raw in Array(raw.bindMemory(to: Int16.self)) }
                let crosses = zip(output, output.dropFirst()).reduce(0) { $0 + ($1.0 <= 0 && $1.1 > 0 ? 1 : 0) }
                print(
                    "Synthetic source", Int(rate), "Hz", seconds, "seconds -> 16 kHz samples", output.count,
                    "1 kHz pulses", crosses)
                precondition(abs(output.count - min(seconds, 15) * 16000) <= 32)
                precondition(abs(crosses - min(seconds, 15) * 1000) <= 2)
            }
        }
        print("All pure playback and input conversion tests passed")
    }
}

private struct Mixer {
    @MainActor static func check() throws {
        let playback = JunePlayback()
        let format = AVAudioFormat(standardFormatWithSampleRate: 48_000, channels: 1)!
        let engine = AVAudioEngine()
        let source = playback.makeSource(format: format)
        engine.attach(source)
        #if compiler(>=6.4)
            if #available(macOS 27, *) {
                try engine.connectNode(source, to: engine.mainMixerNode, format: format)
            } else {
                engine.connect(source, to: engine.mainMixerNode, format: format)
            }
        #else
            engine.connect(source, to: engine.mainMixerNode, format: format)
        #endif
        let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: 512)!
        try engine.enableManualRenderingMode(.offline, format: format, maximumFrameCount: 512)
        engine.prepare()
        try engine.start()
        defer { engine.stop() }
        let rates = [16_000, 24_000, 16_000, 24_000]
        var events = [Int]()
        for (i, rate) in rates.enumerated() {
            let words = Array(repeating: Int16((i + 1) * 4096), count: rate / 100)
            let raw = words.withUnsafeBytes { Data($0) }
            try playback.enqueue(
                raw, rate: rate, start: { _ in events.append(2 * i) }, end: { events.append(2 * i + 1) })
        }
        var pcm = [Float]()
        for _ in 0..<5 {
            let result = try engine.renderOffline(512, to: buffer)
            precondition(result == .success)
            pcm.append(
                contentsOf: UnsafeBufferPointer(
                    start: buffer.floatChannelData![0], count: Int(buffer.frameLength)))
        }
        precondition(pcm.count == 2560)
        for (i, v) in pcm.enumerated() {
            let expected: Float = i < 1920 ? Float(1 + i / 480) * 0.125 : 0
            precondition(abs(v - expected) < 0.0001, "Unexpected sample at \(i): \(v)")
        }
        Thread.sleep(forTimeInterval: 0.03)
        _ = playback.pump()
        precondition(events == Array(0..<8))
        print(
            "AVAudioEngine offline render passed: 4 x mixed 16/24 kHz, 1920 nonzero samples, 640 trailing silence samples, 8 callbacks delivered in order."
        )
    }
}
