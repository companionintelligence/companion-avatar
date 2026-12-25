import Foundation
import simd

#if os(visionOS)
    import ARKit
    import RealityKit
#endif

/// All coordinates are local to this immersive space. Discard the map on exit.
/// Project surface triangles onto a 10 cm grid, including a margin outside the
/// walking patch so that walls just beyond its edge still provide clearance.
struct JuneFloorMap: Sendable {
    typealias Point = SIMD2<Float>
    typealias Cell = SIMD2<Int>
    private static let halfCell: Float = 0.05
    private static let clearance: Float = 0.24
    private static func center(_ c: Cell) -> Point { Point(c) / 10 }
    private static func cell(_ p: Point) -> Cell { Cell((p * 10).rounded(.toNearestOrAwayFromZero)) }
    private static let offsets: [Cell] = {
        var result = [Cell]()
        // Closest possible distance between a pair of square cells.
        for x in -3...3 {
            for z in -3...3 {
                let delta = Point(Float(max(0, abs(x) - 1)), Float(max(0, abs(z) - 1))) / 10
                if simd_length(delta) <= clearance { result.append(Cell(x, z)) }
            }
        }
        return result
    }()

    struct Surface: Equatable, Sendable {
        var obstacles = Set<Cell>()
        var ground = Set<Cell>()

        mutating func add(_ a: SIMD3<Float>, _ b: SIMD3<Float>, _ c: SIMD3<Float>) {
            let high = simd_max(a, simd_max(b, c))
            let low = simd_min(a, simd_min(b, c))
            guard high.y >= -0.05, low.y <= 1.86 else { return }
            let floor = high.y < 0.07
            let lo = simd_max(Point(low.x, low.z), Point(-2, -4))
            let hi = simd_min(Point(high.x, high.z), Point(2, -1.25))
            guard lo.x <= hi.x, lo.y <= hi.y else { return }
            let start = cell(lo)
            let end = cell(hi)
            let corners = [Point(a.x, a.z), Point(b.x, b.z), Point(c.x, c.z)]
            // A conservative separating-axis test. Long diagonal walls and
            // tables must not block every cell in their bounding rectangle.
            let axes = (0..<3).map { i -> (Point, Float, Float) in
                let edge = corners[(i + 1) % 3] - corners[i]
                let normal = Point(-edge.y, edge.x)
                let r = halfCell * (abs(edge.x) + abs(edge.y))
                let u = simd_dot(normal, corners[i])
                let v = simd_dot(normal, corners[(i + 2) % 3])
                return (normal, min(u, v) - r, max(u, v) + r)
            }
            for x in start.x...end.x {
                for z in start.y...end.y {
                    let k = Cell(x, z)
                    let p = center(k)
                    if axes.allSatisfy({ n, lo, hi in
                        let d = simd_dot(p, n)
                        return d >= lo - 0.00001 && d <= hi + 0.00001
                    }) {
                        if floor { ground.insert(k) } else { obstacles.insert(k) }
                    }
                }
            }
        }

        // The simulator fixture uses the same triangle projection as an anchor.
        static var table: Self {
            let a = SIMD3<Float>(-0.71, 0.63, -3.34)
            let b = SIMD3<Float>(-0.41, 0.63, -3.34)
            let c = SIMD3<Float>(-0.41, 0.63, -2.98)
            let d = SIMD3<Float>(-0.71, 0.63, -2.98)
            var surface = Self()
            surface.add(a, b, c)
            surface.add(a, c, d)
            return surface
        }
    }

    private(set) var blocked = Set<Cell>()
    private var anchors = [UUID: Surface]()
    private(set) var hasFloor = false
    let requireFloor: Bool
    init(requireFloor: Bool = false) { self.requireFloor = requireFloor }

    /// Replacing or removing an anchor must not erase another anchor's cells.
    /// Only changed walkability should interrupt an in-progress walk.
    @discardableResult mutating func update(id: UUID, surface: Surface?) -> Bool {
        // Anchors outside the small walkable patch need no retained geometry.
        let surface = surface.flatMap { $0.obstacles.isEmpty && $0.ground.isEmpty ? nil : $0 }
        guard anchors[id] != surface else { return false }
        anchors[id] = surface
        var obstacles = Set<Cell>()
        var floor = Set<Cell>()
        for value in anchors.values {
            obstacles.formUnion(value.obstacles)
            floor.formUnion(value.ground)
        }
        hasFloor = !floor.isEmpty
        var next = Set<Cell>()
        for p in obstacles {
            for offset in Self.offsets { next.insert(p &+ offset) }
        }
        if requireFloor {
            for x in -16...16 {
                for y in -36 ... -17 where !floor.contains(Cell(x, y)) { next.insert(Cell(x, y)) }
            }
        }
        guard next != blocked else { return false }
        blocked = next
        return true
    }

    /// Closed segment vs every occupied square, including corner touches.
    func clear(_ a: Point, _ b: Point) -> Bool {
        guard JuneMotion.permitted(a), JuneMotion.permitted(b), !requireFloor || hasFloor else { return false }
        let edge = b - a
        let mid = (a + b) / 2
        let normal = Point(-edge.y, edge.x)
        let extent = Point(abs(edge.x), abs(edge.y)) / 2 + Point(repeating: Self.halfCell + 0.00001)
        let tolerance = Self.halfCell * (abs(edge.x) + abs(edge.y)) + 0.00001
        for p in blocked {
            let d = Self.center(p) - mid
            if abs(d.x) <= extent.x && abs(d.y) <= extent.y && abs(simd_dot(d, normal)) <= tolerance {
                return false
            }
        }
        return true
    }

    /// Bounded flood fill, then pull the path taut with exact visibility tests.
    /// The returned list excludes the start and contains the actual destination.
    func route(from start: Point, to goal: Point) -> [Point]? {
        if clear(start, goal) { return [goal] }
        guard clear(start, start), clear(goal, goal) else { return nil }
        let first = Self.cell(start)
        let last = Self.cell(goal)
        var parent = [first: first]
        var pending = [first]
        var head = 0
        // Favor forward progress on the dominant axis. Four-connected search
        // prevents squeezing through touching corners. Pulling visible segments
        // below restores diagonals without overshooting narrow destinations.
        let sx = last.x > first.x ? 1 : -1
        let sz = last.y > first.y ? 1 : -1
        let horizontal = Cell(sx, 0)
        let vertical = Cell(0, sz)
        let directions =
            abs(last.x - first.x) > abs(last.y - first.y)
            ? [horizontal, vertical, Cell(0, -sz), Cell(-sx, 0)]
            : [vertical, horizontal, Cell(-sx, 0), Cell(0, -sz)]
        while head < pending.count && parent[last] == nil {
            let here = pending[head]
            head += 1
            for delta in directions {
                let k = here &+ delta
                guard parent[k] == nil, JuneMotion.permitted(Self.center(k)), !blocked.contains(k) else {
                    continue
                }
                parent[k] = here
                pending.append(k)
            }
        }
        guard parent[last] != nil else { return nil }
        var back = [goal, Self.center(last)]
        var current = last
        while current != first, let previous = parent[current] {
            back.append(Self.center(previous))
            current = previous
        }
        var route = [Point]()
        var from = start
        while !back.isEmpty {
            // Do not emit tiny intermediate legs that JuneMotion would skip.
            guard let i = back.firstIndex(where: { simd_distance(from, $0) >= 0.045 && clear(from, $0) }) else {
                return nil
            }
            from = back[i]
            route.append(from)
            back.removeSubrange(i...)
        }
        return route.last == goal ? route : nil
    }
}

#if os(visionOS)
    @MainActor final class JuneNavigation {
        private var map = JuneFloorMap()
        private(set) var status = "Manual • Check route"
        private(set) var revision = 0
        private(set) var isSensing = false
        private var suspended = false
        private var session: ARKitSession?
        private var meshTask: Task<Void, Never>?
        private var eventsTask: Task<Void, Never>?

        func route(from start: SIMD2<Float>, to goal: SIMD2<Float>) -> [SIMD2<Float>]? {
            suspended ? nil : map.route(from: start, to: goal)
        }

        #if targetEnvironment(simulator)
            /// QA only. The visible table and projected surface have the same dimensions.
            func enableFixture() -> Entity {
                stop()
                map.update(id: UUID(), surface: .table)
                status = "Simulated table"
                revision += 1
                let table = Entity()
                table.name = "JuneSimulatorTable"
                table.position = SIMD3(-0.56, 0, -3.16)
                let brass = SimpleMaterial(
                    color: .init(red: 0.89, green: 0.56, blue: 0.24, alpha: 1), isMetallic: true)
                let enamel = SimpleMaterial(
                    color: .init(red: 0.87, green: 0.31, blue: 0.14, alpha: 1), isMetallic: false)
                let dark = SimpleMaterial(color: .init(white: 0.18, alpha: 1), isMetallic: false)
                func piece(_ size: SIMD3<Float>, _ y: Float, _ material: SimpleMaterial) {
                    let model = ModelEntity(
                        mesh: .generateBox(size: size, cornerRadius: 0.01), materials: [material])
                    model.position.y = y
                    model.components.set(GroundingShadowComponent(castsShadow: true))
                    table.addChild(model)
                }
                piece(SIMD3(0.27, 0.04, 0.31), 0.02, dark)
                piece(SIMD3(0.11, 0.52, 0.11), 0.30, brass)
                piece(SIMD3(0.30, 0.07, 0.36), 0.595, enamel)
                // Separate the flat test floor from unsensed background furniture.
                let fixture = Entity()
                let rug = ModelEntity(
                    mesh: .generateBox(size: SIMD3(4.12, 0.018, 3.2), cornerRadius: 0.008),
                    materials: [
                        SimpleMaterial(
                            color: .init(red: 0.17, green: 0.28, blue: 0.32, alpha: 1), roughness: 1.0,
                            isMetallic: false)
                    ])
                rug.position = SIMD3(0, -0.009, -2.77)
                fixture.addChild(rug)
                let trim = SimpleMaterial(
                    color: .init(red: 0.69, green: 0.57, blue: 0.40, alpha: 1), roughness: 1.0,
                    isMetallic: false)
                for offset: Float in [0.055, 0.094] {
                    for side: Float in [-1, 1] {
                        let edge = ModelEntity(
                            mesh: .generateBox(size: SIMD3(0.009, 0.001, 3.2 - 2 * offset)), materials: [trim])
                        edge.position = SIMD3(side * (2.06 - offset), -0.0002, -2.77)
                        fixture.addChild(edge)
                        let cross = ModelEntity(
                            mesh: .generateBox(size: SIMD3(4.12 - 2 * offset, 0.001, 0.009)), materials: [trim])
                        cross.position = SIMD3(0, -0.0002, -2.77 + side * (1.60 - offset))
                        fixture.addChild(cross)
                    }
                }
                fixture.addChild(table)
                return fixture
            }
        #endif

        func start() async {
            #if targetEnvironment(simulator)
                if map.blocked.isEmpty {
                    status = "Simulator • Check route"
                    revision += 1
                }
            #else
                guard !isSensing else { return }
                guard SceneReconstructionProvider.isSupported else {
                    status = "Scan unavailable • Check route"
                    revision += 1
                    return
                }
                isSensing = true
                suspended = true
                status = "Waiting for room access"
                revision += 1
                let request = ARKitSession()
                session = request
                let permission = await request.requestAuthorization(for: [.worldSensing])
                guard session === request else { return }
                guard !Task.isCancelled, permission[.worldSensing] == .allowed else {
                    stop()
                    status = "Manual • Room access off"
                    return
                }
                let provider = SceneReconstructionProvider()
                do {
                    try await request.run([provider])
                } catch {
                    guard session === request else { return }
                    stop()
                    status = "Manual • Scan unavailable"
                    return
                }
                guard session === request else {
                    request.stop()
                    return
                }
                guard !Task.isCancelled else {
                    stop()
                    return
                }
                map = JuneFloorMap(requireFloor: true)
                suspended = false
                status = "Look around to map the floor"
                revision += 1
                eventsTask = Task { [weak self] in
                    for await event in request.events {
                        guard let self, self.session === request, !Task.isCancelled else { return }
                        switch event {
                        case .authorizationChanged(let type, let state)
                        where type == .worldSensing && state != .allowed:
                            self.interrupt()
                            return
                        case .dataProviderStateChanged(_, let state, _)
                        where state == .paused || state == .stopped:
                            self.interrupt()
                            return
                        default: break
                        }
                    }
                }
                // Keep mesh access and triangle projection off the render thread.
                meshTask = Task.detached(priority: .utility) { [weak self] in
                    var field = JuneFloorMap(requireFloor: true)
                    for await update in provider.anchorUpdates {
                        guard !Task.isCancelled else { return }
                        let surface: JuneFloorMap.Surface?
                        if case .removed = update.event {
                            surface = nil
                        } else {
                            guard let cells = JuneFloorMap.Surface.project(update.anchor) else {
                                await self?.interrupt(request)
                                return
                            }
                            surface = cells
                        }
                        let hadFloor = field.hasFloor
                        if field.update(id: update.anchor.id, surface: surface) || hadFloor != field.hasFloor {
                            await self?.receive(field, from: request)
                        }
                    }
                    if !Task.isCancelled { await self?.interrupt(request) }
                }
            #endif
        }

        private func receive(_ field: JuneFloorMap, from request: ARKitSession) {
            guard session === request else { return }
            map = field
            status = map.hasFloor ? "Room mesh • Check route" : "Look around to map the floor"
            revision += 1
        }

        /// A revoked or interrupted scan must never silently resume a route through unknown cells.
        private func interrupt(_ request: ARKitSession? = nil) {
            if let request, session !== request { return }
            stop()
            suspended = true
            status = "Scan interrupted • Scan again"
        }

        func stop() {
            meshTask?.cancel()
            meshTask = nil
            eventsTask?.cancel()
            eventsTask = nil
            session?.stop()
            session = nil
            isSensing = false
            suspended = false
            map = JuneFloorMap()
            status = "Manual • Check route"
            revision += 1
        }
    }

    #if !targetEnvironment(simulator)
        import Metal
        extension JuneFloorMap.Surface {
            fileprivate static func project(_ anchor: MeshAnchor) -> Self? {
                let vertices = anchor.geometry.vertices
                let faces = anchor.geometry.faces
                guard vertices.format == .float3, vertices.stride >= 12, vertices.offset >= 0,
                    faces.primitive == .triangle, [2, 4].contains(faces.bytesPerIndex),
                    faces.count <= faces.buffer.length / (3 * faces.bytesPerIndex),
                    vertices.count == 0
                        || (vertices.count - 1) * vertices.stride + vertices.offset + 12
                            <= vertices.buffer.length
                else { return nil }
                let points = vertices.buffer.contents().advanced(by: vertices.offset)
                let indices = faces.buffer.contents()
                let transform = anchor.originFromAnchorTransform
                var world = [SIMD3<Float>]()
                world.reserveCapacity(vertices.count)
                for n in 0..<vertices.count {
                    // A packed float3 has 12 bytes. Loading SIMD3<Float> would read 16.
                    let p = points.advanced(by: n * vertices.stride)
                    let v =
                        transform
                        * SIMD4<Float>(
                            p.loadUnaligned(as: Float.self),
                            p.loadUnaligned(fromByteOffset: 4, as: Float.self),
                            p.loadUnaligned(fromByteOffset: 8, as: Float.self), 1)
                    guard v.x.isFinite, v.y.isFinite, v.z.isFinite else { return nil }
                    world.append(SIMD3(v.x, v.y, v.z))
                }
                let width = faces.bytesPerIndex
                func index(_ i: Int) -> Int {
                    width == 4
                        ? Int(indices.loadUnaligned(fromByteOffset: i * 4, as: UInt32.self))
                        : Int(indices.loadUnaligned(fromByteOffset: i * 2, as: UInt16.self))
                }
                var surface = Self()
                for i in stride(from: 0, to: faces.count * 3, by: 3) {
                    let a = index(i)
                    let b = index(i + 1)
                    let c = index(i + 2)
                    guard a < world.count, b < world.count, c < world.count else { return nil }
                    surface.add(world[a], world[b], world[c])
                }
                return surface
            }
        }
    #endif
#endif
