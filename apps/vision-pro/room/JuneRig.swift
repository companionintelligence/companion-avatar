import Foundation
import RealityKit
import simd

#if os(visionOS)
    import UIKit
#endif

struct JuneAsset: Decodable {
    struct Joint: Decodable {
        let name: String
        let parent: Int
        let rest: [Float]
    }
    struct Surface: Decodable {
        let vertices: Data
        let triangles: [UInt32]
        let texture: String
        let alpha: Bool
    }
    struct Samples: Decodable {
        let frames: Int
        let travel: Float
        let values: Data
    }
    let joints: [Joint]
    let parts: [Surface]
    let clips: [String: Samples]
}

struct JuneClip {
    let data: [Float]
    let frames: Int
    let pitch: Int
    let stride: Float
    init(_ source: JuneAsset.Samples, joints: Int) throws {
        frames = source.frames
        pitch = joints * 4 + 3
        data = source.values.withUnsafeBytes { Array($0.bindMemory(to: Float.self)) }
        stride = source.travel
        guard frames > 1 && data.count == frames * pitch else { throw CocoaError(.fileReadCorruptFile) }
    }
    struct Sample {
        let data: [Float]
        let a: Int
        let b: Int
        let factor: Float
        func rotation(_ i: Int) -> simd_quatf {
            func q(_ j: Int) -> simd_quatf {
                let k = j + 3 + i * 4
                return simd_quatf(ix: data[k], iy: data[k + 1], iz: data[k + 2], r: data[k + 3])
            }
            return simd_slerp(q(a), q(b), factor)
        }
        var position: SIMD3<Float> {
            let p = SIMD3(data[a], data[a + 1], data[a + 2])
            return p + factor * (SIMD3(data[b], data[b + 1], data[b + 2]) - p)
        }
    }
    func sample(seconds: Float) -> Sample {
        sample(phase: seconds * 30 / Float(frames - 1))
    }
    func sample(phase: Float) -> Sample {
        let frame = (phase - floor(phase)) * Float(frames - 1)
        let index = min(frames - 2, Int(frame))
        return Sample(data: data, a: index * pitch, b: (index + 1) * pitch, factor: frame - Float(index))
    }
}

/// Drive the Rocketbox jaw from the current playback envelope. Its local +Z
/// hinge opens toward the chin. 0.18 rad matches Female 07's AK_25_JawOpen.
struct JuneMouth {
    var level: Float = 0
    private(set) var open: Float = 0
    mutating func update(_ dt: Float, base: simd_quatf) -> simd_quatf {
        let target = level.isFinite ? min(1, max(0, level)) : 0
        let seconds = dt.isFinite ? max(0, min(dt, 0.12)) : 0
        open += (target - open) * (1 - exp(-seconds / (target > open ? 0.024 : 0.060)))
        if open < 0.0001 { open = 0 }
        return base * simd_quatf(angle: open * 0.18, axis: SIMD3(0, 0, 1))
    }
}

#if os(visionOS)
    @MainActor final class JuneRig {
        let entity = Entity()
        private let surfaces: [ModelEntity]
        private let idle, breath, stroll, walk, greet, present, turnLeft, turnRight: JuneClip
        private let masks: [Float]
        private let neck, jaw: Int
        private var mouth = JuneMouth()
        private var feet: JuneFeet
        #if targetEnvironment(simulator)
            private var contacts = [Entity]()
            func showContacts() {
                for _ in 0..<2 {
                    let shadow = Entity()
                    for k in 0..<4 {
                        let disc = ModelEntity(
                            mesh: .generateCylinder(height: 0.0002, radius: 0.5),
                            materials: [
                                SimpleMaterial(
                                    color: .init(white: 0.015, alpha: 0.19), roughness: 1.0, isMetallic: false)
                            ])
                        disc.scale = SIMD3(0.22 - Float(k) * 0.04, 1, 0.38 - Float(k) * 0.042)
                        disc.position.y = 0.0005 * Float(k)
                        shadow.addChild(disc)
                    }
                    contacts.append(shadow)
                    entity.addChild(shadow)
                }
            }
        #endif
        private let parentChain: [Int]
        private var transforms: [Transform]
        private(set) var motion = JuneMotion()
        func speak(_ level: Float) { mouth.level = level }
        func move(_ p: SIMD2<Float>) { motion.walk(to: p) }
        func reposition(to p: SIMD2<Float>) {
            feet.reset()
            motion.reposition(to: p)
        }
        func stay() { motion.stop() }
        func gesture(_ n: String) { motion.play(n) }
        init() throws {
            let folder = Bundle.main.bundleURL.appendingPathComponent("JuneRoom")
            let source = try JSONDecoder().decode(
                JuneAsset.self, from: Data(contentsOf: folder.appendingPathComponent("June.json")))
            var joints: [MeshResource.Skeleton.Joint] = []
            var bind: [simd_float4x4] = []
            for j in source.joints {
                let v = j.rest
                guard v.count == 7, j.parent < bind.count else { throw CocoaError(.fileReadCorruptFile) }
                let local = Transform(
                    rotation: simd_quatf(ix: v[3], iy: v[4], iz: v[5], r: v[6]),
                    translation: SIMD3(v[0], v[1], v[2]))
                let matrix = j.parent < 0 ? local.matrix : bind[j.parent] * local.matrix
                bind.append(matrix)
                joints.append(
                    .init(
                        name: j.name, parentIndex: j.parent < 0 ? nil : j.parent,
                        inverseBindPoseMatrix: matrix.inverse, restPoseTransform: local))
            }
            let skeleton = MeshResource.Skeleton(id: "June", joints: joints)
            // Keep one validated index buffer per material on the visionOS compositor.
            var models: [ModelEntity] = []
            for s in source.parts {
                let v = s.vertices.withUnsafeBytes { Array($0.bindMemory(to: Float.self)) }
                guard v.count.isMultiple(of: 16) else { throw CocoaError(.fileReadCorruptFile) }
                var xyz: [SIMD3<Float>] = []
                var normals: [SIMD3<Float>] = []
                var uv: [SIMD2<Float>] = []
                var weights: [MeshJointInfluence] = []
                for k in stride(from: 0, to: v.count, by: 16) {
                    xyz.append(SIMD3(v[k], v[k + 1], v[k + 2]))
                    normals.append(SIMD3(v[k + 3], v[k + 4], v[k + 5]))
                    uv.append(SIMD2(v[k + 6], v[k + 7]))
                    for j in 0..<4 {
                        weights.append(.init(jointIndex: Int(v[k + 8 + j]), weight: v[k + 12 + j]))
                    }
                }
                var part = MeshResource.Part(id: s.texture, materialIndex: 0)
                part.positions = .init(xyz)
                part.normals = .init(normals)
                part.textureCoordinates = .init(uv)
                part.triangleIndices = .init(s.triangles)
                part.skeletonID = skeleton.id
                part.jointInfluences = .init(influences: .init(weights), influencesPerVertex: 4)
                guard s.triangles.count.isMultiple(of: 3), !xyz.isEmpty,
                    s.triangles.allSatisfy({ Int($0) < xyz.count })
                else { throw CocoaError(.fileReadCorruptFile) }
                guard
                    let image = UIImage(contentsOfFile: folder.appendingPathComponent(s.texture).path)?.cgImage
                else { throw CocoaError(.fileReadCorruptFile) }
                let texture = try TextureResource(
                    image: image, withName: "June_" + s.texture, options: .init(semantic: .color))
                var mat = PhysicallyBasedMaterial()
                mat.baseColor = .init(texture: .init(texture))
                mat.roughness = .init(floatLiteral: 0.78)
                if s.alpha {
                    mat.faceCulling = .none
                    mat.opacityThreshold = 0.32
                }
                var content = MeshResource.Contents()
                content.skeletons.insert(skeleton)
                content.models.insert(.init(id: "body", parts: [part]))
                content.instances.insert(.init(id: "June", model: "body"))
                let mesh = try MeshResource.generate(from: content)
                let surface = ModelEntity(mesh: mesh, materials: [mat])
                surface.components.set(GroundingShadowComponent(castsShadow: true))
                surface.name = s.texture
                models.append(surface)
            }
            surfaces = models
            guard let model = models.first, models.allSatisfy({ $0.jointNames == model.jointNames }) else {
                throw CocoaError(.fileReadCorruptFile)
            }
            let order = model.jointNames.map { $0.split(separator: "/").last.map(String.init) ?? "" }
            guard order == joints.map({ $0.name }), let index = order.firstIndex(of: "Bip01_Neck") else {
                print("June skeleton order error", order.prefix(5), order.count)
                throw CocoaError(.fileReadCorruptFile)
            }
            guard let jawIndex = order.firstIndex(of: "Bip01_MJaw") else {
                throw CocoaError(.fileReadCorruptFile)
            }
            jaw = jawIndex
            feet = try JuneFeet(names: order, parents: source.joints.map(\.parent))
            neck = index
            var chain: [Int] = []
            var p = joints[index].parentIndex
            while let q = p {
                chain.insert(q, at: 0)
                p = joints[q].parentIndex
            }
            parentChain = chain
            let count = joints.count
            func clip(_ name: String) throws -> JuneClip {
                guard let raw = source.clips[name] else { throw CocoaError(.fileNoSuchFile) }
                return try JuneClip(raw, joints: count)
            }
            idle = try clip("idle")
            breath = try clip("idle_breathe")
            stroll = try clip("stroll")
            walk = try clip("walk")
            greet = try clip("greet")
            present = try clip("present")
            turnLeft = try clip("turn_left_90")
            turnRight = try clip("turn_right_90")
            masks = order.map { name in
                if name.contains("Spine") { return 0.32 }
                if name == "Bip01_Head" || name == "Bip01_Neck" { return 0.48 }
                if ["Clavicle", "UpperArm", "Forearm", "_Hand"].contains(where: name.contains) { return 1 }
                return 0
            }
            transforms = joints.map(\.restPoseTransform)
            entity.name = "June"
            for surface in surfaces { entity.addChild(surface) }
            update(0)
        }
        func update(_ dt: Float) {
            motion.advance(dt, stroll: stroll.stride, walk: walk.stride)
            let m = motion
            let w = m.weight
            let t = m.elapsed
            // Give the compositor time to stage all three surfaces on a cold launch.
            if t < 1.2 || entity.components.has(OpacityComponent.self) {
                if t < 1.2 {
                    entity.components.set(
                        OpacityComponent(opacity: 0.001 + 0.999 * JuneMotion.ease((t - 0.7) / 0.5)))
                } else {
                    entity.components.remove(OpacityComponent.self)
                }
            }
            let rest = idle.sample(seconds: t)
            let inhale = breath.sample(seconds: t * 0.78)
            // Align the planted right foot (neutral crossing at frames 2/42 and 0/36).
            let slow = stroll.sample(phase: m.cycle + 2.0 / 42)
            let fast = walk.sample(phase: m.cycle)
            let turn = (m.turnSpan > 0 ? turnLeft : turnRight).sample(phase: 0.15 + 0.66 * m.turnPhase)
            let pivot = m.turnWeight * (1 - w)
            let brisk = m.brisk
            let overlay = m.gesture.map { ($0 == "greet" ? greet : present).sample(seconds: m.gestureAge) }
            let blend = m.gestureWeight
            let sway: Float = 0.23 + 0.13 * sin(t * 0.97)
            for i in transforms.indices {
                let a = simd_slerp(rest.rotation(i), inhale.rotation(i), sway)
                let b = simd_slerp(slow.rotation(i), fast.rotation(i), brisk)
                var q = simd_slerp(a, b, w)
                if pivot > 0 { q = simd_slerp(q, turn.rotation(i), pivot) }
                if let overlay, masks[i] > 0 {
                    q = simd_slerp(q, overlay.rotation(i), blend * masks[i] * (1 - 0.22 * w))
                }
                transforms[i].rotation = q
            }
            let stand = rest.position + (inhale.position - rest.position) * sway
            let move = slow.position + (fast.position - slow.position) * brisk
            let hips = stand + (move - stand) * w
            transforms[0].translation = hips + (turn.position - hips) * pivot
            var parent = simd_quatf(angle: 0, axis: SIMD3(0, 1, 0))
            for i in parentChain { parent *= transforms[i].rotation }
            let look = simd_quatf(angle: m.lead, axis: SIMD3(0, 1, 0))
            transforms[neck].rotation = parent.inverse * look * parent * transforms[neck].rotation
            entity.position = SIMD3(m.point.x, 0, m.point.y)
            entity.orientation = simd_quatf(angle: m.yaw, axis: SIMD3(0, 1, 0))
            transforms[jaw].rotation = mouth.update(dt, base: transforms[jaw].rotation)
            feet.apply(to: &transforms, root: entity.position, heading: entity.orientation, dt: dt)
            #if targetEnvironment(simulator)
                for (index, shadow) in contacts.enumerated() {
                    let point = feet.contact(index, in: transforms)
                    shadow.position = SIMD3(point.x, 0.0005, point.z)
                    shadow.components.set(OpacityComponent(opacity: min(1, max(0, 1 - point.y / 0.16))))
                }
            #endif
            for surface in surfaces { surface.jointTransforms = transforms }
        }
    }
#endif
