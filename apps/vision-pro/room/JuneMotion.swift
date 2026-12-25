import Foundation
import simd

/// A short step stays in the visitor's chosen patch of floor. Distances are meters.
struct JuneMotion {
    static let home = SIMD2<Float>(0, -3.47)
    static let marks: [SIMD2<Float>] = [SIMD2(-1.12, -3.18), home, SIMD2(1.12, -3.18)]
    static let duration: Float = 119.0 / 30
    static let floorCenter = SIMD3<Float>(0, 0, -2.625)
    static let floorSize = SIMD3<Float>(3.2, 0.01, 1.95)
    private(set) var point = home
    private(set) var target: SIMD2<Float>?
    private(set) var speed: Float = 0
    private(set) var yaw: Float = 0
    private(set) var lead: Float = 0
    private(set) var cycle: Float = 0
    private(set) var weight: Float = 0
    private(set) var elapsed: Float = 0
    private(set) var gesture: String?
    private(set) var gestureAge: Float = 0
    private(set) var turnSpan: Float = 0
    private(set) var turnPhase: Float = 0
    var turnWeight: Float {
        Self.ease(turnPhase / 0.22) * Self.ease((1 - turnPhase) / 0.26) * Self.ease(abs(turnSpan) / 1.35)
    }
    static func angle(_ v: Float) -> Float { atan2(sin(v), cos(v)) }
    static func ease(_ v: Float) -> Float {
        let t = min(1, max(0, v))
        return t * t * (3 - 2 * t)
    }
    static func permitted(_ p: SIMD2<Float>) -> Bool {
        p.x.isFinite && p.y.isFinite && abs(p.x) <= 1.6 && p.y >= -3.6 && p.y <= -1.65
    }
    mutating func reposition(to p: SIMD2<Float>) {
        guard Self.permitted(p) else { return }
        self = JuneMotion()
        point = p
        yaw = atan2(-p.x, -p.y)
    }
    mutating func walk(to p: SIMD2<Float>) {
        guard Self.permitted(p) else { return }
        if simd_distance(point, p) < 0.045 {
            stop()
            return
        }
        target = p
    }
    mutating func stop() {
        target = nil
        speed = 0
    }
    mutating func play(_ name: String) {
        guard gesture == nil && (name == "greet" || name == "present") else { return }
        gesture = name
        gestureAge = 0
    }
    mutating func advance(_ dt: Float, stroll: Float, walk: Float) {
        guard dt.isFinite && dt > 0 else { return }
        // Bound integration after tracking loss or a long render stall.
        var time = min(0.12, dt)
        while time > 0 {
            let h = min(time, 1.0 / 90)
            tick(h, stroll: stroll, walk: walk)
            time -= h
        }
    }
    var gestureWeight: Float {
        guard gesture != nil else { return 0 }
        return Self.ease(gestureAge / 0.44) * Self.ease((Self.duration - gestureAge) / 0.53)
    }
    var brisk: Float { Self.ease((speed - 0.78) / 0.4) }
    private mutating func tick(_ dt: Float, stroll: Float, walk: Float) {
        elapsed += dt
        if gesture != nil {
            gestureAge += dt
            if gestureAge >= Self.duration { gesture = nil }
        }
        let delta = (target ?? .zero) - point
        let distance = simd_length(delta)
        let desiredYaw = atan2(delta.x, delta.y)
        let error = Self.angle(desiredYaw - yaw)
        let turn = max(-2.55, min(2.55, error * 6.2))
        if turnSpan == 0 && abs(error) > 0.48 {
            turnSpan = error
            turnPhase = 0
        }
        if turnSpan != 0 {
            // Finish a redirected pivot with a short fade, then choose the next support foot.
            let directed = turn * turnSpan > 0 && abs(error) <= abs(turnSpan) + 0.1
            turnPhase = min(1, turnPhase + dt * (directed ? max(0.9, abs(turn / turnSpan)) : 6))
            if turnPhase >= 1 { turnSpan = 0 }
        }
        yaw = Self.angle(yaw + turn * dt)
        lead += (min(0.42, max(-0.42, error * 0.65)) - lead) * (1 - exp(-dt * 9))
        var step: Float = 0
        if let destination = target, distance > 0.002 {
            let allowed = min(1.17, sqrt(2 * 1.65 * distance))
            let wanted = allowed * (1 - Self.ease((abs(error) - 0.10) / 0.85))
            speed += max(-3.3 * dt, min(2.0 * dt, wanted - speed))
            step = min(distance, speed * dt * max(0, cos(error)))
            point += delta * (step / distance)
            if distance - step <= 0.002 {
                point = destination
                target = nil
                speed = 0
            }
        } else if let destination = target {
            point = destination
            target = nil
            speed = 0
        }
        let gait = Self.ease(speed / 0.68)
        weight += (gait - weight) * (1 - exp(-dt * (gait > weight ? 13 : 8)))
        let stride = max(0.1, stroll + (walk - stroll) * brisk)
        cycle = (cycle + step / stride).truncatingRemainder(dividingBy: 1)
        if weight < 0.001 && target == nil {
            cycle = 0
            weight = 0
        }
    }
}
