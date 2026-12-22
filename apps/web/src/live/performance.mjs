import * as T from 'three'
const sin = Math.sin,
  clip = (x) => Math.min(1, Math.max(0, x))
const smooth = (x) => clip(x) ** 2 * (3 - 2 * clip(x)),
  bell = (x, w) => Math.exp(-Math.pow(x / w, 2)),
  V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z)
const axes = [
  ['pbm', 1, 0.93],
  ['fv', 2, 0.86],
  ['θð', 3, 0.77],
  ['dtɾT', 4, 0.63],
  ['kgɡŋx', 5, 0.62],
  ['ʃʒʤʧ', 6, 0.85],
  ['sz', 7, 0.72],
  ['ln', 8, 0.65],
  ['ɹrɚɝ', 9, 0.63],
  ['aɑæʌɐɒ', 10, 0.79],
  ['ɛeəɜɐ', 11, 0.66],
  ['ijɪ', 12, 0.69],
  ['oɔQO', 13, 0.85],
  ['uwʊ', 14, 0.81],
  ['IAW', 10, 0.79],
  ['Y', 13, 0.68],
  ['h', 10, 0.3]
]
function speech(d, line) {
  const all = []

  let stress = false
  for (const [dt, s, dur] of line.ipa) {
    if (s === 'ˈ') {
      stress = true
      continue
    }
    const target = axes.find((a) => a[0].includes(s))
    if (!target) continue
    const t = dt + line.start
    const vowel = target[1] >= 10
    let gain = target[2] * (vowel ? (stress ? 1.08 : 0.9) : 1) * (s === 'ə' ? 0.69 : 1)
    if (vowel) {
      stress = false
      gain *= d.id === 'moon' ? 0.794 : d.id === 'supper' ? 0.905 : 1
    }
    const dip = { A: 12, I: 12, W: 14, Q: 14, O: 14, Y: 12 }[s]
    const index = s === 'A' ? 11 : target[1]
    if (dip && dur > 0.074) {
      all.push([t, t + dur * 0.6, index, gain])
      all.push([t + dur * 0.6, t + dur, dip, gain * 0.84])
    } else all.push([t, t + dur, index, gain])
  }
  return all
}
export function performer(model, edit) {
  const { a, mixer, act, bone, at } = model
  const face = []
  a.traverse((o) => {
    if (o.morphTargetInfluences?.length === 67) face.push(o.morphTargetInfluences)
    if (o.material?.transparent) {
      o.material.alphaTest = 0.035
      o.material.depthWrite = false
    }
  })
  if (!face.length) throw Error('missing face controls')
  const morph = new Float32Array(67),
    h = bone('Head')
  let last = null,
    aa = []
  const phase = { supper: 1.13, wheels: 1.67, moon: 0.6, vinyl: 2.55 }[edit.id]
  const rest = h.quaternion.clone()
  const offset = { supper: 3, wheels: 7, moon: 9, vinyl: 14 }[edit.id]
  const eyes = () => at('LEye').lerp(at('REye'), 0.5)
  return (t, angle, line, clock, listening, gait) => {
    if (last !== line) {
      last = line
      aa = line ? speech(edit, line) : []
    }
    const talk = line ? smooth((clock - line.start + 0.15) / 0.22) * smooth((line.end + 0.14 - clock) / 0.24) : 0
    const listen = listening ? 1 : 0
    const age = line ? clock - line.start : 0
    const happy = beingPositive(line) ? bell(age - 0.21, 0.61) : 0.16 * talk
    const consider = listen * 0.45 * (1 + sin(t * 2.1))
    const emphasis = talk * bell(age - 0.38, 0.32)
    const move = 0.29 + 0.7 * talk
    const weight = gait?.weight ?? 0
    act.talk.setEffectiveWeight(move * (1 - weight))
    act.listen.setEffectiveWeight((1 - move) * (1 - weight))
    const time = offset + t * 0.91
    if (gait) {
      act.walk.setEffectiveWeight(weight)
      // Distance falls while stepping back, so the clip plays in reverse and wraps below zero.
      const strides = gait.distance / model.stride
      act.walk.time = (strides - Math.floor(strides)) * act.walk.getClip().duration
      for (const action of [act.listen, act.talk]) action.time = time % action.getClip().duration
      mixer.update(0)
    } else mixer.setTime(time)
    a.position.set(0, 0, 0)
    h.quaternion.copy(rest)
    a.rotation.set(0, gait ? 0 : sin(t * 0.57 + phase) * 0.032 + angle * 0.25, 0)
    a.updateMatrixWorld(true)
    if (!gait) {
      const delta = eyes()
      a.position.x += -delta.x * 0.75
      a.position.z += (-delta.z + 0.1) * 0.76
    }
    a.updateMatrixWorld(true)
    const nod = 0.041 * sin(t * 4.1) * consider + talk * (0.024 * sin(t * 4.2 + phase) + 0.017 * sin(t * 7))
    h.quaternion.copy(rest)
    // Rotate about the actual neck joint in world space, independently of the authored torso twist.
    a.updateMatrixWorld(true)
    const forward = V(0, 1, 0)
      .crossVectors(at('LEye').sub(at('REye')), V(0, 1, 0))
      .normalize()
    if (gait) forward.applyQuaternion(a.parent.getWorldQuaternion(new T.Quaternion()).invert())
    if (forward.z < 0) forward.negate()
    const yaw = Math.atan2(forward.x, forward.z)
    const qparent = h.parent.getWorldQuaternion(new T.Quaternion())
    const dQ = new T.Quaternion().setFromEuler(
      new T.Euler(
        nod + 0.038 + 0.032 * sin(1.43 * t + phase),
        angle * 0.91 - yaw * 0.89 + 0.033 * sin(t * 1.42 + phase) - 0.05 * consider,
        0.034 * sin(0.94 * t + phase) + 0.058 * consider - 0.036 * emphasis,
        'YXZ'
      )
    )
    h.quaternion.premultiply(qparent.clone().invert().multiply(dQ).multiply(qparent))
    a.updateMatrixWorld(true)
    morph.fill(0)
    const ft = clock + 0.035
    let closure = 0
    for (const [s, e, i, g] of aa) {
      if (ft < s - 0.11 || ft > e + 0.1) continue
      const k = smooth((ft - s + 0.06) / 0.079) * smooth((e - ft + 0.055) / 0.066)
      morph[i] = Math.max(morph[i], k * g)
      if (i === 1) closure = Math.max(closure, k)
    }
    let sum = 0
    for (let i = 2; i <= 14; i++) sum += morph[i]
    for (let i = 2; i <= 14; i++) morph[i] *= (1 - 0.96 * closure) / Math.max(1, sum / 0.94)
    function m(i, x) {
      morph[i + 14] = clip(x)
    }
    const open = morph[10] + morph[11] * 0.56 + morph[12] * 0.39 + morph[13] * 0.7 + morph[14] * 0.25
    const smile =
      (0.155 + 0.073 * sin(t * 1.81) + 0.275 * happy + 0.082 * listen) * (1 - 0.83 * closure - 0.34 * open)
    m(44, smile)
    m(45, smile * 1.11)
    m(7, smile * 0.5)
    m(8, smile * 0.5)
    m(25, 0.135 * open)
    m(27, 0.13 * closure)
    const brow = 0.107 + consider * 0.218 + 0.16 * happy + 0.17 * emphasis + 0.05 * sin(t * 3.29)
    m(3, brow)
    m(4, brow * 0.79 + 0.14 * consider)
    m(5, brow * 0.56)
    m(1, 0.08 * listen)
    m(2, 0.07 * listen)
    const bl = bell(((t + phase) % 3.79) - 2.2, 0.064)
    m(9, bl)
    m(10, bl)
    m(19, 0.054 + 0.068 * smile)
    m(20, 0.054 + 0.068 * smile)
    m(21, emphasis * 0.09)
    m(22, emphasis * 0.09)
    const glance = sin(t * 1.68 + phase) * 0.047 + 0.072 * consider
    m(15, glance)
    m(14, glance)
    m(16, -glance)
    m(13, -glance)
    for (const values of face) for (let i = 0; i < 67; i++) values[i] = morph[i]
    return eyes()
  }
}

function beingPositive(line) {
  return line && /\b(yes|right|exactly|great|good|nice|perfect|welcome|first|try|together)\b/i.test(line.text)
}
