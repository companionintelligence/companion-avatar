type Vec3 = [number, number, number]

/**
 * The headset starts at the tracked floor origin looking along local -Z. Put
 * that origin on the same side as the portrait camera, outside the avatar.
 * Keep Y at floor level so the runtime supplies the user's actual eye height.
 */
export function xrFraming(target: Vec3, position: Vec3): { position: Vec3; rotation: Vec3 } {
  const dx = position[0] - target[0]
  const dz = position[2] - target[2]
  const yaw = Math.hypot(dx, dz) > 1e-5 ? Math.atan2(dx, dz) : 0
  const distance = 1.8
  return {
    position: [target[0] + Math.sin(yaw) * distance, 0, target[2] + Math.cos(yaw) * distance],
    rotation: [0, yaw, 0]
  }
}
