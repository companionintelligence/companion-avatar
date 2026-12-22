import Foundation
import simd

@main struct RoomMotionTests {
    static func testRoute(_ frames: [Float]) {
        var motion = JuneMotion()
        var cycles: Float = 0
        var fastest: Float = 0
        var movingGesture = false
        var pivot: Float = 0
        for (index, goal) in [JuneMotion.marks[2], JuneMotion.marks[0], SIMD2(0.38, -3.08), JuneMotion.home]
            .enumerated()
        {
            motion.walk(to: goal)
            if index == 1 { motion.play("present") }
            var step = 0
            while motion.target != nil {
                let t = frames[step % frames.count]
                let before = motion
                motion.advance(t, stroll: 1.296875, walk: 1.4560547)
                let travel = simd_distance(motion.point, before.point)
                precondition(travel <= 1.171 * t + 0.0021)
                precondition(abs(JuneMotion.angle(motion.yaw - before.yaw)) <= 2.551 * t + 0.00001)
                precondition(JuneMotion.permitted(motion.point))
                precondition((0...1).contains(motion.weight))
                precondition((0...1).contains(motion.turnWeight))
                pivot = max(pivot, motion.turnWeight)
                precondition(abs(motion.lead) <= 0.421)
                precondition((0...1).contains(motion.gestureWeight))
                if motion.gestureWeight > 0.8 && motion.weight > 0.8 { movingGesture = true }
                cycles += (motion.cycle - before.cycle + 1).truncatingRemainder(dividingBy: 1)
                fastest = max(fastest, motion.speed)
                step += 1
                precondition(step < 1600)
            }
            precondition(motion.point == goal && motion.speed == 0)
            for _ in 0..<200 { motion.advance(1 / 90, stroll: 1.3, walk: 1.456) }
            precondition(motion.weight == 0 && motion.cycle == 0)
            precondition(abs(JuneMotion.angle(motion.yaw - atan2(-goal.x, -goal.y))) < 0.01)
        }
        precondition(cycles > 3.4 && cycles < 5.0 && pivot > 0.95 && fastest > 1.13 && movingGesture)
        print("4 arrivals, settled orientation, peak speed", fastest, "cycles", cycles)
    }
    static func main() {
        for hz in [24, 30, 60, 90, 120] { testRoute([1 / Float(hz)]) }
        testRoute([0.008, 0.017, 0.009, 0.019, 0.052])
        var m = JuneMotion()
        for point: SIMD2<Float> in [
            SIMD2(.infinity, -3), SIMD2(0, .nan), SIMD2(1, -1.5), SIMD2(0, -4), SIMD2(-1.7, -3),
        ] {
            m.walk(to: point)
            precondition(m.target == nil)
        }
        m.walk(to: JuneMotion.marks[0])
        m.advance(.nan, stroll: 1.3, walk: 1.46)
        m.advance(-1, stroll: 1.3, walk: 1.46)
        precondition(m.elapsed == 0)
        m.advance(120, stroll: 1.3, walk: 1.46)
        precondition(m.elapsed < 0.121)
        for _ in 0..<70 { m.advance(1 / 90, stroll: 1.3, walk: 1.46) }
        precondition(m.speed > 0)
        m.walk(to: JuneMotion.marks[2])
        for _ in 0..<45 { m.advance(1 / 90, stroll: 1.3, walk: 1.46) }
        m.stop()
        let stopped = m.point
        m.play("greet")
        m.play("present")
        precondition(m.gesture == "greet" && m.gestureWeight == 0)
        for _ in 0..<370 { m.advance(1 / 90, stroll: 1.3, walk: 1.46) }
        precondition(m.gesture == nil && m.gestureWeight == 0)
        precondition(stopped == m.point && m.target == nil && m.weight == 0)
        m.walk(to: stopped)
        precondition(m.target == nil)
        m.walk(to: JuneMotion.marks[2])
        m.play("present")
        m.reposition(to: .init(.nan, 0))
        precondition(m.target != nil)
        m.reposition(to: JuneMotion.marks[0])
        precondition(m.point == JuneMotion.marks[0] && m.target == nil && m.speed == 0 && m.gesture == nil)
        print("Bounds, interruption, tracking stall and overlay checks passed")
    }
}
