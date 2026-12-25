"""
Builds the machine room the companion stands in: the 1970s mainframe hall that the web app opens on.

    blender --background --python-exit-code 1 --python scripts/machine-room.py -- <out folder> [look|draft|final]

The room is lit here, once, and its light is painted into one picture, so the app draws it without a single lamp:
a phone shows the same room as a desktop. `look` renders the app's opening views, `draft` paints a small picture
quickly, `final` the real one. scripts/machine-room-pack.mjs turns the result into the files the app loads.

The machines are the museum models in assets/props (docs/DIORAMA.md). Four of them lost their pictures on export; the
paint that the three used here get is plain colour: a pale frame, charcoal wells and doors in the Companion teal. No logo, label or
model number is made up. Reels, shelves, desk and sign are modelled below.

Lengths are metres in the app's axes: x to the right, y up, z towards the viewer. The companion stands at the origin.
"""
import math
import json
import random
import re
import sys
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

HERE = Path(__file__).resolve().parent
PROPS = HERE.parent / 'assets/props'
LOGO = HERE.parent / 'apps/web/public/assets/2024_CI__Logo_Banner_Color.svg'
OUT = Path(sys.argv[sys.argv.index('--') + 1])
MODE = sys.argv[sys.argv.index('--') + 2] if len(sys.argv) > sys.argv.index('--') + 2 else 'final'
rng = random.Random(1401)

# ── the room ─────────────────────────────────────────────────────────────────────────────────────────────────────────
HALF_WIDTH, HEIGHT, BACK, FRONT = 4.6, 2.9, -5.4, 3.3
TILE = 0.6

def srgb(hex_colour):
    c = [int(hex_colour[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)

BRAND = {'deep': srgb('#066c80'), 'teal': srgb('#00a9a7'), 'aqua': srgb('#72ddd4'), 'amber': srgb('#e8a24a')}

# ── materials ────────────────────────────────────────────────────────────────────────────────────────────────────────
def material(name, colour=(0.5, 0.5, 0.5), rough=0.5, metal=0.0, emit=None, strength=0.0, image=None, glow=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    b = nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*colour, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if emit:
        b.inputs['Emission Color'].default_value = (*emit, 1)
        b.inputs['Emission Strength'].default_value = strength
    if image:
        uv = nodes.new('ShaderNodeUVMap')
        uv.uv_map = 'UVMap'
        tex = nodes.new('ShaderNodeTexImage')
        tex.image = image
        links.new(uv.outputs['UV'], tex.inputs['Vector'])
        links.new(tex.outputs['Color'], b.inputs['Base Color'])
        if glow:
            light = nodes.new('ShaderNodeTexImage')
            light.image = glow
            links.new(uv.outputs['UV'], light.inputs['Vector'])
            links.new(light.outputs['Color'], b.inputs['Emission Color'])
            b.inputs['Emission Strength'].default_value = strength
    return m

def tiled(name, pixels, size, rough):
    """A material whose picture repeats every `size` metres over the floor or the ceiling."""
    h, w, _ = pixels.shape
    img = bpy.data.images.new(name, w, h, float_buffer=True)
    img.colorspace_settings.name = 'Linear Rec.709'
    img.pixels.foreach_set(np.dstack([pixels, np.ones((h, w))]).astype(np.float32).ravel())
    m = material(name, rough=rough)
    nodes, links = m.node_tree.nodes, m.node_tree.links
    geo, scale, tex = nodes.new('ShaderNodeNewGeometry'), nodes.new('ShaderNodeVectorMath'), nodes.new('ShaderNodeTexImage')
    scale.operation = 'SCALE'
    scale.inputs['Scale'].default_value = 1 / size
    tex.image = img
    links.new(geo.outputs['Position'], scale.inputs['Vector'])
    links.new(scale.outputs['Vector'], tex.inputs['Vector'])
    links.new(tex.outputs['Color'], nodes['Principled BSDF'].inputs['Base Color'])
    return m

def floor_picture(tiles=4, px=128):
    """Raised-floor panels: speckled vinyl, each one its own shade, a dark joint round it."""
    r = np.random.default_rng(3)
    n = tiles * px
    out = np.empty((n, n, 3))
    for i in range(tiles):
        for j in range(tiles):
            shade = 0.8 + 0.4 * r.random()
            speckle = 1 + 0.35 * (r.random((px, px, 1)) - 0.5)
            out[i * px:(i + 1) * px, j * px:(j + 1) * px] = np.array([0.115, 0.135, 0.14]) * shade * speckle
    k = np.arange(n) % px
    joint = (k < 2) | (k >= px - 1)
    out[joint, :] *= 0.18
    out[:, joint] *= 0.18
    return out

def ceiling_picture(tiles=2, px=160):
    r = np.random.default_rng(5)
    n = tiles * px
    holes = (r.random((n // 4, n // 4)) > 0.72).repeat(4, 0).repeat(4, 1)[..., None]
    out = np.array([0.42, 0.44, 0.43]) * (1 - 0.45 * holes)
    k = np.arange(n) % px
    bar = (k < 5) | (k >= px - 4)
    out[bar, :] = (0.5, 0.52, 0.51)
    out[:, bar] = (0.5, 0.52, 0.51)
    return out

# ── meshes ───────────────────────────────────────────────────────────────────────────────────────────────────────────
def world(x, y, z):
    return Vector((x, -z, y))

STATIC = []

def add(mesh, name, matrix=None):
    """Puts a mesh in the room."""
    o = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(o)
    if matrix:
        o.matrix_world = matrix
    STATIC.append(o)
    return o

def mesh_of(name, corners, faces, materials, slots=None):
    m = bpy.data.meshes.new(name)
    m.from_pydata([world(*c) for c in corners], [], faces)
    for mat in materials:
        m.materials.append(mat)
    if slots:
        m.polygons.foreach_set('material_index', slots)
    m.uv_layers.new(name='UVMap')
    return m

def quad(name, corners, mat):
    """Four corners, counter-clockwise from the side it is seen from."""
    return add(mesh_of(name, corners, [(0, 1, 2, 3)], [mat]), name)

def box(name, centre, size, mat, rot_y=0.0, skip=''):
    """`skip` names sides nobody can see: b(ack) f(ront) l(eft) r(ight) t(op) u(nderside)."""
    (x, y, z) = (s / 2 for s in size)
    c = [(-x, -y, -z), (x, -y, -z), (x, y, -z), (-x, y, -z), (-x, -y, z), (x, -y, z), (x, y, z), (-x, y, z)]
    sides = {'b': (1, 0, 3, 2), 'f': (4, 5, 6, 7), 'l': (0, 4, 7, 3), 'r': (5, 1, 2, 6), 't': (7, 6, 2, 3), 'u': (0, 1, 5, 4)}
    m = mesh_of(name, c, [f for s, f in sides.items() if s not in skip], [mat])
    return add(m, name, Matrix.Translation(world(*centre)) @ Matrix.Rotation(rot_y, 4, 'Z'))

def lathe(name, profile, mat, centre, steps=24):
    """A turned shape: `profile` is (radius, height) from the bottom up."""
    corners = [(r * math.cos(2 * math.pi * i / steps), h, -r * math.sin(2 * math.pi * i / steps)) for r, h in profile for i in range(steps)]
    faces = [(j * steps + i, j * steps + (i + 1) % steps, (j + 1) * steps + (i + 1) % steps, (j + 1) * steps + i)
             for j in range(len(profile) - 1) for i in range(steps)]
    m = mesh_of(name, corners, faces, [mat])
    m.shade_smooth()
    return add(m, name, Matrix.Translation(world(*centre)))

# ── the museum machines ──────────────────────────────────────────────────────────────────────────────────────────────
def load(name):
    """One machine as a single mesh, standing on the floor at the origin and facing the viewer."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(PROPS / f'{name}.glb'))
    new = [o for o in bpy.data.objects if o not in before]
    parts = [o for o in new if o.type == 'MESH']
    bpy.context.view_layer.update()
    for o in parts:
        o.data = o.data.copy()
        o.data.transform(o.matrix_world)
        o.parent = None
        o.matrix_world = Matrix()
    with bpy.context.temp_override(active_object=parts[0], selected_editable_objects=parts):
        if len(parts) > 1:
            bpy.ops.object.join()
    mesh = parts[0].data
    for o in [o for o in bpy.data.objects if o not in before]:
        bpy.data.objects.remove(o)
    return mesh

def faces_of(mesh):
    """Middle and direction of every face, in the app's axes, and the name of its part."""
    n = len(mesh.polygons)
    centre, normal = np.empty(n * 3), np.empty(n * 3)
    mesh.polygons.foreach_get('center', centre)
    mesh.polygons.foreach_get('normal', normal)
    slot = np.empty(n, int)
    mesh.polygons.foreach_get('material_index', slot)
    names = np.array([m.name.split('.0')[0] if m else '' for m in mesh.materials] or [''])
    swap = lambda a: a.reshape(-1, 3)[:, [0, 2, 1]] * [1, 1, -1]
    return swap(centre), swap(normal), names[slot]

def rebuilt(mesh, keep, slots, materials, name):
    """The faces in `keep`, painted with materials[slots]."""
    mesh.materials.clear()
    for m in materials:
        mesh.materials.append(m)
    mesh.polygons.foreach_set('material_index', np.asarray(slots, dtype=np.int32))
    b = bmesh.new()
    b.from_mesh(mesh)
    b.faces.ensure_lookup_table()
    bmesh.ops.delete(b, geom=[b.faces[i] for i in np.flatnonzero(~keep)], context='FACES')
    b.to_mesh(mesh)
    b.free()
    mesh.name = name
    if 'UVMap' not in mesh.uv_layers:
        mesh.uv_layers[0].name = 'UVMap'
    return mesh

def thinned(mesh, share):
    """Fewer triangles, for parts far finer than anyone can see."""
    o = bpy.data.objects.new('thin', mesh)
    bpy.context.scene.collection.objects.link(o)
    d = o.modifiers.new('d', 'DECIMATE')
    d.ratio = share
    out = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(o)
    return out

def stand(mesh, name, x, z, rot_y=0.0, y=0.0, tilt=0.0):
    return add(mesh, name, Matrix.Translation(world(x, y, z)) @ Matrix.Rotation(rot_y, 4, 'Z') @ Matrix.Rotation(tilt, 4, 'X'))

def build():
    paint = {
        'frame': material('frame', (0.5, 0.5, 0.46), 0.42),
        'teal': material('teal door', srgb('#0f7f79'), 0.38),
        'deep': material('deep door', srgb('#0b4f5e'), 0.4),
        'charcoal': material('charcoal', (0.02, 0.023, 0.026), 0.35),
        'grey': material('grey', (0.16, 0.17, 0.17), 0.45),
        'glass': material('dark glass', (0.008, 0.01, 0.012), 0.06),
        'white': material('white', (0.72, 0.72, 0.68), 0.5),
        'wall': material('wall', srgb('#1f4a52'), 0.7),
        'skirting': material('skirting', (0.03, 0.035, 0.04), 0.5),
        'amber': material('amber', BRAND['amber'], 0.5),
        'stripe amber': material('stripe amber', BRAND['amber'], 0.6),
        'stripe aqua': material('stripe aqua', BRAND['aqua'], 0.6),
        'stripe teal': material('stripe teal', BRAND['teal'], 0.6),
        'stripe deep': material('stripe deep', BRAND['deep'], 0.6),
        'floor': tiled('floor', floor_picture(), 4 * TILE, 0.22),
        'ceiling': tiled('ceiling', ceiling_picture(), 2 * TILE, 0.9),
        'tube': material('tube', (0.8, 0.8, 0.8), 0.5, emit=(0.86, 0.96, 1.0), strength=15.0),
        'tube low': material('tube low', (0.8, 0.8, 0.8), 0.5, emit=(0.86, 0.96, 1.0), strength=2.2),
        'mark 1': material('mark petrol', BRAND['deep'], 0.5, emit=BRAND['deep'], strength=0.8),
        'mark 2': material('mark teal', BRAND['teal'], 0.5, emit=BRAND['teal'], strength=0.8),
        'mark 3': material('mark aqua', BRAND['aqua'], 0.5, emit=BRAND['aqua'], strength=0.6)
    }
    shell(paint)
    graphics(paint)
    machines(paint)
    shelves(paint)
    workplace(paint)
    # The mark where the stripes turn; the whole logo on the wall behind the viewer.
    logo(paint, (*SIGN, BACK + 0.04), 0.52, words=False)
    logo(paint, (0, 1.5, FRONT - 0.02), 3.4, math.pi)
    lamps(paint)
    reels(paint)

def shell(p):
    w, h, b, f = HALF_WIDTH, HEIGHT, BACK, FRONT
    # The floor in two parts: what the opening view shows, and the rest.
    quad('floor far', [(-w, 0, -1), (w, 0, -1), (w, 0, b), (-w, 0, b)], p['floor'])
    quad('floor near', [(-w, 0, f), (w, 0, f), (w, 0, -1), (-w, 0, -1)], p['floor'])
    quad('ceiling', [(-w, h, b), (w, h, b), (w, h, f), (-w, h, f)], p['ceiling'])
    quad('back wall', [(-w, 1.2, b), (w, 1.2, b), (w, h, b), (-w, h, b)], p['wall'])
    quad('back wall low', [(-w, 0, b), (w, 0, b), (w, 1.2, b), (-w, 1.2, b)], p['wall'])
    quad('left wall', [(-w, 0, f), (-w, 0, b), (-w, h, b), (-w, h, f)], p['wall'])
    quad('right wall', [(w, 0, b), (w, 0, f), (w, h, f), (w, h, b)], p['wall'])
    quad('front wall', [(w, 0, f), (-w, 0, f), (-w, h, f), (w, h, f)], p['wall'])
    for x, z, sx, sz in ((-w + 0.01, (b + f) / 2, 0.02, f - b), (w - 0.01, (b + f) / 2, 0.02, f - b), (0, f - 0.01, 2 * w, 0.02)):
        box('skirting', (x, 0.05, z), (sx, 0.1, sz), p['skirting'], skip='u')
    # Fluorescent lights, two panels long, on the ceiling's own grid. The ones over the machines are bright.
    for x in (-3.3, -1.5, 1.5, 3.3):
        for z in (-4.2, -1.8, 0.6, 2.4):
            lit = (z < -3) or (z == -1.8 and abs(x) < 2) or z > 2
            quad('light', [(x - 0.29, h - 0.004, z - 0.59), (x + 0.29, h - 0.004, z - 0.59), (x + 0.29, h - 0.004, z + 0.59), (x - 0.29, h - 0.004, z + 0.59)],
                 p['tube'] if lit else p['tube low'])

# The stripes run along the back wall from the right, turn round the Companion mark and go down behind the machines.
SIGN = (-2.12, 2.12)
STRIPES = [('stripe amber', 0.66), ('stripe aqua', 0.555), ('stripe teal', 0.45), ('stripe deep', 0.345)]
STRIPE = 0.085

def graphics(p):
    cx, cy = SIGN
    z = BACK + 0.004
    for name, r in STRIPES:
        a, b = r, r + STRIPE
        corners, faces = [], []
        steps = 24
        corners += [(HALF_WIDTH, cy + a, z), (HALF_WIDTH, cy + b, z)]
        for i in range(steps + 1):
            t = math.pi / 2 + math.pi / 2 * i / steps
            corners += [(cx + a * math.cos(t), cy + a * math.sin(t), z), (cx + b * math.cos(t), cy + b * math.sin(t), z)]
        corners += [(cx - a, 0.9, z), (cx - b, 0.9, z)]
        for i in range(len(corners) // 2 - 1):
            faces.append((2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2))
        add(mesh_of(name, corners, faces, [p[name]]), name)
        # The same four stripes go round the other walls.
        for q in ([(-HALF_WIDTH + 0.004, cy + a, FRONT), (-HALF_WIDTH + 0.004, cy + a, BACK), (-HALF_WIDTH + 0.004, cy + b, BACK), (-HALF_WIDTH + 0.004, cy + b, FRONT)],
                  [(HALF_WIDTH - 0.004, cy + a, BACK), (HALF_WIDTH - 0.004, cy + a, FRONT), (HALF_WIDTH - 0.004, cy + b, FRONT), (HALF_WIDTH - 0.004, cy + b, BACK)],
                  [(HALF_WIDTH, cy + a, FRONT - 0.004), (-HALF_WIDTH, cy + a, FRONT - 0.004), (-HALF_WIDTH, cy + b, FRONT - 0.004), (HALF_WIDTH, cy + b, FRONT - 0.004)]):
            quad(name + ' side', q, p[name])

def machines(p):
    # Tape drives along the back: pale frame, dark well behind the reels, a door in teal.
    drive = load('ibm-2401-tape')
    c, n, part = faces_of(drive)
    well = (c[:, 2] < 0.335) & (np.abs(c[:, 0]) < 0.34) & (c[:, 1] > 0.12) & (c[:, 1] < 1.48) & (c[:, 2] > 0.2)
    door = (np.abs(c[:, 2] - 0.384) < 0.004) & (c[:, 1] > 0.77) & (c[:, 1] < 1.045) & (n[:, 2] > 0.9)
    columns = (np.abs(c[:, 2] - 0.297) < 0.003) & (np.abs(c[:, 0]) > 0.2) & (c[:, 1] < 0.97)
    slots = np.zeros(len(c), int)
    slots[well] = 1
    slots[columns] = 3
    slots[door] = 2
    slots[part == 'tape'] = 4
    keep = (part != 'ibm_729_glass') & (part != 'ibm_2401_tape') & (n[:, 2] > -0.9) & (n[:, 1] > -0.9)
    REELS['part'] = c[part == 'ibm_2401_tape']
    drive = rebuilt(drive, keep, slots, [p['frame'], p['charcoal'], p['teal'], p['grey'], p['charcoal']], 'tape drive')
    for i in range(6):
        x = (i - 2.5) * 0.785
        stand(drive.copy(), 'tape drive', x, -4.72)
        REELS['at'].append((x, -4.72))
        keys = [(-0.065 + 0.033 * k, y, 0.327) for y in (1.6495, 1.6055) for k in range(5)]
        lamps_on((x, -4.72), 0, keys, 0.034, lambda k: 'mint' if k in (0, 7) else 'amber')

    # The processor: two rows of doors, charcoal over teal, and the operator's panel.
    cpu = load('ibm-1401-cpu')
    c, n, part = faces_of(cpu)
    doors = (np.abs(c[:, 2] - 0.355) < 0.004) & (n[:, 2] > 0.9) & (np.abs(c[:, 0]) < 0.587)
    raised = doors & (((np.abs(c[:, 1] - 0.882) < 0.215)) | (np.abs(c[:, 1] - 0.363) < 0.215))
    panel = (c[:, 0] < -0.3) & (c[:, 1] > 0.67) & (c[:, 2] > 0.33)
    slots = np.zeros(len(c), int)
    slots[raised & (c[:, 1] > 0.62)] = 1
    slots[raised & (c[:, 1] < 0.62)] = 2
    slots[c[:, 1] < 0.046] = 1
    slots[panel] = 3
    cpu = rebuilt(cpu, (n[:, 2] > -0.9) & (n[:, 1] > -0.9), slots, [p['frame'], p['charcoal'], p['teal'], p['white']], 'processor')
    for x, z, r in ((-3.1, -4.35, 0.32), (3.1, -4.35, -0.32), (-3.75, -2.95, math.pi / 2 - 0.2), (-4.1, -1.2, math.pi / 2), (-4.1, 0.1, math.pi / 2)):
        stand(cpu.copy(), 'processor', x, z, r)
        lights = [(-0.55 + 0.03 * k, 1.15 - 0.03 * j, 0.352) for j in range(5) for k in range(8)]
        lamps_on((x, z), r, lights, 0.02, lambda k: 'mint' if k % 8 == 0 else 'amber')

    # Disk drives down the right side.
    disk = load('ibm-3350-disk')
    c, n, part = faces_of(disk)
    slots = np.zeros(len(c), int)
    # The doors. The panels at either end of the cabinet stay white.
    slots[(c[:, 2] > 0.515) & (n[:, 2] > 0.9) & (c[:, 1] < 0.98) & (np.abs(c[:, 0]) < 0.642)] = 1
    slots[part == 'ibm_3350_glass'] = 2
    disk = rebuilt(disk, (n[:, 2] > -0.9) & (n[:, 1] > -0.9) | (c[:, 1] > 0.9), slots, [p['frame'], p['deep'], p['glass']], 'disk drive')
    for x, z, r in ((3.7, -2.75, -math.pi / 2 + 0.25), (3.95, -1.05, -math.pi / 2), (3.95, 0.55, -math.pi / 2)):
        stand(disk.copy(), 'disk drive', x, z, r)

    # The first hard disk. A loose reel floats beside it in the file: everything right of its side panel goes, and so does
    # the glass, which is clear.
    ramac = load('ibm-ramac-305')
    c, n, part = faces_of(ramac)
    colours = [m for m in ramac.materials]
    slot = np.empty(len(c), int)
    ramac.polygons.foreach_get('material_index', slot)
    ramac = rebuilt(ramac, (part != 'Mat.8') & (c[:, 0] < 0.36) & ~((n[:, 2] < -0.9) & (c[:, 2] < -0.2)) & (n[:, 1] > -0.95), slot, colours, 'ramac')
    ramac = thinned(ramac, 0.3)
    stand(ramac, 'ramac', -2.62, -2.75, 0.62)

def picture_glow(image, pick):
    """A copy of a picture with everything black but the screen."""
    w, h = image.size
    px = np.empty(w * h * 4, np.float32)
    image.pixels.foreach_get(px)
    px = px.reshape(h, w, 4)
    px[..., :3] *= pick(px[..., :3])[..., None]
    out = bpy.data.images.new(image.name + ' glow', w, h)
    out.pixels.foreach_set(px.ravel())
    return out

def own_picture(mesh, rough, pick=None, strength=0.0):
    """Keeps a machine's own picture; `pick` finds the part of it that is a lit screen."""
    image = next(n.image for m in mesh.materials if m for n in m.node_tree.nodes if n.type == 'TEX_IMAGE')
    m = material(mesh.name + ' own', rough=rough, image=image, glow=picture_glow(image, pick) if pick else None, strength=strength)
    mesh.materials.clear()
    mesh.materials.append(m)
    return mesh

def workplace(p):
    # The desk behind the companion.
    top, z = 0.74, -1.75
    box('desk top', (0.12, top - 0.02, z), (2.3, 0.04, 0.8), p['white'])
    for x in (-0.76, 1.0):
        box('drawers', (x, 0.36, z), (0.42, 0.68, 0.7), p['deep'], skip='u')
    box('desk back', (0.12, 0.46, z - 0.34), (1.34, 0.44, 0.02), p['deep'], skip='lru')
    alto = own_picture(load('xerox-alto'), 0.45)
    stand(alto, 'alto', -1.5, -1.95, 0.42)
    terminal = own_picture(load('prologica-cp500'), 0.45, lambda c: np.clip((c[..., 1] - np.maximum(c[..., 0], c[..., 2])) * 3, 0, 1), 5.0)
    stand(terminal, 'terminal', 0.86, z + 0.02, -0.42, y=top)
    board = load('plugboard')
    slot = np.empty(len(board.polygons), int)
    board.polygons.foreach_get('material_index', slot)
    board.transform(Matrix.Scale(0.55, 4))
    stand(board, 'plugboard', -0.66, z - 0.12, 0.3, y=top + 0.235, tilt=math.radians(64))
    lathe('mug', [(0, 0.004), (0.036, 0.004), (0.04, 0.01), (0.04, 0.095), (0.036, 0.095), (0.036, 0.02), (0, 0.02)], p['stripe teal'], (0.42, top, z + 0.22))
    box('listing', (0.1, top + 0.03, z + 0.05), (0.38, 0.06, 0.29), p['white'], 0.15, 'u')

REEL_COLOURS = [('white', 6), ('stripe teal', 5), ('stripe aqua', 3), ('stripe amber', 4), ('stripe deep', 4), ('charcoal', 3), ('grey', 3)]

def shelves(p):
    names = [n for n, k in REEL_COLOURS for _ in range(k)]
    mats = sorted(set(names))
    for x0, x1, z, face in ((-4.55, -3.05, BACK + 0.17, 0), (2.75, 4.55, BACK + 0.17, 0)):
        width, rows, pitch = x1 - x0, 7, 0.325
        for x in np.linspace(x0, x1, 3):
            box('upright', (x, 1.2, z), (0.03, 2.4, 0.3), p['grey'], skip='bu')
        for r in range(rows + 1):
            box('shelf', ((x0 + x1) / 2, 0.08 + r * pitch, z), (width, 0.018, 0.3), p['grey'], skip='blr')
        quad('shelf back', [(x0, 0.05, z - 0.02), (x1, 0.05, z - 0.02), (x1, 2.38, z - 0.02), (x0, 2.38, z - 0.02)], p['charcoal'])
        corners, faces, slots = [], [], []
        for r in range(rows):
            y0 = 0.09 + r * pitch
            x = x0 + 0.03
            run, left = rng.choice(names), 0
            while x < x1 - 0.05:
                if abs(x - (x0 + x1) / 2) < 0.035:
                    x += 0.045
                    continue
                if left == 0:
                    run, left = rng.choice(names), rng.randint(2, 9)
                left -= 1
                w = 0.026
                if rng.random() < 0.09:
                    x += w * rng.randint(1, 4)
                    continue
                d = rng.uniform(0.0, 0.03) + 0.105
                k = len(corners)
                top = y0 + 0.268
                corners += [(x, y0, z + d), (x + w, y0, z + d), (x + w, top, z + d), (x, top, z + d), (x, y0, z + 0.06), (x + w, y0, z + 0.06), (x + w, top, z + 0.06), (x, top, z + 0.06)]
                faces += [(k, k + 1, k + 2, k + 3), (k + 4, k, k + 3, k + 7), (k + 1, k + 5, k + 6, k + 2), (k + 3, k + 2, k + 6, k + 7)]
                slots += [mats.index(run)] * 4
                x += w + 0.006
        add(mesh_of('tapes', corners, faces, [p[m] for m in mats], slots), 'tapes')

REELS = {'at': [], 'part': None}
LAMPS = []

def lamps_on(at, turn, spots, reach, colour):
    """Little lamps on a machine's face, which blink in the app: `spots` are (x, y, z) on the machine, `reach` is how far
    their glow goes."""
    c, s = math.cos(turn), math.sin(turn)
    for k, (x, y, z) in enumerate(spots):
        LAMPS.append({'at': [at[0] + x * c + z * s, y, at[1] - x * s + z * c], 'turn': turn, 'reach': reach, 'colour': colour(k)})

def reel_mesh(p):
    """A tape reel facing the viewer: amber rim, three windows on the dark tape, pale hub."""
    steps, rings = 60, [0.0, 0.016, 0.047, 0.056, 0.112, 0.132]
    corners = [(r * math.cos(2 * math.pi * i / steps), r * math.sin(2 * math.pi * i / steps), 0.004) for r in rings[1:] for i in range(steps)] + [(0, 0, 0.004)]
    faces, slots = [(len(corners) - 1, i, (i + 1) % steps) for i in range(steps)], [2] * steps
    for j in range(len(rings) - 2):
        for i in range(steps):
            faces.append((j * steps + i, (j + 1) * steps + i, (j + 1) * steps + (i + 1) % steps, j * steps + (i + 1) % steps))
            window = i % (steps // 3) >= 4
            slots.append([0, 1, 2 if window else 1, 1][j])
    return mesh_of('reel', corners, faces, [p['white'], p['amber'], p['charcoal']], slots)

def reels(p):
    """The reels turn in the app, so they are not painted into the picture. Here they only cast their shadow."""
    part = REELS['part']
    x, y, z = float(np.abs(part[:, 0]).mean()), float((part[:, 1].min() + part[:, 1].max()) / 2), float(part[:, 2].max())
    print('reel', [round(v, 4) for v in (x, y, z)], 'radius', round(float(part[:, 1].max() - part[:, 1].min()) / 2, 4))
    mesh = REELS['mesh'] = reel_mesh(p)
    REELS['placed'] = [[dx + side * x, y, dz + z] for dx, dz in REELS['at'] for side in (-1, 1)]
    for dx, dz in REELS['at']:
        for side in (-1, 1):
            o = bpy.data.objects.new('reel', mesh)
            bpy.context.scene.collection.objects.link(o)
            o.matrix_world = Matrix.Translation(world(dx + side * x, y, dz + z))

def area(name, centre, size, colour, watts, towards):
    """A lamp that is not seen itself."""
    light = bpy.data.lights.new(name, 'AREA')
    light.shape, light.size, light.size_y, light.color, light.energy = 'RECTANGLE', *size, colour, watts
    o = bpy.data.objects.new(name, light)
    bpy.context.scene.collection.objects.link(o)
    o.location = world(*centre)
    o.rotation_euler = (world(*towards) - o.location).to_track_quat('-Z', 'Y').to_euler()
    o.visible_camera = o.visible_glossy = False

def lamps(p):
    # Light on the stripes from above, a teal glow from behind the tape drives, warm lamps in the disk window and on the desk.
    area('wash', (0, HEIGHT - 0.05, BACK + 0.55), (8.6, 0.1), (1.0, 0.93, 0.82), 60, (0, 2.0, BACK))
    area('glow', (0, 1.52, BACK + 0.12), (4.6, 0.08), BRAND['teal'], 26, (0, 2.4, BACK + 0.02))
    area('disks', (-2.45, 1.0, -2.55), (0.35, 0.2), (1.0, 0.66, 0.3), 5, (-2.72, 0.75, -2.85))
    area('desk', (0.35, 1.9, -1.55), (0.5, 0.3), (1.0, 0.72, 0.42), 16, (0.3, 0.7, -1.7))

def logo(p, centre, width, turn=0.0, words=True):
    """The Companion logo as flat, lit shapes on a wall: its round mark, with or without the words."""
    before = set(bpy.data.objects)
    bpy.ops.import_curve.svg(filepath=str(LOGO))
    curves = [o for o in bpy.data.objects if o not in before]
    kinds = re.findall(r'<path class="cls-(\d)"', LOGO.read_text())
    if len(curves) != len(kinds):
        raise ValueError(f'{len(curves)} shapes for {len(kinds)} colours in {LOGO.name}')
    for o in curves:
        o.data.resolution_u = 4
    bpy.context.view_layer.update()
    shapes = [(k, bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))) for o, k in zip(curves, kinds)]
    for o in curves:
        bpy.data.objects.remove(o)
    left = lambda mesh: min(v.co.x for v in mesh.vertices)
    mark = max(v.co.x for _, m in shapes[:10] for v in m.vertices)
    if not words:
        shapes = [(k, m) for k, m in shapes if left(m) < mark]
    spots = np.array([v.co[:2] for _, m in shapes for v in m.vertices])
    low, high = spots.min(0), spots.max(0)
    place = (Matrix.Translation(world(*centre)) @ Matrix.Rotation(turn, 4, 'Z') @ Matrix.Rotation(math.pi / 2, 4, 'X')
             @ Matrix.Scale(width / (high - low)[0], 4) @ Matrix.Translation((*(-(low + high) / 2), 0)))
    for kind, m in shapes:
        m.materials.clear()
        m.materials.append(p['mark ' + kind])
        if m.polygons[0].normal.z < 0:
            m.flip_normals()
        m.uv_layers.new(name='UVMap')
        add(m, 'logo', place)

def camera(name, distance, drop, eye=1.6):
    cam = bpy.data.cameras.new(name)
    cam.sensor_fit = 'VERTICAL'
    cam.angle = math.radians(50)
    o = bpy.data.objects.new(name, cam)
    bpy.context.scene.collection.objects.link(o)
    o.location = world(0, eye, distance)
    o.rotation_euler = (world(0, eye - drop, 0) - o.location).to_track_quat('-Z', 'Y').to_euler()
    return o

def engine(samples):
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    try:
        prefs.compute_device_type = 'HIP'
        prefs.get_devices()
        for d in prefs.devices:
            d.use = d.type == 'HIP'
        s.cycles.device = 'GPU'
    except TypeError:
        s.render.threads_mode, s.render.threads = 'FIXED', 32
    s.cycles.samples = samples
    s.cycles.use_denoising = True
    s.cycles.max_bounces = 6
    s.cycles.sample_clamp_indirect = 6
    s.view_settings.view_transform = 'AgX'
    s.view_settings.look = 'AgX - Medium High Contrast'
    world_ = bpy.data.worlds.new('w')
    world_.use_nodes = True
    world_.node_tree.nodes['Background'].inputs['Strength'].default_value = 0
    s.world = world_

# ── painting the light ───────────────────────────────────────────────────────────────────────────────────────────────
# Where the viewer can be, and how much each place counts: the opening views, a camera pulled round the companion, a headset.
VIEWS = [((0, 1.6, 1.25), 1.0), ((0, 1.6, 1.5), 1.0)]
VIEWS += [((d * math.sin(a), 1.6 + h, d * math.cos(a)), 0.6) for a in (-1.0, -0.5, 0.5, 1.0) for d, h in ((1.4, 0.0), (2.6, 0.4))]
VIEWS += [((0, 1.6, 2.6), 0.6), ((0, 1.6, -0.9), 0.2), ((-2.4, 1.6, 0.6), 0.2), ((2.4, 1.6, 0.6), 0.2)]
# From behind the desk, where the companion walks to its machines and a headset visitor can go as well.
VIEWS += [((x, 1.6, -3.4), 0.3) for x in (-1.6, 0.0, 1.6)] + [((-3.6, 1.6, -0.6), 0.3), ((2.9, 1.6, -1.2), 0.3)]
# The floor that is free to walk on, as the app has it (`bounds` in packages/core/.../scenes/machineRoom.ts): x and z.
FLOOR = [(-4.45, 3), (-4.45, 0.85), (-3.65, 0.85), (-3.65, -1.95), (-2, -1.95), (-2.15, -2.75), (-2.15, -4.2), (2.35, -4.2),
         (2.95, -3.8), (3.05, -1.95), (3.2, -1.95), (3.2, 1.35), (4.45, 1.35), (4.45, 3)]
# Plain paint needs few dots; a picture needs more.
FINE = {'wall': 0.35, 'ceiling': 0.35, 'floor': 0.42, 'skirting': 0.5, 'tube': 0.3, 'tube low': 0.3, 'charcoal': 0.7}

def joined():
    for o in STATIC:
        o.data = o.data.copy()
        o.data.transform(o.matrix_world)
        o.matrix_world = Matrix()
    with bpy.context.temp_override(active_object=STATIC[0], selected_editable_objects=STATIC):
        bpy.ops.object.join()
    return STATIC[0]

def over_floor(x, z):
    """Whether a spot is over the floor that is free to walk on, or over the desk that stands in it."""
    odd = False
    for (ax, az), (bx, bz) in zip(FLOOR, FLOOR[1:] + FLOOR[:1]):
        if (az > z) != (bz > z) and x < ax + (z - az) / (bz - az) * (bx - ax):
            odd = not odd
    return odd

def eyes(count):
    """Places all over the room where eyes or a camera can be. Over the desk they are higher than what stands on it."""
    found = []
    while len(found) < count:
        x, y, z = rng.uniform(-4.4, 4.4), rng.uniform(0.7, 2.6), rng.uniform(-4.1, 3)
        over_desk = -2.1 < x < 1.4 and -2.6 < z < -1.3
        if over_floor(x, z) and (y > 1.6 or not over_desk):
            found.append(world(x, y, z))
    return found

def drop_hidden(o):
    """Takes away every face that nobody can see from anywhere they can stand. The rest of the room still sees their shadow."""
    places = [world(*v) for v, _ in VIEWS] + eyes(160)
    b = bmesh.new()
    b.from_mesh(o.data)
    b.faces.ensure_lookup_table()
    tree = BVHTree.FromBMesh(b)
    hidden = []
    for f in b.faces:
        middle, normal = f.calc_center_median(), f.normal
        spots = [middle] + [middle.lerp(v.co, 0.8) for v in list(f.verts)[:4]]
        def seen():
            for eye in places:
                if normal.dot(eye - middle) <= 0:
                    continue
                for spot in spots:
                    way = spot - eye
                    if tree.ray_cast(eye, way.normalized(), way.length + 0.01)[2] == f.index:
                        return True
            return False
        if not seen():
            hidden.append(f)
    print('faces', len(b.faces), 'hidden', len(hidden))
    unseen = {f.index for f in hidden}
    for mesh, gone in ((o.data.copy(), [f for f in b.faces if f.index not in unseen]), (o.data, hidden)):
        part = b.copy()
        part.faces.ensure_lookup_table()
        bmesh.ops.delete(part, geom=[part.faces[f.index] for f in gone], context='FACES')
        part.to_mesh(mesh)
        part.free()
        if mesh is not o.data:
            bpy.context.scene.collection.objects.link(bpy.data.objects.new('unseen', mesh))
    b.free()

def sharpness(o):
    """How many dots per metre each face deserves: by how near the viewer can see it, less where nobody looks."""
    scene, deps = bpy.context.scene, bpy.context.evaluated_depsgraph_get()
    mesh = o.data
    out = np.empty(len(mesh.polygons))
    for i, f in enumerate(mesh.polygons):
        best = 0.1 / max((f.center - world(0, 1.6, 0.5)).length, 2)
        for place, weight in VIEWS:
            eye = world(*place)
            way = f.center - eye
            far = way.length
            if f.normal.dot(way) >= 0 or weight / max(far, 2) <= best:
                continue
            hit, _, _, index, _, _ = scene.ray_cast(deps, eye, way.normalized(), distance=far + 0.01)
            if hit and index == i:
                best = weight / max(far, 2)
        kind = mesh.materials[f.material_index].name
        out[i] = best * FINE.get(kind, 1.5 if 'own' in kind or 'mark' in kind else 1)
    return out

def unwrap(o, size):
    mesh = o.data
    sharp = sharpness(o)
    mesh.uv_layers.new(name='Paint')
    mesh.uv_layers['Paint'].active = True
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    bpy.context.scene.tool_settings.use_uv_select_sync = True
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0, correct_aspect=False, scale_to_bounds=False)
    bpy.ops.uv.average_islands_scale()
    bpy.ops.object.mode_set(mode='OBJECT')
    uv = np.empty(len(mesh.loops) * 2)
    mesh.uv_layers['Paint'].uv.foreach_get('vector', uv)
    uv = uv.reshape(-1, 2)
    vertex = np.empty(len(mesh.loops), int)
    mesh.loops.foreach_get('vertex_index', vertex)
    # Faces that share a corner in the picture belong to one island; each island gets the sharpness its faces need.
    parent = list(range(len(mesh.polygons)))
    def root(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i
    seen = {}
    for f in mesh.polygons:
        for k in f.loop_indices:
            key = (vertex[k], round(uv[k, 0], 6), round(uv[k, 1], 6))
            parent[root(f.index)] = root(seen.setdefault(key, f.index))
    islands = {}
    for f in mesh.polygons:
        islands.setdefault(root(f.index), []).append(f.index)
    for faces in islands.values():
        loops = np.concatenate([np.arange(mesh.polygons[i].loop_start, mesh.polygons[i].loop_start + mesh.polygons[i].loop_total) for i in faces])
        area = np.array([mesh.polygons[i].area for i in faces]) + 1e-9
        order = np.argsort(sharp[faces])
        upper = np.searchsorted(np.cumsum(area[order]), 0.8 * area.sum())
        k = sharp[faces][order][min(upper, len(faces) - 1)]
        middle = (uv[loops].min(0) + uv[loops].max(0)) / 2
        uv[loops] = middle + (uv[loops] - middle) * k
    mesh.uv_layers['Paint'].uv.foreach_set('vector', uv.ravel())
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(rotate=True, rotate_method='CARDINAL', scale=True, margin_method='FRACTION', margin=2.5 / size, shape_method='CONCAVE')
    bpy.ops.object.mode_set(mode='OBJECT')
    mesh.uv_layers['Paint'].uv.foreach_get('vector', uv_flat := np.empty(len(mesh.loops) * 2))
    uv = uv_flat.reshape(-1, 2)
    used = {}
    for f in mesh.polygons:
        a = uv[f.loop_start:f.loop_start + f.loop_total]
        flat = abs(np.dot(a[:, 0], np.roll(a[:, 1], -1)) - np.dot(a[:, 1], np.roll(a[:, 0], -1))) / 2
        name = mesh.materials[f.material_index].name.split('.')[0]
        t = used.setdefault(name, [0, 0])
        t[0] += flat
        t[1] += f.area
    print('islands', len(islands), 'picture used', round(sum(t[0] for t in used.values()), 3))
    for name, (flat, area) in sorted(used.items(), key=lambda t: -t[1][0]):
        print(f'  {name:16} {100 * flat:5.1f} % of the picture, {area:6.1f} m2, {size * math.sqrt(flat / max(area, 1e-9)):4.0f} dots per metre')

def paint_light(o, size, samples):
    s = bpy.context.scene
    image = bpy.data.images.new('paint', size, size, float_buffer=True)
    image.generated_color = (0.01, 0.03, 0.035, 1)
    for m in o.data.materials:
        node = m.node_tree.nodes.new('ShaderNodeTexImage')
        node.image = image
        for n in m.node_tree.nodes:
            n.select = n == node
        m.node_tree.nodes.active = node
    s.cycles.samples = samples
    s.camera = camera('viewer', 1.25, 0.2)
    s.render.bake.view_from = 'ACTIVE_CAMERA'
    s.render.bake.margin = max(4, size // 256)
    s.render.bake.margin_type = 'EXTEND'
    for other in bpy.data.objects:
        other.select_set(other == o)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.bake(type='COMBINED', use_clear=False)
    s.render.image_settings.file_format = 'PNG'
    s.render.image_settings.color_mode = 'RGB'
    image.save_render(str(OUT / 'room.png'), scene=s)

def save(o, reel):
    """The mesh for scripts/machine-room-pack.mjs: numbers in room.bin, what they are in room.json."""
    mesh = o.data
    mesh.calc_loop_triangles()
    n = len(mesh.loops)
    vertex, uv, spots = np.empty(n, np.int32), np.empty(n * 2, np.float32), np.empty(len(mesh.vertices) * 3, np.float32)
    mesh.loops.foreach_get('vertex_index', vertex)
    mesh.uv_layers['Paint'].uv.foreach_get('vector', uv)
    mesh.vertices.foreach_get('co', spots)
    triangles = np.empty(len(mesh.loop_triangles) * 3, np.int32)
    mesh.loop_triangles.foreach_get('loops', triangles)
    turned = lambda a: (a.reshape(-1, 3)[:, [0, 2, 1]] * [1, 1, -1]).astype(np.float32)
    corners = np.hstack([turned(spots)[vertex], uv.reshape(-1, 2)]).astype(np.float32)
    unique, back = np.unique(corners.round(5), axis=0, return_inverse=True)
    triangles = back.ravel()[triangles].astype(np.uint32)
    t = triangles.reshape(-1, 3)
    triangles = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])].ravel()
    reel.calc_loop_triangles()
    r_spots = np.empty(len(reel.vertices) * 3, np.float32)
    reel.vertices.foreach_get('co', r_spots)
    r_tri = np.empty(len(reel.loop_triangles) * 3, np.int32)
    reel.loop_triangles.foreach_get('vertices', r_tri)
    r_slot = np.empty(len(reel.loop_triangles), np.int32)
    reel.loop_triangles.foreach_get('material_index', r_slot)
    blocks = {'room': unique.astype(np.float32), 'triangles': triangles.astype(np.uint32), 'reel': turned(r_spots), 'reelTriangles': r_tri.astype(np.uint32), 'reelPart': r_slot.astype(np.uint32)}
    offset, table = 0, {}
    with open(OUT / 'room.bin', 'wb') as f:
        for name, block in blocks.items():
            data = np.ascontiguousarray(block).tobytes()
            table[name] = {'offset': offset, 'count': int(block.size), 'type': block.dtype.name}
            f.write(data)
            offset += len(data)
    (OUT / 'room.json').write_text(json.dumps({'blocks': table, 'reels': REELS['placed'], 'lamps': LAMPS}))
    print('vertices', len(unique), 'triangles', len(triangles) // 3, 'reels', len(REELS['placed']), 'lamps', len(LAMPS))

bpy.ops.wm.read_factory_settings(use_empty=True)
build()
engine(96)
OUT.mkdir(parents=True, exist_ok=True)
if MODE == 'look':
    s = bpy.context.scene
    for name, d, drop, w, h in (('wide', 1.25, 0.2, 1280, 720), ('tall', 1.5, 0.1, 390, 844), ('behind', -1.4, 0.2, 1280, 720)):
        s.camera = camera(name, d, drop)
        s.render.resolution_x, s.render.resolution_y = w, h
        s.render.filepath = str(OUT / f'look_{name}.png')
        bpy.ops.render.render(write_still=True)
else:
    size, samples = {'draft': (2048, 96), 'final': (4096, 3000)}[MODE]
    room = joined()
    drop_hidden(room)
    unwrap(room, size)
    save(room, REELS['mesh'])
    paint_light(room, size, samples)
