import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { rollOf } from './armFit'
import { findTwistJoints, turnTwistJoints } from './armTwist'

const UP = new THREE.Vector3(0, 1, 0)
const degrees = THREE.MathUtils.radToDeg
const roll = (angle: number) => new THREE.Quaternion().setFromAxisAngle(UP, THREE.MathUtils.degToRad(angle))

/** An arm built bent and rolled, with the joints that scripts/rpm-hd.mjs adds, and what turns them for its pose. */
const buildArm = () => {
  const bone = (name: string, parent: THREE.Object3D, rest: THREE.Euler, userData = {}) => {
    const joint = new THREE.Bone()
    joint.name = name
    joint.position.y = 0.25
    joint.rotation.copy(rest)
    Object.assign(joint.userData, userData)
    parent.add(joint)
    return joint
  }
  const straight = new THREE.Euler()
  const root = new THREE.Group()
  const arm = bone('LeftArm', root, new THREE.Euler(0.4, 0.2, -2))
  const forearm = bone('LeftForeArm', arm, new THREE.Euler(0.1, 0, 0.4))
  const hand = bone('LeftHand', forearm, new THREE.Euler(0.1, -0.3, 0.2))
  const twists = [
    bone('LeftArmTwist1', arm, straight, { rollsWith: 'LeftArm', share: -1 }),
    bone('LeftArmTwist2', arm, straight, { rollsWith: 'LeftArm', share: -0.5 }),
    bone('LeftForeArmTwist1', forearm, straight, { rollsWith: 'LeftHand', share: 0.5 }),
    bone('LeftForeArmTwist2', forearm, straight, { rollsWith: 'LeftHand', share: 1 })
  ]
  const joints = findTwistJoints(root)
  const rolls = () => {
    turnTwistJoints(joints)
    return twists.map(({ quaternion }) => degrees(rollOf(quaternion)))
  }
  return { arm, hand, rolls }
}

const expectRolls = (actual: number[], expected: number[]) =>
  actual.forEach((value, i) => expect(value, `joint ${i}`).toBeCloseTo(expected[i], 4))

describe('the twist joints of an arm', () => {
  it('stay as they are while the arm is as it was built', () => {
    expectRolls(buildArm().rolls(), [0, 0, 0, 0])
  })

  it('take the roll of the upper arm back, all of it at the shoulder and half of it half way down', () => {
    const { arm, rolls } = buildArm()
    // Raised, and rolled by 60 degrees about its own line
    arm.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.9)).multiply(roll(60))
    expectRolls(rolls(), [-60, -30, 0, 0])
  })

  it('follow the roll of the hand, half of it half way along the forearm and all of it at the wrist', () => {
    const { hand, rolls } = buildArm()
    const rest = hand.quaternion.clone()
    const bent = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), 0.5)
    hand.quaternion.copy(roll(-70)).multiply(bent).multiply(rest)
    expectRolls(rolls(), [0, 0, -35, -70])
  })

  it('never jump, however far the arm rolls', () => {
    const { arm, rolls } = buildArm()
    const rest = arm.quaternion.clone()
    let before = 0
    for (let angle = 0; angle <= 720; angle += 5) {
      arm.quaternion.copy(rest).multiply(roll(angle))
      const [first] = rolls()
      expect(Math.abs(first - before), `at ${angle}`).toBeLessThan(5.001)
      before = first
    }
  })
})

describe('the Ready Player Me avatars', () => {
  const AVATARS = fileURLToPath(new URL('../../../../../../assets/avatars/', import.meta.url))
  const files = readdirSync(AVATARS).filter((name) => name.endsWith('.hd.glb'))

  it('are thirteen files', () => expect(files).toHaveLength(13))

  it.each(files)('%s has two twist joints along each upper arm and each forearm', (file) => {
    const bytes = readFileSync(AVATARS + file)
    const { nodes, skins } = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12))) as {
      nodes: Array<{ name: string; children?: number[]; extras?: { rollsWith?: string; share?: number } }>
      skins: Array<{ joints: number[] }>
    }
    const childOf = (index: number) => nodes.find(({ children }) => children?.includes(index))?.name
    const twists = nodes.flatMap(({ name, extras }, i) => (extras?.rollsWith ? [[name, childOf(i), extras.rollsWith, extras.share]] : []))
    expect(twists).toEqual(
      ['Left', 'Right'].flatMap((side) => [
        [`${side}ArmTwist1`, `${side}Arm`, `${side}Arm`, -1],
        [`${side}ArmTwist2`, `${side}Arm`, `${side}Arm`, -0.5],
        [`${side}ForeArmTwist1`, `${side}ForeArm`, `${side}Hand`, 0.5],
        [`${side}ForeArmTwist2`, `${side}ForeArm`, `${side}Hand`, 1]
      ])
    )
    for (const [name] of twists) expect(skins[0].joints).toContain(nodes.findIndex((node) => node.name === name))
  })
})
