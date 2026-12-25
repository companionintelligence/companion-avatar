"""Builds one room of the app, from its script beside this one.

    /Applications/Blender*.app/Contents/MacOS/Blender -b --factory-startup -P scripts/rooms/build.py -- kitchen --look

--look            pictures of the room as the app's camera sees it, in a few seconds each. Nothing is baked.
--desktop         with --look: as a computer shows it. Phones and headsets bend the colours, a computer does not.
--eye x,y,z --to x,y,z   the same from somewhere else. Repeat them together for more pictures.
--bake            bakes the light into one texture and writes the .glb. Takes minutes.
--draft           a small, rough bake, for a first try in the app.
--out DIR         where to write. assets/environments for --bake, or a folder of your own.
--size --samples  of the baked texture, 4096 and 96.
"""

import argparse
import importlib.util
import json
import math
import os
import struct
import subprocess
import sys
import time

import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

here = os.path.dirname(os.path.abspath(__file__))
sys.dont_write_bytecode = True
sys.path.insert(0, here)
from kit import AXES, Room  # noqa: E402

args = argparse.ArgumentParser()
args.add_argument('name')
args.add_argument('--look', action='store_true')
args.add_argument('--desktop', action='store_true')
args.add_argument('--bake', action='store_true')
args.add_argument('--draft', action='store_true')
args.add_argument('--eye', action='append', default=[])
args.add_argument('--to', action='append', default=[])
args.add_argument('--out')
args.add_argument('--size', type=int, default=4096)
args.add_argument('--samples', type=int, default=96)
args.add_argument('--quality', type=int, default=82)
args.add_argument('--fov', type=float, default=50)
opts = args.parse_args(sys.argv[sys.argv.index('--') + 1 :])
if opts.draft:
    opts.bake, opts.size, opts.samples = True, min(opts.size, 1024), min(opts.samples, 24)
# The brightest light the texture can hold, as a multiple of white. The app multiplies it back.
HEADROOM = 2.0
started = time.time()


def say(*words):
    print(f'[{time.time() - started:6.1f}s]', *words, flush=True)


bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
cycles = bpy.context.preferences.addons['cycles'].preferences
for kind in ('METAL', 'OPTIX', 'CUDA', 'HIP'):
    try:
        cycles.compute_device_type = kind
    except TypeError:
        continue
    cycles.get_devices()
    for device in cycles.devices:
        device.use = device.type == kind
    scene.cycles.device = 'GPU'
    break

spec = importlib.util.spec_from_file_location(opts.name, os.path.join(here, opts.name.replace('-', '_') + '.py'))
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
room = Room()
module.build(room)
say(len(room.parts), 'parts,', len(room.materials), 'surfaces')

vector = lambda text: tuple(float(n) for n in text.split(','))


def camera(eye, target):
    data = bpy.data.cameras.new('eye')
    data.sensor_fit = 'VERTICAL'
    data.angle = math.radians(opts.fov)
    thing = bpy.data.objects.new('eye', data)
    scene.collection.objects.link(thing)
    where, aim = AXES @ Vector(eye), AXES @ Vector(target)
    thing.location = where
    thing.rotation_euler = (aim - where).to_track_quat('-Z', 'Y').to_euler()
    scene.camera = thing


# --- one mesh out of all the parts -------------------------------------------------------------------------------------


def joined(things):
    """All the parts as arrays, each corner knowing where it was on its own part."""
    points, places, spans, loops, starts, materials, smooths, details, nodes = [], [], [], [], [], [], [], [], []
    slots, count, corner = [], 0, 0
    graph = bpy.context.evaluated_depsgraph_get()
    for thing in things:
        mesh = bpy.data.meshes.new_from_object(thing.evaluated_get(graph))
        n = len(mesh.vertices)
        local = np.empty(n * 3, np.float32)
        mesh.vertices.foreach_get('co', local)
        local = local.reshape(-1, 3)
        world = np.array(thing.matrix_world)
        points.append(local @ world[:3, :3].T + world[:3, 3])
        places.append(local)
        low, size = local.min(0), np.maximum(np.ptp(local, 0), 1e-6)
        spans.append((local - low) / size)
        index = np.empty(len(mesh.loops), np.int32)
        mesh.loops.foreach_get('vertex_index', index)
        loops.append(index + count)
        first = np.empty(len(mesh.polygons), np.int32)
        mesh.polygons.foreach_get('loop_start', first)
        starts.append(first + corner)
        slot = thing.data.materials[0]
        if slot not in slots:
            slots.append(slot)
        materials.append(np.full(len(first), slots.index(slot), np.int32))
        smooth = np.empty(len(first), bool)
        mesh.polygons.foreach_get('use_smooth', smooth)
        smooths.append(smooth)
        details.append(np.full(len(first), thing['detail'], np.float32))
        nodes.append(np.full(len(first), thing['mover'], np.int32))
        sharp = mesh.attributes.get('sharp_edge')
        if sharp is not None:
            keep = np.empty(len(mesh.edges), bool)
            sharp.data.foreach_get('value', keep)
            pairs = np.empty(len(mesh.edges) * 2, np.int32)
            mesh.edges.foreach_get('vertices', pairs)
            sharps.append(pairs.reshape(-1, 2)[keep] + count)
        count += n
        corner += len(index)
    stack = np.concatenate
    mesh = bpy.data.meshes.new('room')
    points, loops, starts = stack(points), stack(loops), stack(starts)
    mesh.vertices.add(len(points))
    mesh.vertices.foreach_set('co', points.astype(np.float32).ravel())
    mesh.loops.add(len(loops))
    mesh.loops.foreach_set('vertex_index', loops)
    mesh.polygons.add(len(starts))
    mesh.polygons.foreach_set('loop_start', starts)
    mesh.update(calc_edges=True)
    for slot in slots:
        mesh.materials.append(slot)
    mesh.polygons.foreach_set('material_index', stack(materials))
    mesh.polygons.foreach_set('use_smooth', stack(smooths))
    for name, values in (('place', places), ('span', spans)):
        mesh.attributes.new(name, 'FLOAT_VECTOR', 'POINT').data.foreach_set(
            'vector', stack(values).astype(np.float32).ravel()
        )
    mesh.attributes.new('detail', 'FLOAT', 'FACE').data.foreach_set('value', stack(details))
    mesh.attributes.new('node', 'INT', 'FACE').data.foreach_set('value', stack(nodes))
    if sharps:
        wanted = {tuple(sorted(pair)) for pair in stack(sharps).tolist()}
        edges = np.empty(len(mesh.edges) * 2, np.int32)
        mesh.edges.foreach_get('vertices', edges)
        flags = [tuple(sorted(pair)) in wanted for pair in edges.reshape(-1, 2).tolist()]
        mesh.attributes.new('sharp_edge', 'BOOLEAN', 'EDGE').data.foreach_set('value', flags)
    thing = bpy.data.objects.new('room', mesh)
    scene.collection.objects.link(thing)
    return thing


sharps = []
whole, movers = joined(room.parts), room.movers
for part in room.parts:
    bpy.data.objects.remove(part)
mesh = whole.data
say(len(mesh.vertices), 'points,', len(mesh.polygons), 'faces,', len(movers), 'moving pieces')

for pane in room.panes:
    glass = bpy.data.materials.new('glass')
    glass.use_nodes = True
    tree = glass.node_tree
    clear = tree.nodes.new('ShaderNodeBsdfTransparent')
    tree.links.new(clear.outputs[0], tree.nodes['Material Output'].inputs['Surface'])
    pane['color'] = list(pane.data.materials[0].node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value)
    pane.data.materials[0] = glass

out = opts.out or os.path.join(here, '..', '..', 'assets', 'environments')
os.makedirs(out, exist_ok=True)

# --- pictures ----------------------------------------------------------------------------------------------------------

if opts.look or opts.eye:
    if not opts.out:
        sys.exit('--look writes pictures, so give it an --out folder outside the repository')
    views = [(vector(e), vector(t)) for e, t in zip(opts.eye, opts.to)] or [(room.eye, room.target)]
    scene.cycles.samples = 48
    scene.cycles.use_denoising = True
    scene.render.resolution_x, scene.render.resolution_y = 1120, 630
    # The nearest thing Blender has to the tone curve the app draws with, which is three.js's ACES: 1 / 0.6 brighter.
    for name in ('Standard',) if opts.desktop else ('ACES 1.3', 'AgX'):
        try:
            scene.view_settings.view_transform = name
            break
        except TypeError:
            continue
    scene.view_settings.exposure = 0 if opts.desktop else math.log2(1 / 0.6)
    for i, (eye, target) in enumerate(views):
        camera(eye, target)
        scene.render.filepath = os.path.join(out, f'{opts.name}-look-{i}.png')
        bpy.ops.render.render(write_still=True)
        say('drew', scene.render.filepath)

if not opts.bake:
    sys.exit()

# --- what can be seen, and from how near ---------------------------------------------------------------------------------

import bmesh  # noqa: E402

# A bent face stands in front of its own middle, so those are cut into flat ones first.
shape = bmesh.new()
shape.from_mesh(mesh)
bmesh.ops.connect_verts_nonplanar(shape, angle_limit=math.radians(1), faces=shape.faces)
shape.to_mesh(mesh)
shape.free()

count = len(mesh.polygons)
normals = np.empty(count * 3, np.float32)
mesh.polygons.foreach_get('normal', normals)
facing = [Vector(normal) for normal in normals.reshape(-1, 3)]
piece_of = np.empty(count, np.int32)
mesh.attributes['node'].data.foreach_get('value', piece_of)
points, sides = [v.co for v in mesh.vertices], [tuple(p.vertices) for p in mesh.polygons]
steps = lambda a, b: np.linspace(a + 0.35, b - 0.35, max(2, round((b - a) / 0.9)))
left, far, right, front = room.inside
eyes = [AXES @ Vector((x, y, z)) for x in steps(left, right) for z in steps(far, front) for y in (0.7, 1.25, 1.75)]
eyes.append(AXES @ Vector(room.eye))
# Evenly over a whole sphere.
turns = np.arange(30000) + 0.5
polar, round_ = np.arccos(1 - 2 * turns / len(turns)), math.pi * (1 + 5**0.5) * turns
ways = np.stack([np.sin(polar) * np.cos(round_), np.sin(polar) * np.sin(round_), np.cos(polar)], 1)
ways = [Vector(way) for way in ways]
nearest = np.full(count, np.inf)
for piece in np.unique(piece_of):
    # What moves, or comes and goes, hides nothing for long. What turns shows its other side in time, too.
    turning = piece and 'spin' in movers[piece - 1][1]
    around = np.flatnonzero(np.isin(piece_of, [piece] if turning else [0, piece]))
    tree = BVHTree.FromPolygons(points, [sides[i] for i in around])
    for index in np.flatnonzero(piece_of == piece):
        normal, corners = facing[index], [points[v] for v in sides[index]]
        middle = sum(corners, Vector()) / len(corners)
        order = sorted(eyes, key=lambda eye: (eye - middle).length_squared)
        for spot in [middle] + [middle.lerp(c, near) for near in (0.85, 0.97, 0.5) for c in corners]:
            for eye in order:
                aim = eye - spot
                away = aim.length
                if away >= nearest[index]:
                    break
                if aim.dot(normal) > 0 and tree.ray_cast(spot + normal * 0.0008, aim / away, away)[0] is None:
                    nearest[index] = away
                    break
    # Of a large face only a strip may show, between those spots. So look every way from the same places, too.
    for eye in eyes:
        for way in ways:
            _, _, hit, away = tree.ray_cast(eye, way)
            if hit is not None and away < nearest[around[hit]] and facing[around[hit]].dot(way) < 0:
                nearest[around[hit]] = away
seen = np.isfinite(nearest)
say(f'{(~seen).sum()} faces of {count} that nobody can see are left out')

shape = bmesh.new()
shape.from_mesh(mesh)
shape.faces.ensure_lookup_table()
layer = shape.faces.layers.float.new('near')
for face, near in zip(shape.faces, nearest):
    face[layer] = near if math.isfinite(near) else -1
bmesh.ops.delete(shape, geom=[f for f in shape.faces if f[layer] < 0], context='FACES')
shape.to_mesh(mesh)
shape.free()

# --- where each face is on the texture -----------------------------------------------------------------------------------

for thing in bpy.data.objects:
    thing.select_set(False)
bpy.context.view_layer.objects.active = whole
whole.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0, area_weight=0, scale_to_bounds=False)
bpy.ops.object.mode_set(mode='OBJECT')

shape = bmesh.new()
shape.from_mesh(mesh)
uv = shape.loops.layers.uv.active
near, detail = shape.faces.layers.float['near'], shape.faces.layers.float['detail']
shape.faces.ensure_lookup_table()
island = [-1] * len(shape.faces)
islands, twins, place_of = [], [], {}
for face in shape.faces:
    if island[face.index] >= 0:
        continue
    todo, group = [face], []
    island[face.index] = len(islands)
    while todo:
        one = todo.pop()
        group.append(one)
        for loop in one.loops:
            for other in loop.link_loops if hasattr(loop, 'link_loops') else [loop.link_loop_radial_next]:
                next_face = other.face
                if island[next_face.index] >= 0:
                    continue
                a, b = loop, other
                same = (a[uv].uv - b.link_loop_next[uv].uv).length < 1e-6 and (
                    a.link_loop_next[uv].uv - b[uv].uv
                ).length < 1e-6
                if same:
                    island[next_face.index] = len(islands)
                    todo.append(next_face)
    # What is `plain` is the same all over, so all of it shares one place. Hundreds of stars with a place each would lie
    # bright among the thin dark parts of the room, and shine into them wherever the app draws the texture small.
    light = mesh.materials[face.material_index]
    if light.get('plain') and place_of.setdefault(light.name, len(islands)) < len(islands):
        twins.append(([one.index for one in group], place_of[light.name]))
        for one in group:
            one.hide_set(True)
        continue
    islands.append(group)
for group in islands:
    area = sum(f.calc_area() for f in group)
    flat = 0
    for face in group:
        corners = [loop[uv].uv for loop in face.loops]
        flat += abs(sum(a.x * b.y - b.x * a.y for a, b in zip(corners, corners[1:] + corners[:1]))) / 2
    close = min(f[near] for f in group)
    # As sharp from where it will be seen as everything else is, within reason.
    wanted = max(f[detail] for f in group) / min(5, max(1.1, close))
    grow = wanted * math.sqrt(area / flat) if flat > 1e-12 else 1
    for face in group:
        for loop in face.loops:
            loop[uv].uv = loop[uv].uv * grow
islands = [[face.index for face in group] for group in islands]
shape.to_mesh(mesh)
shape.free()
say(len(islands), 'islands, and', len(twins), 'more that share a place')
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.select_all(action='SELECT')
bpy.ops.uv.pack_islands(
    rotate=True, scale=True, margin_method='FRACTION', margin=3.0 / opts.size, shape_method='AABB'
)
bpy.ops.object.mode_set(mode='OBJECT')
# An island thinner than a dot can miss the middle of every one, and would stay black. There is room for it to grow.
places = np.empty(len(mesh.loops) * 2, np.float32)
mesh.uv_layers.active.data.foreach_get('uv', places)
places = places.reshape(-1, 2)
for group in islands:
    loops = [loop for index in group for loop in mesh.polygons[index].loop_indices]
    low, high = places[loops].min(0), places[loops].max(0)
    middle = (low + high) / 2
    places[loops] = middle + (places[loops] - middle) * np.maximum(1, 1.05 / opts.size / np.maximum(high - low, 1e-9))
for group, twin in twins:
    shared = places[[loop for index in islands[twin] for loop in mesh.polygons[index].loop_indices]]
    places[[loop for index in group for loop in mesh.polygons[index].loop_indices]] = shared.mean(0)
mesh.uv_layers.active.data.foreach_set('uv', places.ravel())
say('packed')

# --- the light ---------------------------------------------------------------------------------------------------------


def target(name):
    image = bpy.data.images.new(name, opts.size, opts.size, alpha=False, float_buffer=True)
    image.colorspace_settings.name = 'Linear Rec.709'
    return image


def aim_at(image):
    for slot in mesh.materials:
        nodes = slot.node_tree.nodes
        node = nodes.get('bake') or nodes.new('ShaderNodeTexImage')
        node.name = 'bake'
        node.image = image
        nodes.active = node


camera(room.eye, room.target)
settings = scene.render.bake
settings.margin = max(4, opts.size // 256)
settings.margin_type = 'ADJACENT_FACES'
settings.view_from = 'ACTIVE_CAMERA'
scene.cycles.max_bounces = 8
scene.cycles.sample_clamp_indirect = 6
scene.cycles.use_denoising = False
scene.cycles.samples = opts.samples
light = target('light')
aim_at(light)
bpy.ops.object.bake(type='COMBINED', use_clear=True)
say('lit')
scene.cycles.samples = 4
color, bumps = target('color'), target('normal')
aim_at(color)
bpy.ops.object.bake(type='DIFFUSE', pass_filter={'COLOR'}, use_clear=True)
aim_at(bumps)
bpy.ops.object.bake(type='NORMAL', normal_space='OBJECT', use_clear=True)
say('guides')


def pixels(image):
    flat = np.empty(opts.size * opts.size * 4, np.float32)
    image.pixels.foreach_get(flat)
    return flat.reshape(opts.size, opts.size, 4)[:, :, :3]


def denoised():
    """Cycles' own denoiser, run on the texture as if it were a picture."""
    group = bpy.data.node_groups.new('clean', 'CompositorNodeTree')
    group.interface.new_socket('Image', in_out='OUTPUT', socket_type='NodeSocketColor')
    clean, end = group.nodes.new('CompositorNodeDenoise'), group.nodes.new('NodeGroupOutput')
    for image, socket in ((light, 'Image'), (color, 'Albedo'), (bumps, 'Normal')):
        node = group.nodes.new('CompositorNodeImage')
        node.image = image
        group.links.new(node.outputs[0], clean.inputs[socket])
    group.links.new(clean.outputs[0], end.inputs[0])
    scene.compositing_node_group = group
    scene.use_nodes = True
    whole.hide_render = True
    scene.cycles.samples = 1
    scene.render.resolution_x = scene.render.resolution_y = opts.size
    scene.render.resolution_percentage = 100
    file = os.path.join(bpy.app.tempdir, 'clean.exr')
    scene.render.image_settings.file_format = 'OPEN_EXR'
    scene.render.image_settings.color_depth = '32'
    scene.render.filepath = file
    bpy.ops.render.render(write_still=True)
    return pixels(bpy.data.images.load(file))


lit = denoised()
say('denoised')
gamma = np.clip(np.nan_to_num(lit) / HEADROOM, 0, 1)
gamma = np.where(gamma <= 0.0031308, gamma * 12.92, 1.055 * gamma ** (1 / 2.4) - 0.055)
picture = bpy.data.images.new('picture', opts.size, opts.size, alpha=False)
picture.colorspace_settings.name = 'Non-Color'
flat = np.ones((opts.size, opts.size, 4), np.float32)
flat[:, :, :3] = gamma
picture.pixels.foreach_set(flat.ravel())
png = os.path.join(bpy.app.tempdir, 'room.png')
picture.filepath_raw, picture.file_format = png, 'PNG'
picture.save()
webp = os.path.join(bpy.app.tempdir, 'room.webp')
subprocess.run(['cwebp', '-quiet', '-q', str(opts.quality), '-m', '6', '-sharp_yuv', png, '-o', webp], check=True)

# --- the file ----------------------------------------------------------------------------------------------------------

mesh.calc_loop_triangles()
uvs = np.empty(len(mesh.loops) * 2, np.float32)
mesh.uv_layers.active.data.foreach_get('uv', uvs)
uvs = uvs.reshape(-1, 2)
uvs[:, 1] = 1 - uvs[:, 1]
co = np.empty(len(mesh.vertices) * 3, np.float32)
mesh.vertices.foreach_get('co', co)
co = co.reshape(-1, 3)
triangles = np.empty(len(mesh.loop_triangles) * 3, np.int32)
mesh.loop_triangles.foreach_get('loops', triangles)
owners = np.empty(len(mesh.loop_triangles), np.int32)
mesh.loop_triangles.foreach_get('polygon_index', owners)
node_of = np.empty(len(mesh.polygons), np.int32)
mesh.attributes['node'].data.foreach_get('value', node_of)
vertex_of = np.empty(len(mesh.loops), np.int32)
mesh.loops.foreach_get('vertex_index', vertex_of)
triangles, owners = triangles.reshape(-1, 3), node_of[owners]

gltf = {
    'asset': {'version': '2.0', 'generator': 'scripts/rooms/build.py'},
    'extensionsUsed': ['KHR_materials_unlit', 'EXT_texture_webp'],
    'extensionsRequired': ['EXT_texture_webp'],
    'scene': 0,
    'scenes': [{'nodes': []}],
    'nodes': [],
    'meshes': [],
    'accessors': [],
    'bufferViews': [],
    'images': [{'mimeType': 'image/webp'}],
    'samplers': [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 33071, 'wrapT': 33071}],
    'textures': [{'sampler': 0, 'extensions': {'EXT_texture_webp': {'source': 0}}}],
    'materials': [
        {
            'name': 'baked',
            'pbrMetallicRoughness': {'baseColorTexture': {'index': 0}, 'metallicFactor': 0},
            'extensions': {'KHR_materials_unlit': {}},
            'extras': {'headroom': HEADROOM},
        }
    ],
}
blob = bytearray()


def view(data, goal=None):
    while len(blob) % 4:
        blob.append(0)
    gltf['bufferViews'].append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(data)})
    if goal:
        gltf['bufferViews'][-1]['target'] = goal
    blob.extend(data)
    return len(gltf['bufferViews']) - 1


def accessor(values, kind, component, goal, limits=False):
    gltf['accessors'].append(
        {'bufferView': view(values.tobytes(), goal), 'componentType': component, 'count': len(values), 'type': kind}
    )
    if limits:
        gltf['accessors'][-1].update(min=values.min(0).tolist(), max=values.max(0).tolist())
    return len(gltf['accessors']) - 1


back = np.array(AXES.inverted())


def primitive(places, texture, index, material):
    attributes = {'POSITION': accessor(places.astype(np.float32), 'VEC3', 5126, 34962, True)}
    if texture is not None:
        attributes['TEXCOORD_0'] = accessor(texture.astype(np.float32), 'VEC2', 5126, 34962)
    index = index.astype(np.uint16 if len(places) < 65536 else np.uint32).reshape(-1)
    count = accessor(index, 'SCALAR', 5123 if index.dtype == np.uint16 else 5125, 34963)
    return {'attributes': attributes, 'indices': count, 'material': material}


def node(name, primitives, **more):
    gltf['meshes'].append({'primitives': primitives})
    gltf['nodes'].append({'name': name, 'mesh': len(gltf['meshes']) - 1, **more})
    gltf['scenes'][0]['nodes'].append(len(gltf['nodes']) - 1)


total = 0
for which in range(len(movers) + 1):
    corners = triangles[owners == which].reshape(-1)
    if not len(corners):
        continue
    keys = np.concatenate([co[vertex_of[corners]], uvs[corners]], 1)
    unique, index = np.unique(np.round(keys, 6), axis=0, return_inverse=True)
    places = unique[:, :3]
    total += len(corners) // 3
    if which == 0:
        node('Room', [primitive(places @ back[:3, :3].T, unique[:, 3:], index, 0)])
        continue
    matrix, extras = movers[which - 1]
    # The part turns about its own origin, so its points are kept relative to that.
    own = np.array(matrix.inverted())
    app = AXES.inverted() @ matrix
    node(
        f'Moving{which}',
        [primitive(places @ own[:3, :3].T + own[:3, 3], unique[:, 3:], index, 0)],
        matrix=[round(app[r][c], 6) for c in range(4) for r in range(4)],
        extras=extras,
    )
for pane in room.panes:
    color4 = pane['color']
    gltf['materials'].append(
        {
            'name': 'glass',
            'pbrMetallicRoughness': {'baseColorFactor': [*color4[:3], pane['opacity']], 'metallicFactor': 0},
            'alphaMode': 'BLEND',
            'doubleSided': True,
            'extensions': {'KHR_materials_unlit': {}},
        }
    )
    pane.data.calc_loop_triangles()
    places = np.array([(AXES.inverted() @ pane.matrix_world) @ v.co for v in pane.data.vertices], np.float32)
    index = np.array([t.vertices for t in pane.data.loop_triangles], np.uint16)
    node('Glass', [primitive(places, None, index, len(gltf['materials']) - 1)])
with open(webp, 'rb') as file:
    gltf['images'][0]['bufferView'] = view(file.read())
while len(blob) % 4:
    blob.append(0)
gltf['buffers'] = [{'byteLength': len(blob)}]
text = json.dumps(gltf, separators=(',', ':')).encode()
text += b' ' * (-len(text) % 4)
path = os.path.join(out, opts.name + '.glb')
with open(path, 'wb') as file:
    file.write(struct.pack('<III', 0x46546C67, 2, 28 + len(text) + len(blob)))
    file.write(struct.pack('<II', len(text), 0x4E4F534A) + text)
    file.write(struct.pack('<II', len(blob), 0x004E4942) + blob)
say(f'{path}: {total} triangles, {os.path.getsize(path) / 1e6:.2f} MB, texture {os.path.getsize(webp) / 1e6:.2f} MB')
