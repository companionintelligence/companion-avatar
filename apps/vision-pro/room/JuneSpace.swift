import RealityKit
import SwiftUI

@MainActor struct RoomEntry: ViewModifier {
    @Environment(\.openImmersiveSpace) private var openSpace
    @Environment(\.dismissWindow) private var dismissWindow
    @State private var opening = false
    @State private var failed = false
    let windowID: String

    #if targetEnvironment(simulator)
        private static var didStartCheck = false
    #endif
    private func enter() async {
        guard !opening else { return }
        opening = true
        defer { opening = false }
        switch await openSpace(id: "JuneRoom") {
        case .opened: dismissWindow(id: windowID)
        case .userCancelled: break
        default: failed = true
        }
    }
    func body(content: Content) -> some View {
        content
            .ornament(attachmentAnchor: .scene(.bottom), contentAlignment: .top) {
                Button {
                    Task { await enter() }
                } label: {
                    Label(opening ? "Opening room…" : "Bring June into my room", systemImage: "figure.walk")
                        .padding(.horizontal, 14)
                }
                .disabled(opening)
                .padding(9).glassBackgroundEffect(in: Capsule())
                .padding(.top, 16)
            }
            .alert("Room unavailable", isPresented: $failed) {
                Button("OK") {}
            } message: {
                Text("Close any other immersive space and try again.")
            }
            #if targetEnvironment(simulator)
                .task {
                    if CommandLine.arguments.contains("--june-room-check") && !Self.didStartCheck {
                        try? await Task.sleep(for: .seconds(2))
                        guard !Task.isCancelled else { return }
                        Self.didStartCheck = true
                        await enter()
                    }
                }
            #endif
    }
}

@MainActor private final class JuneScene: ObservableObject {
    @Published var state = "Preparing June…"
    @Published var ready = false
    @Published var showPads = true
    @Published var gesturing = false
    @Published var walking = false
    @Published var choosing = false
    @Published var preview: SIMD2<Float>?
    private var marks = JuneMotion.marks
    private let path = Entity()
    private var remaining: [Int] = []
    private var pause: Float = 0
    private let floor = Entity()
    private let destination = Entity()
    private var rig: JuneRig?
    private let guides = Entity()
    private var updates: EventSubscription?

    func setup(_ scene: inout RealityViewContent) {
        do {
            let model = try JuneRig()
            rig = model
            scene.add(model.entity)
            // The floor target only accepts input while explicitly choosing a spot.
            // It is a small, fixed patch of local floor. No room mesh or camera access.
            floor.name = "JuneFloor"
            floor.position = JuneMotion.floorCenter
            floor.components.set(InputTargetComponent())
            floor.components.set(
                CollisionComponent(
                    shapes: [.generateBox(size: JuneMotion.floorSize)], mode: .trigger,
                    filter: .init(group: [], mask: [])))
            floor.isEnabled = false
            scene.add(floor)
            let mesh = MeshResource.generateBox(size: SIMD3(0.046, 0.004, 0.018), cornerRadius: 0.002)
            let material = SimpleMaterial(
                color: UIColor(red: 0.27, green: 0.90, blue: 0.82, alpha: 0.82), isMetallic: false)
            for (i, point) in JuneMotion.marks.enumerated() {
                let pad = Entity()
                pad.name = "JuneSpot" + String(i)
                pad.position = SIMD3(point.x, 0.006, point.y)
                pad.components.set(InputTargetComponent())
                pad.components.set(CollisionComponent(shapes: [.generateBox(size: SIMD3(0.45, 0.10, 0.45))]))
                pad.components.set(HoverEffectComponent())
                for n in 0..<20 {
                    let a = Float(n) * .pi / 10
                    let dash = ModelEntity(mesh: mesh, materials: [material])
                    dash.position = SIMD3(sin(a) * 0.20, 0, cos(a) * 0.20)
                    dash.orientation = simd_quatf(angle: a, axis: SIMD3(0, 1, 0))
                    pad.addChild(dash)
                }
                guides.addChild(pad)
            }
            scene.add(guides)
            destination.addChild(
                ModelEntity(mesh: .generateCylinder(height: 0.004, radius: 0.10), materials: [material]))
            destination.isEnabled = false
            scene.add(destination)
            for _ in 0..<24 {
                path.addChild(ModelEntity(mesh: mesh, materials: [material]))
            }
            path.isEnabled = false
            scene.add(path)
            updates = scene.subscribe(to: SceneEvents.Update.self) { [weak self] event in
                self?.frame(Float(event.deltaTime))
            }
            ready = true
            state = "Standing"
            #if targetEnvironment(simulator)
                NSLog("ROOM_READY %d", model.entity.children.count)
            #endif
        } catch {
            state = "June couldn’t load. Return to Bay 07 and try again."
            print("Unable to load the bundled June rig", error)
        }
    }
    private func frame(_ dt: Float) {
        guard let rig else { return }
        rig.update(dt)
        if walking && rig.motion.target == nil {
            walking = false
            destination.isEnabled = false
            state = "Standing"
            pause = 1.15
        }
        if !walking && !remaining.isEmpty {
            pause -= min(dt, 0.12)
            if pause <= 0 { begin(marks[remaining.removeFirst()]) }
        }
        if gesturing && rig.motion.gesture == nil { gesturing = false }
    }
    func tap(_ name: String) {
        guard showPads, !choosing,
            let i = JuneMotion.marks.indices.first(where: { "JuneSpot" + String($0) == name })
        else { return }
        go(i)
    }
    func go(_ i: Int) {
        guard ready, JuneMotion.marks.indices.contains(i) else { return }
        remaining = []
        choose(false)
        begin(marks[i])
    }
    func tour() {
        guard ready else { return }
        go(2)
        remaining = [0, 1]
    }
    func choose(_ active: Bool) {
        if active {
            remaining = []
            pause = 0
            rig?.stay()
            walking = false
        }
        preview = nil
        destination.isEnabled = false
        path.isEnabled = false
        choosing = active
        if !walking { state = active ? "Pinch a clear spot on the floor" : "Standing" }
        guides.isEnabled = showPads && !active
        floor.isEnabled = active
    }
    func place(_ p: SIMD2<Float>) {
        guard ready, choosing, let rig else { return }
        guard JuneMotion.permitted(p) else {
            choose(true)
            state = "Pick a spot inside the floor area"
            return
        }
        preview = p
        let start = rig.motion.point
        let delta = p - start
        let count = min(path.children.count, Int(simd_length(delta) / 0.12))
        for (index, dash) in path.children.enumerated() {
            dash.isEnabled = index < count
            let q = start + delta * Float(index + 1) / Float(count + 1)
            dash.position = SIMD3(q.x, 0.007, q.y)
            dash.orientation = simd_quatf(angle: atan2(delta.x, delta.y) + .pi / 2, axis: SIMD3(0, 1, 0))
        }
        path.isEnabled = true
        destination.position = SIMD3(p.x, 0.008, p.y)
        destination.isEnabled = true
        state = "Check the dotted path"
    }
    func confirm(replace index: Int? = nil) {
        guard choosing, let p = preview else { return }
        if let index, marks.indices.contains(index) {
            marks[index] = p
            guides.children[index].position = SIMD3(p.x, 0.006, p.y)
        }
        choose(false)
        begin(p)
        destination.position = SIMD3(p.x, 0.008, p.y)
        destination.isEnabled = walking
    }
    private func begin(_ p: SIMD2<Float>) {
        guard let rig else { return }
        destination.isEnabled = false
        rig.move(p)
        walking = rig.motion.target != nil
        state = walking ? "Walking" : "Standing"
    }
    func stop() {
        remaining = []
        pause = 0
        rig?.stay()
        walking = false
        destination.isEnabled = false
        choose(false)
    }
    func gesture(_ name: String) {
        guard ready, !gesturing, !choosing else { return }
        rig?.gesture(name)
        gesturing = true
    }
    func toggle() {
        showPads.toggle()
        guides.isEnabled = showPads && !choosing
    }
    func finish() {
        updates?.cancel()
        updates = nil
        rig = nil
    }
    #if targetEnvironment(simulator)
        func proof() {
            if let m = rig?.motion {
                NSLog(
                    "ROOM_SAMPLE %.2f (%.2f %.2f) %.3f %@", m.elapsed, m.point.x, m.point.y, m.weight,
                    m.gesture ?? "none")
            }
        }
    #endif
}

struct JuneRoomView: View {
    @Environment(\.dismissImmersiveSpace) private var dismissSpace
    @Environment(\.openWindow) private var openWindow
    @Environment(\.scenePhase) private var phase
    @StateObject private var scene = JuneScene()
    @State private var leaving = false
    let windowID: String

    var body: some View {
        RealityView { content, attachments in
            scene.setup(&content)
            if let panel = attachments.entity(for: "guide") {
                panel.position = SIMD3(-0.90, 1.30, -1.48)
                panel.orientation = simd_quatf(angle: 0.55, axis: SIMD3(0, 1, 0))
                content.add(panel)
            }
        } attachments: {
            Attachment(id: "guide") { controls }
        }
        .gesture(
            SpatialTapGesture().targetedToAnyEntity().onEnded { tap in
                if tap.entity.name == "JuneFloor" {
                    let point = tap.convert(tap.location3D, from: .local, to: .scene)
                    scene.place(SIMD2(point.x, point.z))
                } else {
                    scene.tap(tap.entity.name)
                }
            }
        )
        .onChange(of: phase) { _, value in if value != .active { scene.stop() } }
        .onDisappear {
            scene.finish()
            if !leaving { openWindow(id: windowID) }
        }
        #if targetEnvironment(simulator)
            .task {
                if CommandLine.arguments.contains("--june-room-check") {
                    for _ in 0..<100 where !scene.ready && !Task.isCancelled {
                        try? await Task.sleep(for: .milliseconds(150))
                    }
                    guard scene.ready, !Task.isCancelled else { return }
                    do {
                        try await Task.sleep(for: .seconds(2))
                        scene.proof()
                        scene.gesture("greet")
                        try await Task.sleep(for: .seconds(4))
                        scene.proof()
                        if CommandLine.arguments.contains("--june-tour-check") {
                            scene.tour()
                            try await Task.sleep(for: .seconds(4))
                            scene.proof()
                            try await Task.sleep(for: .seconds(4))
                            scene.proof()
                            try await Task.sleep(for: .seconds(5))
                            scene.proof()
                            return
                        }
                        scene.tap("JuneSpot2")
                        try await Task.sleep(for: .seconds(4))
                        scene.proof()
                        scene.tap("JuneSpot0")
                        try await Task.sleep(for: .seconds(1))
                        scene.gesture("present")
                        scene.proof()
                        try await Task.sleep(for: .seconds(5))
                        scene.proof()
                        scene.choose(true)
                        try await Task.sleep(for: .seconds(1))
                        scene.place(SIMD2(0.38, -3.08))
                        try await Task.sleep(for: .seconds(2))
                        scene.confirm()
                        try await Task.sleep(for: .seconds(4))
                        scene.proof()
                        scene.tap("JuneSpot1")
                        try await Task.sleep(for: .seconds(4))
                        scene.proof()
                        if CommandLine.arguments.contains("--june-return-check") { leave() }
                    } catch {}
                }
            }
        #endif
    }

    private func leave() {
        guard !leaving else { return }
        leaving = true
        scene.stop()
        openWindow(id: windowID)
        Task { await dismissSpace() }
    }
    private var controls: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack {
                Label("June", systemImage: "figure.walk").font(.title)
                Spacer()
                Button {
                    scene.toggle()
                } label: {
                    Image(systemName: scene.showPads ? "eye" : "eye.slash")
                }.accessibilityLabel(scene.showPads ? "Hide rings" : "Show rings")
            }
            Text(scene.state).font(.headline).foregroundStyle(.mint)
            if scene.preview != nil {
                Text("Pinch again to adjust. Walk once or move a ring for this session.")
            } else {
                Text(
                    scene.choosing
                        ? "Pick a spot 1.7–3.6 m ahead, within 1.6 m of center."
                        : "Pinch a ring or pick a spot. Check the path first. June can’t see furniture.")
            }
            HStack {
                ForEach(0..<3, id: \.self) { i in
                    let label = ["Left", "Center", "Right"][i]
                    Button(scene.preview == nil ? label : "Set " + label) {
                        if scene.preview != nil { scene.confirm(replace: i) } else { scene.go(i) }
                    }
                }
            }.disabled(!scene.ready || (scene.choosing && scene.preview == nil))
            HStack {
                Button {
                    scene.choose(!scene.choosing)
                } label: {
                    Label(scene.choosing ? "Cancel" : "Pick spot", systemImage: "scope")
                }
                if scene.choosing {
                    Button("Walk here") { scene.confirm() }.disabled(scene.preview == nil)
                } else {
                    Button("Walk around") { scene.tour() }
                }
            }.disabled(!scene.ready)
            HStack {
                Button("Wave") { scene.gesture("greet") }
                Button("Present") { scene.gesture("present") }
            }.disabled(scene.gesturing || !scene.ready || scene.choosing)
            HStack {
                Button {
                    scene.stop()
                } label: {
                    Label("Stay", systemImage: "hand.raised")
                }
                .tint(.mint).disabled(!scene.ready)
                Button(action: leave) { Label("Bay 07", systemImage: "arrow.uturn.backward") }
            }
        }.frame(width: 401, alignment: .leading).padding(25).glassBackgroundEffect()
    }
}
