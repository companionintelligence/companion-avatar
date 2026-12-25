import Foundation
import RealityKit
import simd

/// swiftc room/June{Motion,Rig,Feet}.swift tests/JuneFeetTests.swift -o /tmp/boot-test
/// /tmp/boot-test /path/to/JuneRoom/June.json
@main struct JuneFeetTests {
    typealias V = SIMD3<Float>
    struct Boot {
        let ball, heel: V
        let heading: simd_quatf
        var doubleContact: Bool { max(heel.y, ball.y) < 0.015 }
        var floor: Float { min(heel.y, ball.y) }

        init(_ frame: [Transform], _ ankle: Int, _ root: V, _ heading: simd_quatf, _ parents: [Int]) {
            var p = V.zero
            var r = simd_quatf(angle: 0, axis: V(0, 1, 0))
            var j = ankle
            while j >= 0 {
                p = frame[j].translation + frame[j].rotation.act(p)
                r = frame[j].rotation * r
                j = parents[j]
            }
            // Two points measured on F07's sole independent of the solver's three probes.
            ball = root + heading.act(p + r.act(V(0.101, 0.105, 0)))
            heel = root + heading.act(p + r.act(V(0.098, -0.061, 0)))
            self.heading = heading * r
        }
        func slip(_ previous: Boot) -> Float {
            let d = ball - previous.ball
            return simd_length(SIMD2(d.x, d.z))
        }
    }

    static func check(_ asset: JuneAsset, _ name: String, _ hz: Int) throws {
        let parents = asset.joints.map(\.parent)
        let names = asset.joints.map(\.name)
        let source = asset.clips[name]!
        let clip = try JuneClip(source, joints: names.count)
        var feet = try JuneFeet(names: names, parents: parents)
        let turning = name.hasPrefix("turn_")
        let dt = 1 / Float(hz)
        let ankles = ["L", "R"].map { names.firstIndex(of: "Bip01_" + $0 + "_Foot")! }
        var last: [(Boot, Boot)] = []
        var beforeDrift: Float = 0
        var afterDrift: Float = 0
        var beforeHeight: Float = 0
        var afterHeight: Float = 0
        var contacts = 0
        let duration = Float(source.frames - 1) / 30
        let initial = asset.joints.map { Transform(translation: V($0.rest[0], $0.rest[1], $0.rest[2])) }
        let total = turning ? duration : duration * 2
        for frame in 0...Int(Float(hz) * total) {
            let t = Float(frame) * dt
            let progress = min(t / duration, 0.9999)
            let yaw: Float = turning ? (name == "turn_left_90" ? 1 : -1) * progress * .pi / 2 : 0
            let heading = simd_quatf(angle: 0.6 + yaw, axis: V(0, 1, 0))
            let current = turning ? clip.sample(phase: progress) : clip.sample(seconds: t)
            var raw = initial
            raw[0].translation = current.position
            for i in raw.indices { raw[i].rotation = current.rotation(i) }
            var pose = raw
            let root = V(-0.7, 0, -3) + heading.act(V(0, 0, source.travel * t / duration))
            feet.apply(to: &pose, root: root, heading: heading, dt: dt)
            for i in pose.indices {
                precondition(pose[i].translation == raw[i].translation)
                precondition(abs(pose[i].rotation.length - 1) < 0.0005)
            }
            let pair = ankles.map {
                (Boot(raw, $0, root, heading, parents), Boot(pose, $0, root, heading, parents))
            }
            for (i, (a, b)) in pair.enumerated() {
                precondition(abs(simd_dot(a.heading.vector, b.heading.vector)) > 0.999)
                precondition(simd_distance(a.ball, b.ball) < 0.080)
                if !last.isEmpty && a.doubleContact && last[i].0.doubleContact {
                    beforeDrift += a.slip(last[i].0)
                    afterDrift += b.slip(last[i].1)
                    beforeHeight += abs(a.floor)
                    afterHeight += abs(b.floor)
                    contacts += 1
                }
            }
            last = pair
        }
        precondition(contacts > 10)
        // Turns release their support anchor earlier when the user changes direction.
        let limit: Float = turning ? 0.50 : 0.25
        precondition(afterDrift < beforeDrift * limit, "planted drift regression in " + name)
        precondition(afterHeight < beforeHeight, "floor contact regression in " + name)
        let k = 1000 / Float(contacts)
        print(
            String(
                format:
                    "%@ at %d Hz, %d planted samples. Mean drift %.3f -> %.3f mm/frame, floor error %.3f -> %.3f mm",
                name, hz, contacts, beforeDrift * k, afterDrift * k, beforeHeight * k, afterHeight * k))
    }

    static func main() throws {
        let url = URL(fileURLWithPath: CommandLine.arguments[1])
        let asset = try JSONDecoder().decode(JuneAsset.self, from: Data(contentsOf: url))
        for clip in ["stroll", "walk", "idle_breathe", "turn_left_90", "turn_right_90"] {
            for hz in [24, 60, 90, 120] { try check(asset, clip, hz) }
        }
        let names = asset.joints.map(\.name)
        var invalidParents = asset.joints.map(\.parent)
        invalidParents[names.firstIndex(of: "Bip01_L_Foot")!] = 0
        do {
            _ = try JuneFeet(names: names, parents: invalidParents)
            preconditionFailure("Unexpected rig was accepted")
        } catch CocoaError.fileReadCorruptFile {}
        var mouth = JuneMouth()
        let jaw = asset.joints.first(where: { $0.name == "Bip01_MJaw" })!.rest
        let lip = asset.joints.first(where: { $0.name == "Bip01_MBottomLip" })!.rest
        let rest = simd_quatf(ix: jaw[3], iy: jaw[4], iz: jaw[5], r: jaw[6])
        mouth.level = 2
        let point = V(lip[0], lip[1], lip[2])
        let talking = mouth.update(0.1, base: rest)
        precondition((0.97...1).contains(mouth.open))
        precondition(talking.act(point).x < rest.act(point).x - 0.015)
        mouth.level = .nan
        for _ in 0..<65 { _ = mouth.update(0.01, base: rest) }
        precondition(mouth.open == 0)
        print("Jaw attack, lower-lip travel, release and invalid level passed")
    }
}
