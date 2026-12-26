/** Build-time only. Uses a browser for the same CanvasTexture artwork that the WebXR gallery displays. */
import { Group, Vector3 } from 'three'
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js'
import { build } from './src/components/scene/environment/museum/build'
import { disposeMuseum } from './src/components/scene/environment/museum/kit'
import { museumScenes } from './src/components/scene/environment/scenes/museum'
import { exhibitNames } from './src/components/scene/environment/scenes/museumView'

export async function exportRoom(
  index: number,
  send: (file: string, data: string, base64: boolean) => Promise<void>
) {
  const scene = museumScenes[index]
  const { id } = scene
  const room = new Group()
  room.name = id
  const parts = build(room, index, false)
  for (const [i, { node, id, kind }] of parts.entries()) node.name = 'drive_' + id + '_' + kind + '_' + i
  room.updateMatrixWorld(true)
  const glb = (await new GLTFExporter().parseAsync(room, {
    binary: true,
    onlyVisible: false,
    trs: true
  })) as ArrayBuffer
  const reader = new FileReader()
  const data = new Promise<string>((resolve, reject) => {
    reader.onerror = reject
    reader.onload = () => resolve(String(reader.result).split(',')[1])
  })
  reader.readAsDataURL(new Blob([glb]))
  await send(id + '.glb', await data, true)
  const meshes: object[] = []
  const textures: Promise<void>[] = []
  let triangles = 0
  const round = (x: number) => Math.round(x * 100000) / 100000
  room.traverse((obj) => {
    if (!('isMesh' in obj && obj.isMesh)) return
    const mesh = obj as import('three').Mesh<
      import('three').BufferGeometry,
      import('three').MeshBasicMaterial
    >
    const mat = mesh.material
    const geometry = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld)
    const { position, normal, uv, color } = geometry.attributes
    const colors: number[] = [],
      uvs: number[] = []
    const indices = geometry.index
      ? Array.from(geometry.index.array)
      : Array.from({ length: position.count }, (_, i) => i)
    for (let i = 0; i < position.count; i++) {
      colors.push(
        round(mat.color.r * (color?.getX(i) ?? 1)),
        round(mat.color.g * (color?.getY(i) ?? 1)),
        round(mat.color.b * (color?.getZ(i) ?? 1))
      )
      if (uv) uvs.push(round(uv.getX(i)), round(1 - uv.getY(i)))
    }
    let drive = mesh.parent
    while (drive && !drive.userData.drive) drive = drive.parent
    const pivot = drive?.getWorldPosition(new Vector3()).toArray() ?? [0, 0, 0]
    const axis = drive ? new Vector3(0, 0, 1).transformDirection(drive.matrixWorld).toArray() : [0, 0, 1]
    const texture = mat.map ? id + '-' + meshes.length + '.png' : ''
    if (mat.map)
      textures.push(
        send(texture, (mat.map.image as HTMLCanvasElement).toDataURL('image/png').split(',')[1], true)
      )
    meshes.push({
      name: mesh.name || 'mesh_' + meshes.length,
      positions: Array.from(position.array, round),
      normals: Array.from(normal.array, round),
      uvs,
      colors,
      indices,
      unlit: !!mat.isMeshBasicMaterial,
      transparent: mat.transparent,
      texture,
      drive: drive?.userData.drive.id ?? '',
      kind: drive?.userData.drive.kind ?? '',
      pivot,
      axis
    })
    triangles += indices.length / 3
    geometry.dispose()
  })
  const things = scene.stage.things.map((thing) => ({ ...thing, name: exhibitNames[thing.id] }))
  await Promise.all(textures)
  await send(id + '.json', JSON.stringify({ id, meshes, things }), false)
  disposeMuseum(room)
  return {
    id,
    title: scene.title,
    label: scene.label,
    about: scene.about,
    guide: scene.guide,
    things,
    triangles,
    meshes: meshes.length,
    parts: parts.map((part) => part.node.name)
  }
}
