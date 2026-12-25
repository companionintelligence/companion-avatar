import Foundation
import simd

@main struct JuneNavigationTests {
    typealias Point = JuneFloorMap.Point
    typealias Surface = JuneFloorMap.Surface

    static func rectangle(_ a: Point, _ b: Point, elevation: Float) -> Surface {
        let u = SIMD3(a.x, elevation, a.y)
        let v = SIMD3(b.x, elevation, a.y)
        let w = SIMD3(b.x, elevation, b.y)
        let x = SIMD3(a.x, elevation, b.y)
        var surface = Surface()
        surface.add(u, v, w)
        surface.add(u, w, x)
        return surface
    }

    static func main() {
        let left = JuneMotion.marks[0]
        let home = JuneMotion.home
        let right = JuneMotion.marks[2]
        let custom = Point(0.38, -3.08)
        let table = Point(-0.56, -3.16)
        var map = JuneFloorMap()
        precondition(map.route(from: left, to: right) == [right])
        precondition(map.route(from: .zero, to: home) == nil)
        precondition(map.route(from: home, to: Point(.infinity, -3)) == nil)
        precondition(map.route(from: home, to: Point(.nan, -3)) == nil)

        let id = UUID()
        let overlapping = UUID()
        precondition(map.update(id: id, surface: .table))
        precondition(!map.update(id: id, surface: .table))
        precondition(map.route(from: table, to: left) == nil)
        precondition(map.route(from: home, to: table) == nil)
        precondition(map.route(from: home, to: Point(-0.24, -3.16)) == nil)
        precondition(!map.clear(left, right))
        precondition(map.route(from: home, to: right) == [right])

        // Follow exactly the waypoint order the scene hands to JuneMotion.
        var motion = JuneMotion()
        var position = home
        var totalLegs = 0
        var closest = Float.infinity
        for end in [right, left, custom, home, left, right] {
            guard let path = map.route(from: position, to: end) else {
                fatalError("No route from \(position) to \(end)")
            }
            let start = motion.elapsed
            if position == left || end == left { precondition(path.count > 1) }
            precondition(path.last == end)
            for waypoint in path {
                precondition(map.clear(position, waypoint))
                precondition(simd_distance(position, waypoint) >= 0.045)
                for sample in 0...100 {
                    let p = position + (waypoint - position) * Float(sample) / 100
                    let delta = p - table
                    let separation = simd_max(Point(abs(delta.x), abs(delta.y)) - Point(0.15, 0.18), .zero)
                    closest = min(closest, simd_length(separation))
                }
                motion.walk(to: waypoint)
                while motion.target != nil {
                    let last = motion.point
                    motion.advance(1 / 90, stroll: 1.296875, walk: 1.4560547)
                    precondition(map.clear(last, motion.point))
                    precondition(motion.elapsed - start < 12)
                }
                precondition(motion.point == waypoint)
                position = waypoint
                totalLegs += 1
            }
            print("Route", path, "travel seconds", motion.elapsed - start)
            for _ in 0..<105 { motion.advance(1 / 90, stroll: 1.296875, walk: 1.4560547) }
        }
        print(totalLegs, "legs. Minimum simulated table separation (m)", closest)
        precondition(closest >= 0.24)

        // Overlapping meshes can be removed or moved independently.
        precondition(!map.update(id: overlapping, surface: .table))
        precondition(!map.update(id: id, surface: nil))
        precondition(!map.clear(left, right))
        let wall = rectangle(Point(-0.58, -4), Point(-0.53, -1.4), elevation: 0.9)
        precondition(map.update(id: overlapping, surface: wall))
        precondition(map.route(from: right, to: left) == nil)
        precondition(map.update(id: overlapping, surface: nil))
        precondition(map.route(from: right, to: left) == [left])

        // Hardware mode needs mapped floor. Ceiling-only and removed anchors
        // cannot supply a walkable path. Vertical faces retain a footprint.
        var sensed = JuneFloorMap(requireFloor: true)
        precondition(sensed.route(from: home, to: right) == nil)
        let ceiling = rectangle(Point(-2, -4), Point(2, -1.4), elevation: 2.4)
        sensed.update(id: id, surface: ceiling)
        precondition(!sensed.hasFloor && sensed.route(from: home, to: right) == nil)
        let full = rectangle(Point(-2, -4), Point(2, -1.4), elevation: 0.00)
        sensed.update(id: id, surface: full)
        precondition(sensed.hasFloor && sensed.route(from: home, to: right) == [right])
        var divider = Surface()
        divider.add(SIMD3(-0.52, 0, -4), SIMD3(-0.52, 1, -1), SIMD3(-0.52, 0, -1))
        sensed.update(id: overlapping, surface: divider)
        precondition(sensed.route(from: right, to: left) == nil)
        sensed.update(id: overlapping, surface: nil)
        let partial = rectangle(Point(-2, -4), Point(0.25, -1.4), elevation: 0.00)
        sensed.update(id: id, surface: partial)
        precondition(sensed.route(from: home, to: right) == nil)
        precondition(sensed.route(from: home, to: left) == [left])
        sensed.update(id: id, surface: nil)
        precondition(!sensed.hasFloor && sensed.route(from: home, to: left) == nil)
        print("Blocked destinations, rerouting, mesh changes, unknown floor and boundaries passed")
    }
}
