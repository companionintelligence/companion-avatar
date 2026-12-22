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
    private let nav = JuneNavigation()
    @Published private(set) var routing = "Manual • Check route"
    @Published private(set) var sensing = false
    private var planned = [SIMD2<Float>]()
    private var plannedAt = -1
    private var lastSpeaking = false
    weak var voice: JuneVoice?
    func changeSensing() async {
        stop()
        if nav.isSensing { nav.stop() } else { await nav.start() }
    }
    @Published private(set) var needsPlacement = false
    let stage = Entity()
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
            #if targetEnvironment(simulator)
                if CommandLine.arguments.contains("--june-wide")
                    && CommandLine.arguments.contains("--june-table")
                {
                    stage.position.z = -0.80
                }
            #endif
            scene.add(stage)
            stage.addChild(model.entity)
            #if targetEnvironment(simulator)
                if CommandLine.arguments.contains("--june-table") {
                    stage.addChild(nav.enableFixture())
                    model.showContacts()
                }
            #endif
            // The floor target only accepts input while explicitly choosing a spot.
            // It is a small, fixed patch of local floor. Room sensing is opt-in.
            floor.name = "JuneFloor"
            floor.position = JuneMotion.floorCenter
            floor.components.set(InputTargetComponent())
            floor.components.set(
                CollisionComponent(
                    shapes: [.generateBox(size: JuneMotion.floorSize)], mode: .trigger,
                    filter: .init(group: [], mask: [])))
            floor.isEnabled = false
            stage.addChild(floor)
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
            stage.addChild(guides)
            destination.addChild(
                ModelEntity(mesh: .generateCylinder(height: 0.004, radius: 0.10), materials: [material]))
            destination.isEnabled = false
            stage.addChild(destination)
            for _ in 0..<24 {
                path.addChild(ModelEntity(mesh: mesh, materials: [material]))
            }
            path.isEnabled = false
            stage.addChild(path)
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
        if nav.revision != plannedAt {
            plannedAt = nav.revision
            sensing = nav.isSensing
            routing = nav.status
            if let p = preview { place(p) }
            if walking, let end = planned.last { begin(end) }
        }
        let speaking = voice?.phase == .speaking
        if speaking && !lastSpeaking && !gesturing { gesture("present") }
        lastSpeaking = speaking
        rig.speak(voice?.level ?? 0)
        rig.update(dt)
        if walking && rig.motion.target == nil && planned.count > 1 {
            planned.removeFirst()
            if let p = planned.first { rig.move(p) }
            return
        }
        if walking && rig.motion.target == nil {
            walking = false
            planned.removeAll()
            path.isEnabled = false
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
        guard let rig, nav.route(from: rig.motion.point, to: marks[2]) != nil,
            nav.route(from: marks[2], to: marks[0]) != nil, nav.route(from: marks[0], to: marks[1]) != nil
        else {
            blocked()
            return
        }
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
        needsPlacement = false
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
        let relocate = nav.isSensing && nav.route(from: rig.motion.point, to: rig.motion.point) == nil
        guard let route = nav.route(from: relocate ? p : rig.motion.point, to: p) else {
            choose(true)
            state = "Path blocked. Pick clear floor."
            return
        }
        preview = p
        needsPlacement = relocate
        if relocate { path.isEnabled = false } else { draw(route, from: rig.motion.point) }
        destination.position = SIMD3(p.x, 0.008, p.y)
        destination.isEnabled = true
        state = relocate ? "Start blocked. Check new position." : "Check the dotted path"
    }
    func confirm(replace index: Int? = nil) {
        guard choosing, let p = preview else { return }
        if needsPlacement {
            guard nav.isSensing, nav.route(from: p, to: p) != nil else {
                blocked()
                return
            }
            rig?.reposition(to: p)
            gesturing = false
            choose(false)
            return
        }
        if let index, marks.indices.contains(index) {
            marks[index] = p
            guides.children[index].position = SIMD3(p.x, 0.006, p.y)
        }
        choose(false)
        begin(p)
        destination.position = SIMD3(p.x, 0.008, p.y)
        destination.isEnabled = walking
    }
    private func draw(_ route: [SIMD2<Float>], from start: SIMD2<Float>) {
        var prev = start
        var n = 0
        for end in route {
            let delta = end - prev
            let count = min(path.children.count - n, max(1, Int(simd_length(delta) / 0.13)))
            for j in 0..<count {
                let dash = path.children[n]
                let q = prev + delta * Float(j + 1) / Float(count + 1)
                dash.position = SIMD3(q.x, 0.007, q.y)
                dash.orientation = simd_quatf(angle: atan2(delta.x, delta.y) + .pi / 2, axis: SIMD3(0, 1, 0))
                dash.isEnabled = true
                n += 1
            }
            prev = end
        }
        for i in n..<path.children.count { path.children[i].isEnabled = false }
        path.isEnabled = true
    }
    private func blocked() {
        stop()
        state = "Path blocked. Pick clear floor."
    }
    private func begin(_ p: SIMD2<Float>) {
        guard let rig else { return }
        guard let route = nav.route(from: rig.motion.point, to: p), let first = route.first else {
            blocked()
            return
        }
        destination.isEnabled = false
        planned = route
        rig.move(first)
        walking = rig.motion.target != nil || route.count > 1
        if walking {
            draw(route, from: rig.motion.point)
            #if targetEnvironment(simulator)
                NSLog("ROOM_ROUTE %d %@", route.count, String(describing: route))
            #endif
        }
        state = walking ? (route.count > 1 ? "Walking around furniture" : "Walking") : "Standing"
    }
    func stop() {
        planned.removeAll()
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
        nav.stop()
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
    @StateObject private var voice = JuneVoice()
    @State private var leaving = false
    let windowID: String

    var body: some View {
        RealityView { content, attachments in
            scene.voice = voice
            scene.setup(&content)
            if let panel = attachments.entity(for: "voice") {
                panel.position = SIMD3(0.94, 1.44, -1.5)
                panel.orientation = simd_quatf(angle: -0.55, axis: SIMD3(0, 1, 0))
                content.add(panel)
            }
            if let panel = attachments.entity(for: "guide") {
                panel.position = SIMD3(-0.90, 1.30, -1.48)
                panel.orientation = simd_quatf(angle: 0.55, axis: SIMD3(0, 1, 0))
                content.add(panel)
            }
        } attachments: {
            Attachment(id: "guide") { controls }
            Attachment(id: "voice") { JuneVoicePanel(voice: voice) }
        }
        .gesture(
            SpatialTapGesture().targetedToAnyEntity().onEnded { tap in
                if tap.entity.name == "JuneFloor" {
                    let point = tap.convert(tap.location3D, from: .local, to: .scene)
                    scene.place(SIMD2(point.x, point.z - scene.stage.position.z))
                } else {
                    scene.tap(tap.entity.name)
                }
            }
        )
        .onChange(of: phase) { _, value in
            if value != .active {
                scene.stop()
                if value == .background || voice.phase != .requesting { voice.cancel() }
            }
        }
        .onDisappear {
            voice.close()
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
                    if let story = ["sales", "marketing"].first(where: {
                        CommandLine.arguments.contains("--june-" + $0)
                    }) {
                        await voice.replay(story) { i in
                            scene.go((i == 0) == (story == "sales") ? 2 : 0)
                            if i == 0 { scene.gesture("greet") }
                        }
                        scene.proof()
                        return
                    }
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
            HStack {
                Text(scene.routing).font(.caption)
                #if !targetEnvironment(simulator)
                    Button(scene.sensing ? "Stop scan" : "Scan room") { Task { await scene.changeSensing() } }
                #endif
            }
            if scene.preview != nil {
                Text("Pinch again to adjust. Walk once or move a ring for this session.")
            } else {
                Text(
                    scene.choosing
                        ? "Pick a spot 1.7–3.6 m ahead, within 1.6 m of center."
                        : "Pinch a ring or pick a spot. Check the path first. Scans can miss objects.")
            }
            HStack {
                ForEach(0..<3, id: \.self) { i in
                    let label = ["Left", "Center", "Right"][i]
                    Button(scene.preview == nil ? label : "Set " + label) {
                        if scene.preview != nil { scene.confirm(replace: i) } else { scene.go(i) }
                    }
                }
            }.disabled(!scene.ready || scene.needsPlacement || (scene.choosing && scene.preview == nil))
            HStack {
                Button {
                    scene.choose(!scene.choosing)
                } label: {
                    Label(scene.choosing ? "Cancel" : "Pick spot", systemImage: "scope")
                }
                if scene.choosing {
                    Button(scene.needsPlacement ? "Place here" : "Walk here") { scene.confirm() }.disabled(
                        scene.preview == nil)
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
