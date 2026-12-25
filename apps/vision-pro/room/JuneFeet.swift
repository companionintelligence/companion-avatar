import Foundation
import RealityKit
import simd

/// Final pose pass for the Rocketbox rig. World +Y is up and y=0 is the
/// room's local floor. All offsets are in metres, including the boot probes.
struct JuneFeet {
    private var left: Leg
    private var right: Leg

    init(names: [String], parents: [Int]) throws {
        left = try Leg("L", names, parents)
        right = try Leg("R", names, parents)
    }

    mutating func reset() {
        left.release()
        right.release()
    }

    mutating func apply(to pose: inout [Transform], root: SIMD3<Float>, heading: simd_quatf, dt: Float) {
        guard dt.isFinite && dt >= 0 else { return }
        left.solve(&pose, root, heading, dt)
        right.solve(&pose, root, heading, dt)
    }

    #if targetEnvironment(simulator)
        // Read back the solved sole centers for the simulator's floor contact markers.
        func contact(_ index: Int, in pose: [Transform]) -> SIMD3<Float> {
            let leg = index == 0 ? left : right
            var position = SIMD3<Float>.zero
            var rotation = simd_quatf(angle: 0, axis: SIMD3(0, 1, 0))
            func visit(_ i: Int) {
                position += rotation.act(pose[i].translation)
                rotation *= pose[i].rotation
            }
            for i in leg.ancestors { visit(i) }
            visit(leg.thigh)
            visit(leg.calf)
            visit(leg.foot)
            return position + rotation.act(SIMD3(0.100, 0.03, 0))
        }
    #endif

    private struct Leg {
        let thigh, calf, foot, toe: Int
        let ancestors: [Int]
        private var anchor: SIMD2<Float>?
        private var shift = SIMD2<Float>.zero

        init(_ side: String, _ names: [String], _ parents: [Int]) throws {
            let prefix = "Bip01_" + side + "_"
            guard parents.count == names.count,
                let hip = names.firstIndex(of: prefix + "Thigh"),
                let knee = names.firstIndex(of: prefix + "Calf"),
                let ankle = names.firstIndex(of: prefix + "Foot"),
                let tip = names.firstIndex(of: prefix + "Toe0"),
                parents[knee] == hip, parents[ankle] == knee, parents[tip] == ankle
            else { throw CocoaError(.fileReadCorruptFile) }
            (thigh, calf, foot, toe) = (hip, knee, ankle, tip)
            var chain: [Int] = []
            var index = hip
            while parents[index] >= 0 {
                guard parents[index] < index else { throw CocoaError(.fileReadCorruptFile) }
                index = parents[index]
                chain.insert(index, at: 0)
            }
            ancestors = chain
        }

        mutating func release() {
            anchor = nil
            shift = .zero
        }

        mutating func solve(_ pose: inout [Transform], _ root: SIMD3<Float>, _ heading: simd_quatf, _ dt: Float)
        {
            var base = root
            var parent = heading
            for i in ancestors {
                base += parent.act(pose[i].translation)
                parent *= pose[i].rotation
            }
            let hip = base + parent.act(pose[thigh].translation)
            let upper = parent * pose[thigh].rotation
            let lower = upper * pose[calf].rotation
            let shoe = lower * pose[foot].rotation
            let upperBone = upper.act(pose[calf].translation)
            let lowerBone = lower.act(pose[foot].translation)
            let ankle = hip + upperBone + lowerBone
            // The high heel and forefoot have different sole offsets. Track
            // the ball in XZ, allowing the heel to lift during toe-off.
            let heel = ankle + shoe.act(SIMD3(0.099, -0.052, 0))
            let ball = ankle + shoe.act(SIMD3(0.101, 0.112, 0))
            let tip = ankle + shoe.act(pose[toe].translation + pose[toe].rotation.act(SIMD3(0.036, -0.002, 0)))
            let clearance = min(heel.y, ball.y, tip.y)
            let flat = SIMD2(ball.x, ball.z)
            // Separate plant/release thresholds prevent contact chatter.
            if dt > 0.14 || dt == 0 {
                anchor = nil
                shift = .zero
            }
            if clearance > 0.023 { anchor = nil }
            if clearance < 0.010 && anchor == nil { anchor = flat + shift }
            if let locked = anchor, simd_distance(locked, flat) > 0.065 {
                // Redirects and sharp turns must never drag the leg behind the body.
                anchor = nil
            }
            if let locked = anchor {
                shift = locked - flat
            } else {
                shift *= exp(-dt * 31)
            }
            let level = 1 - JuneMotion.ease((clearance - 0.009) / 0.018)
            let vertical = max(-0.014, min(0.038, -clearance * level))
            let offset = SIMD3(shift.x, vertical, shift.y)
            guard simd_length_squared(offset) > 0.00000001 else { return }

            // Solve a two-link chain by the cosine rule. Keep the authored
            // knee plane through flexion and use forward for near-straight legs.
            let a = simd_length(upperBone)
            let b = simd_length(lowerBone)
            let line = ankle + offset - hip
            let distance = simd_length(line)
            guard a > 0.001, b > 0.001, distance > 0.001 else { return }
            let axis = line / distance
            let reach = min(a + b - 0.00001, max(abs(a - b) + 0.00001, distance))
            let along = (a * a - b * b + reach * reach) / (2 * reach)
            let outward = sqrt(max(0, a * a - along * along))
            let forward = heading.act(SIMD3(0, 0, 1))
            let bend = upperBone - (upperBone + lowerBone) * (a / (a + b))
            let hint = bend + forward * max(0, 0.022 - simd_dot(bend, forward))
            let pole = hint - axis * simd_dot(hint, axis)
            guard simd_length_squared(pole) > 1e-9 else { return }
            let nextUpper = axis * along + simd_normalize(pole) * outward
            let nextLower = axis * reach - nextUpper
            let upperWorld = simd_quatf(from: upperBone / a, to: nextUpper / a) * upper
            let lowerWorld = simd_quatf(from: lowerBone / b, to: nextLower / b) * lower
            // Cancel the new calf rotation at the ankle. Sole pitch and toe
            // roll come from the clip, even when the support leg flexes.
            pose[thigh].rotation = simd_normalize(parent.inverse * upperWorld)
            pose[calf].rotation = simd_normalize(upperWorld.inverse * lowerWorld)
            pose[foot].rotation = simd_normalize(lowerWorld.inverse * shoe)
        }
    }
}
