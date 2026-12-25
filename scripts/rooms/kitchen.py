"""Maya's kitchen in the last sun of the day, which comes over the garden wall, in at the window and the back door."""

import math

import bmesh
from kit import AXES, Nodes, linear
from mathutils import Vector

# The inside of the walls, and the ceiling.
LEFT, RIGHT, BACK, FRONT, HIGH = -3.1, 3.5, -2.3, 4.0, 2.55
# The worktop's height, and where its front edge runs.
TOP, EDGE = 0.9, BACK + 0.64
# The openings to the garden, as left, bottom, width and height.
WINDOW, DOOR = (0.55, 1.08, 1.3, 1.04), (2.5, 0, 0.86, 2.05)
# How far up the tiles go: level with the top of the window.
TILED = 2.12
FRIDGE, STOVE, SINK, END = -2.7, -0.94, (0.86, 1.46), 1.96
TABLE = (2.0, 0.745, -0.6)
BULB = (TABLE[0], 1.598, TABLE[2])
DRESSER, BENCH = 0.1, 1.72
QUARTER = math.pi / 2

# --- shapes the kit does not have -----------------------------------------------------------------


def oblong(w, d, r, steps=4):
    """A rectangle with round corners. The extra points beside each corner keep its flat sides flat when it is shaded
    smooth."""
    points = []
    for q, (sx, sz) in enumerate(((1, 1), (1, -1), (-1, -1), (-1, 1))):
        x, z = sx * (w / 2 - r), sz * (d / 2 - r)
        arc = [QUARTER * (q + k / steps) for k in range(steps + 1)]
        a, b = arc[0], arc[-1]
        points += [
            (x + r * math.sin(a) - 0.004 * math.cos(a), z + r * math.cos(a) + 0.004 * math.sin(a)),
            *((x + r * math.sin(t), z + r * math.cos(t)) for t in arc),
            (x + r * math.sin(b) + 0.004 * math.cos(b), z + r * math.cos(b) - 0.004 * math.sin(b)),
        ]
    return points


def loft(room, rings, at, mat, smooth=40, **how):
    """A closed skin over outlines that all have the same number of points."""
    n = len(rings[0])
    points = [point for ring in rings for point in ring]
    faces = [tuple(range(n)), tuple(range(len(points) - n, len(points)))]
    faces += [
        (k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i)
        for k in range(len(rings) - 1)
        for i in range(n)
    ]
    return room.add(room.outward(room.mesh(points, faces)), at, mat, smooth=smooth, **how)


def soft_box(room, w, h, d, r, at, mat, steps=4, **how):
    """A box that is round at every edge: an old fridge, a loaf, a cushion."""
    turns = [QUARTER * k / steps for k in range(steps + 1)]
    edge = [(r * (1 - math.sin(a)), r * (1 - math.cos(a))) for a in turns]
    # A narrow strip where a tall side begins, or the shading of the round edge would run all the way up it.
    if h > 2 * (r + 0.004):
        edge.append((0, r + 0.004))
    rise = edge + [(inset, h - y) for inset, y in reversed(edge)]
    rings = [
        [(x, y, z) for x, z in oblong(w - 2 * inset, d - 2 * inset, max(r - inset, r * 0.15), steps)]
        for inset, y in rise
    ]
    return loft(room, rings, at, mat, **how)


def rod(room, a, b, r, mat, end=None, sides=8, parts=None, **how):
    """A round bar from one point to another, `end` thick at the far one: a leg, a handle, a spoon.

    It is made of short lengths because the build leaves out a face when something stands before its middle. Where
    another bar meets this one, choose their number so that it meets a joint."""
    a, b = Vector(a), Vector(b)
    side = (b - a).orthogonal().normalized()
    other = (b - a).normalized().cross(side)
    around = [math.cos(t) * side + math.sin(t) * other for t in (2 * math.pi * i / sides for i in range(sides))]
    n, end = parts or max(1, round((b - a).length / 0.12)), r if end is None else end
    rings = [[a.lerp(b, k / n) + (r + (end - r) * k / n) * way for way in around] for k in range(n + 1)]
    return loft(room, rings, (0, 0, 0), mat, **how)


# Half the outline of a leaf: how far along it, and how far out.
IVY, BASIL, BLADE = ((0.14, 0.36), (0.4, 0.42), (0.62, 0.26)), ((0.2, 0.32), (0.55, 0.36), (0.85, 0.16)), ((0.4, 0.5),)
FROND = ((0.08, 0.1), (0.2, 0.26), (0.36, 0.35), (0.55, 0.36), (0.75, 0.25), (0.9, 0.11))


def leaves(room, places, mat, shape=BASIL, broad=1.0, at=(0, 0, 0), ribbed=False, **how):
    """Leaves, all one part. Each of `places` is where one starts, which way it points and how long it is.

    Big ones are `ribbed`: they bend along the rib, and are in enough pieces for the build to keep all of each."""
    points, faces = [], []
    for root, way, long in places:
        root, way = Vector(root), Vector(way).normalized()
        lean = Vector((room.random.uniform(-0.7, 0.7), 1, room.random.uniform(-0.7, 0.7)))
        side = way.cross(lean).normalized() * long * broad
        up = side.cross(way).normalized() * long
        left, right = (
            [root + way * long * a + side * s * b + up * (0.22 * b - 0.12 * a * a) for a, b in shape] for s in (-1, 1)
        )
        rim, n = [root, *left, root + way * long - up * 0.12, *reversed(right)], len(shape)
        # Two halves folded along the rib. Both sides, a hair apart: the app draws only the front of a face.
        for off in (0.0004, -0.0004):
            first = len(points)
            points += [p + up / long * off for p in rim]
            halves = [tuple(range(n + 2)), (*range(n + 1, 2 * n + 2), 0)]
            if ribbed:
                rib = len(points) - first
                points += [root + way * long * a + up * (off / long - 0.12 * a * a) for a, _ in shape]
                left, right = (0, *range(1, n + 1), n + 1), (0, *range(2 * n + 1, n + 1, -1), n + 1)
                middle = (0, *range(rib, rib + n), n + 1)
                halves = [(middle[i], left[i], left[i + 1], middle[i + 1]) for i in range(n + 1)]
                halves += [(middle[i + 1], right[i + 1], right[i], middle[i]) for i in range(n + 1)]
                halves = [tuple(dict.fromkeys(piece)) for piece in halves]
            for half in halves:
                order = tuple(first + i for i in half)
                faces.append(order[::-1] if off > 0 else order)
    return room.add(room.mesh(points, faces), at, mat, **how)


def drape(room, w, path, mat, folds=5, deep=0.012, thick=0.003, across=17, at=(0, 0, 0), **how):
    """Cloth `w` wide along a path of (y, z), its folds deeper the further it has hung."""
    xs = [w * (i / (across - 1) - 0.5) for i in range(across)]
    rings = []
    for k, (y, z) in enumerate(path):
        (y0, z0), (y1, z1) = path[max(k - 1, 0)], path[min(k + 1, len(path) - 1)]
        long = math.hypot(y1 - y0, z1 - z0)
        up, out = (z1 - z0) / long, (y0 - y1) / long
        loose = deep * k / (len(path) - 1)
        wave = [loose * math.sin(x / w * folds * 2 * math.pi + 0.5 * math.sin(9 * x)) for x in xs]
        rings.append(
            [(x, y + up * (o + thick / 2), z + out * (o + thick / 2)) for x, o in zip(xs, wave)]
            + [(x, y + up * (o - thick / 2), z + out * (o - thick / 2)) for x, o in zip(xs[::-1], wave[::-1])]
        )
    return loft(room, rings, at, mat, smooth=60, **how)


# --- surfaces the kit does not have ---------------------------------------------------------------


def axes(n, vector):
    apart = n.add('ShaderNodeSeparateXYZ')
    n.link(vector, apart, 0)
    return apart.outputs


def far(n, a, b):
    return n.math('SQRT', n.math('ADD', n.math('MULTIPLY', a, a), n.math('MULTIPLY', b, b)))


def cloud(n, scale, detail=4, where=None):
    noise = n.add('ShaderNodeTexNoise', Scale=scale, Detail=detail, Roughness=0.6)
    n.link(where or n.where(), noise, 'Vector')
    return noise


def three(n, shades, value):
    """From one colour through a second to a third, as `value` goes from 0 to 1."""
    low, middle, high = (n.rgb(shade) for shade in shades)
    return n.mix(n.mix(low, middle, n.range(value, 0, 0.5)), high, n.range(value, 0.5, 1))


def bars(n, value, pitch, share, soft=0.001):
    """1 on stripes that take `share` of every `pitch`, and 0 between them."""
    edge = pitch / 2 * (1 - share)
    return n.range(n.math('PINGPONG', value, pitch / 2), edge - soft, edge + soft)


def pushed(n, *pushes):
    """The surface's own normal, pushed about. Each push is a colour, whose middle grey is no push at all, and how
    strong it is."""
    normal = n.add('ShaderNodeNewGeometry').outputs['Normal']
    for color, strength in pushes:
        off = n.add('ShaderNodeVectorMath', operation='SUBTRACT')
        n.link(color, off, 0)
        off.inputs[1].default_value = (0.5, 0.5, 0.5)
        push = n.add('ShaderNodeVectorMath', operation='MULTIPLY_ADD')
        n.link(off, push, 0)
        push.inputs[1].default_value = (2 * strength,) * 3
        n.link(normal, push, 2)
        normal = push.outputs[0]
    whole = n.add('ShaderNodeVectorMath', operation='NORMALIZE')
    n.link(normal, whole, 0)
    n.link(whole, n.shader, 'Normal')


def handmade(room, name, shades, grout, w, h, gap=0.005, shift=0.0, face='xy', tilt=0.05, rough=0.2):
    """Tiles or bricks of which no two are quite one colour and none is quite flat, so that each takes the light in its
    own way."""

    def build(n):
        place = axes(n, n.where())
        u, v = (place[axis.upper()] for axis in face)
        row = n.math('FLOOR', n.math('DIVIDE', v, h))
        u = n.math('ADD', u, n.math('MULTIPLY', n.math('PINGPONG', row, 1), shift * w))
        pair = n.add('ShaderNodeCombineXYZ')
        n.link(n.math('FLOOR', n.math('DIVIDE', u, w)), pair, 0)
        n.link(row, pair, 1)
        each = n.add('ShaderNodeTexWhiteNoise', noise_dimensions='2D')
        n.link(pair, each, 'Vector')
        mottle, ripple = cloud(n, 2.2 / w, 5), cloud(n, 1.1 / w, 1)
        sides = (n.math('PINGPONG', u, w / 2), n.math('PINGPONG', v, h / 2))
        joint = n.math('MINIMUM', *(n.range(side, gap / 2, gap / 2 + 0.003) for side in sides))
        body = n.scale(three(n, shades, each.outputs['Value']), n.range(mottle.outputs[0], 0.3, 0.7, 0.84, 1.12))
        n.color(n.mix(n.rgb(grout), body, joint))
        n.link(n.range(joint, 0, 1, 0.95, rough), n.shader, 'Roughness')
        pushed(n, (each.outputs['Color'], tilt), (ripple.outputs[1], tilt * 1.2))

    return room.nodes(name, build, color=shades[1], rough=rough)


def lime(room, color, other):
    """Plaster put on by hand."""

    def build(n):
        n.color(n.blend(other, color, n.range(cloud(n, 1.7).outputs[0], 0.3, 0.7)))
        pushed(n, (cloud(n, 5, 3).outputs[1], 0.06), (cloud(n, 30, 2).outputs[1], 0.03))

    return room.nodes(('lime', color), build, color=color, rough=0.92)


def leaf(room, front, through, clear=0.5):
    """Leaves, which glow when the sun is behind them."""

    def build(n):
        glow, both = n.add('ShaderNodeBsdfTranslucent'), n.add('ShaderNodeMixShader')
        glow.inputs[0].default_value = linear(through)
        both.inputs[0].default_value = clear
        n.link(n.shader.outputs[0], both, 1)
        n.link(glow, both, 2)
        n.link(both, n.tree.nodes['Material Output'], 'Surface')

    return room.nodes(('leaf', front, through), build, color=front, rough=0.45)


def grains(room, name, shades, size, long=1.0, label=False, coat=1):
    """What a glass jar is full of, painted on the glass: beans, lentils or pasta, `size` metres across. Or, without the
    `coat` of glass, the leaves of a hedge."""

    def build(n):
        shrunk = n.add('ShaderNodeVectorMath', operation='MULTIPLY')
        n.link(n.where(), shrunk, 0)
        shrunk.inputs[1].default_value = (1 / size, 1 / size / long, 1 / size)
        cells = n.add('ShaderNodeTexVoronoi', Scale=1)
        n.link(shrunk, cells, 'Vector')
        body = three(n, shades, axes(n, cells.outputs['Color'])[0])
        body = n.scale(body, n.range(cells.outputs['Distance'], 0.25, 0.75, 1.1, 0.35))
        if label:
            x, y, z = axes(n, n.where('Generated'))
            paper = n.math('MULTIPLY', n.range(n.math('ABSOLUTE', n.math('SUBTRACT', x, 0.5)), 0.27, 0.28, 1, 0), z)
            paper = n.math('MULTIPLY', n.range(paper, 0.5, 0.52), bars(n, n.math('SUBTRACT', y, 0.4), 1, 0.2, 0.005))
            body = n.mix(body, n.rgb('#efe2c2'), paper)
        n.color(body)

    return room.surface(('grains', name), shades[1], 0.4 if coat else 0.9, build=build, coat=coat)


def linen(room, name, color, other, pitch, share=0.2, checked=False):
    """Woven cloth with stripes down it, and across it too when it is checked."""

    def build(n):
        x, y, z = axes(n, n.where())
        body = n.blend(color, other, n.math('MULTIPLY', bars(n, x, pitch, share), 0.85))
        if checked:
            body = n.mix(body, n.rgb(other), n.math('MULTIPLY', bars(n, n.math('ADD', y, z), pitch, share), 0.6))
        n.color(n.scale(body, n.range(cloud(n, 260, 1).outputs[0], 0.3, 0.7, 0.88, 1.06)))

    return room.nodes(('linen', name), build, color=color, rough=0.95)


def wicker(room, color, dark, row=0.016):
    def build(n):
        x, y, z = axes(n, n.where())
        turn = n.math('MULTIPLY', n.math('ARCTAN2', x, z), 5.7)
        over = n.math(
            'ADD', n.math('SINE', n.math('MULTIPLY', turn, 6)), n.math('SINE', n.math('MULTIPLY', y, 3.14159 / row))
        )
        n.color(n.blend(dark, color, n.range(over, -1.6, 1.0)))

    return room.nodes(('wicker', color, row), build, color=color, rough=0.7)


def china(room, name, band, r, inner=0.8, outer=0.93):
    """White china with one painted band, at that share of a plate's radius."""

    def build(n):
        x, _, z = axes(n, n.where())
        ring = n.range(
            n.math('ABSOLUTE', n.math('SUBTRACT', far(n, x, z), r * (inner + outer) / 2)),
            0.5 * r * (outer - inner),
            0.52 * r * (outer - inner),
            1,
            0,
        )
        n.color(n.blend('#eee6d6', band, ring))

    return room.surface(('china', name), '#eee6d6', 0.18, build=build, coat=0.5)


def written(room, name, ink='#4b5570', line=0.0125):
    """A page of somebody's handwriting, too far off to read."""

    def build(n):
        x, _, z = axes(n, n.where())
        row = n.math('FLOOR', n.math('DIVIDE', z, line))
        along = n.add('ShaderNodeCombineXYZ')
        n.link(n.math('MULTIPLY', x, 130), along, 0)
        n.link(n.math('MULTIPLY', row, 7.3), along, 1)
        words = n.range(cloud(n, 1, 1, along).outputs[0], 0.44, 0.52)
        words = n.math('MULTIPLY', words, bars(n, n.math('ADD', z, line / 2), line, 0.42, 0.001))
        n.color(n.blend('#f1e6cb', ink, n.math('MULTIPLY', words, 0.75)))

    return room.nodes(('written', name), build, color='#f1e6cb', rough=0.8)


def dial(n, r, paper, ink, marks, inner=0.72):
    """A round face on a cylinder's end, `marks` strokes round its edge. Used by the clock and the radio."""
    x, _, z = axes(n, n.where())
    out = far(n, x, z)
    turn = n.math('ARCTAN2', x, n.math('MULTIPLY', z, -1))
    stroke = n.range(n.math('PINGPONG', turn, math.pi / marks), 0.018, 0.028, 1, 0)
    edge = n.math('MULTIPLY', n.range(out, r * inner, r * inner + 0.001), n.range(out, r * 0.9, r * 0.9 + 0.001, 1, 0))
    return n.blend(paper, ink, n.math('MULTIPLY', stroke, edge))


# --- what is there only while something is on -----------------------------------------------------


def seen_only(n, shader):
    """Leaves the surface to the eye alone: the rest of the bake gets no light from it and does not stand in its
    shade."""
    clear, which = n.add('ShaderNodeBsdfTransparent'), n.add('ShaderNodeMixShader')
    n.link(n.add('ShaderNodeLightPath').outputs['Is Camera Ray'], which, 0)
    n.link(clear, which, 1)
    n.link(shader, which, 2)
    n.link(which, n.tree.nodes['Material Output'], 'Surface')


def light_only(room, name, strength, paint):
    """A picture made of light: the sky, a flame, a lit bulb."""

    def build(n):
        lamp = n.add('ShaderNodeEmission')
        n.link(paint(n), lamp, 0)
        lamp.inputs[1].default_value = strength
        seen_only(n, lamp)

    return room.nodes(('light', name), build)


def lit(room, mat, lamp, power, color='#ffbe70'):
    """A surface as it looks while a lamp at `lamp` is on, which the bake itself never sees lit."""
    key = ('lit', mat.name, lamp)
    if key in room.materials:
        return room.materials[key]
    copy = room.materials[key] = mat.copy()
    n = Nodes(copy.node_tree, copy.node_tree.nodes['Principled BSDF'])
    base = n.shader.inputs['Base Color']
    own = base.links[0].from_socket if base.links else None
    if own is None:
        own = n.add('ShaderNodeRGB').outputs[0]
        own.default_value = base.default_value
    here = n.add('ShaderNodeNewGeometry')
    way = n.add('ShaderNodeVectorMath', operation='SUBTRACT')
    way.inputs[0].default_value = (AXES @ room.frame @ Vector(lamp))[:]
    n.link(here.outputs['Position'], way, 1)
    long, aim, cos = (n.add('ShaderNodeVectorMath', operation=what) for what in ('LENGTH', 'NORMALIZE', 'DOT_PRODUCT'))
    n.link(way, long, 0)
    n.link(way, aim, 0)
    n.link(aim, cos, 0)
    n.link(here.outputs['Normal'], cos, 1)
    near = n.math('DIVIDE', power, n.math('POWER', long.outputs['Value'], 2))
    glow = n.math('MULTIPLY', n.math('MAXIMUM', cos.outputs['Value'], 0), n.math('MINIMUM', near, 5))
    tint = n.add('ShaderNodeVectorMath', operation='MULTIPLY')
    n.link(own, tint, 0)
    tint.inputs[1].default_value = linear(color)[:3]
    n.link(tint, n.shader, 'Emission Color')
    n.link(glow, n.shader, 'Emission Strength')
    seen_only(n, n.shader)
    return copy


# --- the surfaces of this kitchen -----------------------------------------------------------------


def cream(room):
    return lime(room, '#efe3ca', '#e8d9ba')


def sage(room):
    return room.mottled('#93a586', '#82956f', scale=2.4, amount=0.9, rough=0.5)


def oak(room, along='x'):
    return room.wood('#d2a26a', '#a06c3a', along=along, plank=0.085, rough=0.34)


def beech(room, along='y'):
    return room.wood('#d3a56c', '#a8743f', along=along, rough=0.5)


def old_wood(room, along='z'):
    return room.wood('#7d5636', '#50341f', along=along, rough=0.7)


def brass(room):
    return room.metal('#bf9248', 0.3)


def iron(room):
    return room.paint('#232222', 0.5)


def white(room):
    return room.paint('#f1eadb', 0.16, 0.5)


def clay_pot(room):
    return room.mottled('#bd6c42', '#a25733', scale=14, amount=0.8, rough=0.85)


def copper(room):
    def build(n):
        n.color(n.blend('#94502d', '#cf8457', n.range(cloud(n, 9).outputs[0], 0.35, 0.65)))

    return room.surface('copper', '#c67a4e', 0.33, metal=1, build=build)


# --- the walls ------------------------------------------------------------------------------------


def wall(room, start, end, mat, holes=(), high=HIGH, thick=0.22, **how):
    return room.wall(start, end, high, mat, holes=holes, thick=thick, **how)


def shell(room):
    plaster = cream(room)
    clay = handmade(room, 'clay', ('#b87c58', '#c68e69', '#a66a49'), '#bba788', 0.22, 0.22, 0.008, 0, 'xz', 0.016, 0.42)
    # Two parts that meet along a joint: the one behind the visitor is not in the opening picture.
    for near, back, detail in ((0.66, BACK, 1.1), (FRONT, 0.66, 0.6)):
        room.floor([(LEFT, near), (RIGHT, near), (RIGHT, back), (LEFT, back)], (0, 0, 0), clay, detail=detail)
    room.floor(
        [(LEFT, FRONT), (RIGHT, FRONT), (RIGHT, BACK), (LEFT, BACK)], (0, HIGH, 0), plaster, up=False, detail=0.3
    )
    holes = [(x - LEFT, y, w, h) for x, y, w, h in (WINDOW, DOOR)]
    back = wall(room, (LEFT, BACK), (RIGHT, BACK), plaster, holes, detail=0.7)
    # The build leaves out a face when its middle and its corners are behind something, as those of one that ran on from
    # over the fridge to behind the tiles would be.
    cut = bmesh.new()
    cut.from_mesh(back.data)
    everything = cut.verts[:] + cut.edges[:] + cut.faces[:]
    bmesh.ops.bisect_plane(cut, geom=everything, plane_co=(FRIDGE + 0.4 - LEFT, 0, 0), plane_no=(1, 0, 0))
    cut.to_mesh(back.data)
    cut.free()
    # The wall behind the cupboards is left out too. This board keeps the daylight out of them during the bake. It is no
    # part of the room, and so not in the app.
    board = room.box(DOOR[0] - LEFT + 0.2, 1.1, 0.03, ((LEFT + DOOR[0]) / 2 - 0.15, -0.06, BACK - 0.05), plaster)
    room.parts.remove(board)
    wall(room, (LEFT, FRONT), (LEFT, BACK), plaster, detail=0.5)
    wall(room, (RIGHT, BACK), (RIGHT, FRONT), plaster, detail=0.5)
    wall(room, (RIGHT, FRONT), (LEFT, FRONT), plaster, [(4.6, 0.95, 1.3, 1.1)], detail=0.4)
    for x in (-2.98, -1.8, -0.6, 0.6, 1.8, 3.02):
        w = room.random.uniform(0.11, 0.14)
        room.box(w, 0.15, FRONT - BACK, (x, HIGH - 0.145, (FRONT + BACK) / 2), old_wood(room), bevel=0.012, detail=0.5)
    trim = room.paint('#dccfb3', 0.5)
    for x, z, w, d in (
        (LEFT + 0.008, 1.17, 0.016, 5.62),
        (RIGHT - 0.008, 1.3, 0.016, 5.4),
        (-0.88, FRONT - 0.008, 4.4, 0.016),
        (2.88, FRONT - 0.008, 1.24, 0.016),
    ):
        room.box(w, 0.1, d, (x, 0, z), trim, bevel=0.004, detail=0.5)


def splashback(room):
    glaze = handmade(
        room, 'glaze', ('#5a8176', '#699184', '#4c7267'), '#7d9488', 0.1, 0.1, 0.004, tilt=0.035, rough=0.17
    )
    start, end = FRIDGE + 0.36, END + 0.05
    x, y, w, h = WINDOW
    hole = [(x - start, y - TOP, w, h)]
    wall(room, (start, BACK + 0.012), (end, BACK + 0.012), glaze, hole, TILED - TOP, 0.012, y=TOP, detail=1.3)
    for side in (start - 0.004, end + 0.004):
        room.box(0.008, TILED - TOP, 0.014, (side, TOP, BACK + 0.007), glaze)
    room.box(end - start + 0.04, 0.026, 0.034, ((start + end) / 2, TILED, BACK + 0.016), oak(room), bevel=0.006)


def window(room, w, h):
    """Two casements in a frame, from the lower left corner of a hole that opens toward -Z."""
    paint = room.paint('#ece2cc', 0.4)
    # No two that cross are equally deep, or their fronts would be in one plane.
    for left, up, wide, high, deep in (
        (0, 0, w, 0.05, 0.05),
        (0, h - 0.05, w, 0.05, 0.05),
        (0, 0.05, 0.05, h - 0.1, 0.05),
        (w - 0.05, 0.05, 0.05, h - 0.1, 0.05),
        (w / 2 - 0.035, 0.05, 0.07, h - 0.1, 0.05),
        (0.05, h * 0.62, w - 0.1, 0.022, 0.036),
        (w * 0.27, 0.05, 0.02, h - 0.1, 0.03),
        (w * 0.73 - 0.02, 0.05, 0.02, h - 0.1, 0.03),
    ):
        fine = 1.6 if min(wide, high) < 0.03 else 1
        room.box(wide, high, deep, (left + wide / 2, up, -0.16), paint, bevel=0.005, detail=fine)
    room.box(w + 0.12, 0.034, 0.25, (w / 2, -0.03, -0.075), oak(room), bevel=0.006, detail=1.4)
    room.tube(
        [(0, 0, 0), (0, 0, 0.03), (0, -0.09, 0.034)], 0.006, brass(room), (w / 2, h * 0.42, -0.135), bend=0.015, sides=6
    )


def doorway(room):
    """The way to the garden. Its door stands open against the wall."""
    x, _, w, h = DOOR
    trim, plank = room.paint('#dccfb3', 0.5), room.mottled('#67857f', '#56736d', scale=3, amount=0.8, rough=0.5)
    for left in (-0.035, w + 0.035):
        room.box(0.07, h + 0.07, 0.03, (x + left, 0, BACK + 0.015), trim, bevel=0.006)
    room.box(w + 0.18, 0.07, 0.034, (x + w / 2, h, BACK + 0.017), trim, bevel=0.006)
    room.box(w, 0.04, 0.3, (x + w / 2, -0.022, BACK - 0.13), room.mottled('#b09d82', '#94826a', scale=9), bevel=0.006)
    with room.at((x + w + 0.008, 0.024, BACK + 0.036), -83):
        for i in range(6):
            room.box(0.138, h - 0.05, 0.034, (0.07 + 0.14 * i, 0, 0), plank, bevel=0.006)
        for y in (0.32, 1.6):
            room.box(0.5, 0.036, 0.006, (0.26, y, 0.019), iron(room), bevel=0.002)
        room.box(0.032, 0.13, 0.006, (0.77, 0.94, 0.019), iron(room), bevel=0.002)
        room.ring(0.032, 0.005, (0.77, 0.985, 0.032), iron(room), tilt=80, sides=16, thick=6)
        for y in (0.9, 1.16):
            room.box(0.13, 0.03, 0.02, (0.76, y - 0.1, 0.026), iron(room), bevel=0.003)


def landscape(sky, hills, trees, rim, haze, low, high):
    """Trees before far hills in the evening, for a picture made of light. The trees are `low` to `high` metres tall."""

    def paint(n):
        x, y, z = axes(n, n.where())
        flat = n.add('ShaderNodeCombineXYZ')
        n.link(x, flat, 0)
        n.link(z, flat, 2)
        ridge, tops, tufts = cloud(n, 0.16, 2, flat), cloud(n, 0.42, 2, flat), cloud(n, 1.5, 6)
        hill = n.math('SUBTRACT', n.range(ridge.outputs[0], 0.3, 0.7, 1.7, 2.9), y)
        far_off = n.mix(
            three(n, sky, n.range(y, 1.5, 7.5)), n.blend(*hills, n.range(hill, 0, 1.4)), n.range(hill, 0, 0.05)
        )
        puff = n.math('MULTIPLY', n.math('SUBTRACT', tufts.outputs[0], 0.5), 2.4)
        crown = n.math('ADD', n.math('SUBTRACT', n.range(tops.outputs[0], 0.33, 0.67, low, high), y), puff)
        tree = n.blend(*trees, n.range(cloud(n, 5, 4).outputs[0], 0.35, 0.65))
        tree = n.mix(tree, n.rgb(rim), n.range(crown, 0.0, 0.7, 0.85, 0))
        tree = n.mix(tree, n.rgb(haze), n.range(y, 0.6, 3.4, 0.55, 0))
        return n.mix(far_off, tree, n.range(crown, 0, 0.09))

    return paint


def horizon(room, x, z, away, spans, picture):
    """What is far off, painted round half a circle. `away` is -1 behind the cupboards and 1 behind the visitor. Each
    span is its first and last of eighteen steps, its bottom, its top, and how fine its picture is."""
    for first, last, low, high, detail in spans:
        turns = [math.pi * (i / 18 - 0.5) for i in range(first, last + 1)]
        points = [(x + 9.5 * math.sin(a), y, z + 9.5 * away * math.cos(a)) for a in turns for y in (low, high)]
        faces = [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1)[::-away] for i in range(last - first)]
        room.add(room.mesh(points, faces), (0, 0, 0), picture, smooth=60, detail=detail)


def garden(room):
    """A terrace and a low brick wall with ivy, trees behind it, and a vine over the door."""
    paving = handmade(
        room, 'paving', ('#a99a82', '#b9ab93', '#94866f'), '#6f6a50', 0.5, 0.42, 0.018, 0.4, 'xz', 0.02, 0.9
    )
    brick = handmade(
        room, 'brick', ('#a9684c', '#b97a59', '#8f543e'), '#b3a288', 0.215, 0.075, 0.012, 0.5, 'xy', 0.05, 0.95
    )
    out, end, pick = BACK - 0.22, -6.0, room.random.uniform
    # Three stretches that meet between two bricks. The middle one is what the window and the door show.
    for x0, x1, detail in ((-6.7, 0.395, 0.6), (0.395, 6.63, 2.2), (6.63, 9.7, 0.6)):
        room.floor([(x0, out), (x1, out), (x1, end), (x0, end)], (0, -0.04, 0), paving, detail=detail * 0.7)
        room.wall((x0, end), (x1, end), 1.32, brick, y=-0.05, detail=detail)
    stone = room.mottled('#c0ad90', '#9d8c70', scale=5)
    for i in range(28):
        room.box(0.59, 0.06, 0.34, (-6.4 + 0.6 * i, 1.27, end - 0.1), stone, bevel=0.012, detail=1)
    sky, hills, trees = ('#ffe2a6', '#fbe3c0', '#b9cbe2'), ('#e9c993', '#c9ad92'), ('#7c7f3c', '#a9a050')
    sunset = landscape(sky, hills, trees, '#f0d283', '#dcc283', 1.2, 4.6)
    spans = (0, 8, -0.5, 11, 0.4), (8, 13, -0.5, 4.5, 1.4), (8, 13, 4.5, 11, 0.4), (13, 18, -0.5, 11, 0.4)
    horizon(room, 1.5, BACK, -1, spans, light_only(room, 'sunset', 1.15, sunset))

    ivy = []
    for _ in range(520):
        x = pick(-3, 8)
        low = 0.55 + 0.6 * math.sin(x * 1.9) * math.sin(x * 0.7 + 1)
        ivy.append(
            ((x, pick(low, 1.4), end + pick(0.02, 0.16)), (pick(-1, 1), pick(-1, 0.3), pick(0.2, 1)), pick(0.08, 0.15))
        )
    leaves(room, ivy, leaf(room, '#5d7a3b', '#a9c24a'), IVY, detail=0.6)
    vine = []
    for _ in range(260):
        # Thinner where the sun comes through to the window, so that it throws leaf shadows and not one big shade.
        x = pick(0.1, 4.8)
        if 1.7 < x < 3.4 and pick(0, 1) < 0.84:
            continue
        fall = abs(pick(-1, 1)) ** 1.8 * (0.75 if x < 1.75 else 0.5)
        vine.append(
            ((x, 2.52 - fall, pick(-3.5, -2.85)), (pick(-1, 1), pick(-1.4, -0.2), pick(-0.6, 1)), pick(0.08, 0.15))
        )
    leaves(room, vine, leaf(room, '#6a8b38', '#d6df52', 0.65), IVY, detail=0.8)
    for z in (-3.45, -2.95):
        rod(room, (-0.5, 2.52, z), (5.4, 2.54, z), 0.022, old_wood(room, 'x'), sides=6, detail=0.5)
    for x, r, tall in ((3.55, 0.2, 0.75), (4.35, 0.16, 0.45), (2.2, 0.17, 0.5)):
        flowerpot(room, (x, -0.04, end + 0.45), r, r * 1.6, detail=0.6)
        bush = []
        for _ in range(46):
            a, up = pick(0, 6.3), pick(0.15, 1)
            way = (math.cos(a) * (1.1 - up * 0.5), up * 1.3, math.sin(a) * (1.1 - up * 0.5))
            bush.append(((x + way[0] * r, r * 1.5 + tall * up * 0.8, end + 0.45 + way[2] * r), way, pick(0.12, 0.2)))
        leaves(room, bush, leaf(room, '#5d7a3b', '#a9c24a'), BASIL, 0.7, detail=0.6)


def yard(room):
    """What the window behind the visitor looks at: a hedge, the neighbours' roof over it, and the sky opposite the
    sun."""
    pick, wide = room.random.uniform, (-9.5, 6)
    hedge = grains(room, 'hedge', ('#36501f', '#4d6a2c', '#6d8a3f'), 0.055, coat=0)
    room.floor(
        [(wide[0], FRONT + 1.6), (wide[1], FRONT + 1.6), (wide[1], FRONT + 0.2), (wide[0], FRONT + 0.2)],
        (0, -0.05, 0),
        room.mottled('#74764f', '#5f6641', scale=7),
        detail=0.3,
    )
    middle = sum(wide) / 2
    room.box(wide[1] - wide[0], 1.12, 0.5, (middle, -0.05, FRONT + 1.8), hedge, detail=0.7)
    sprigs = []
    for _ in range(420):
        up = 1.09 - 0.6 * abs(pick(-1, 1)) ** 1.7
        way = (pick(-1, 1), pick(-0.1, 1.1), pick(-1, -0.2))
        sprigs.append(((pick(-7.5, 3.5), up, FRONT + 1.56 + 0.3 * pick(0, 1) * (up > 1)), way, pick(0.06, 0.12)))
    leaves(room, sprigs, leaf(room, '#5d7a3b', '#a9c24a'), IVY, detail=0.5)

    tiles = handmade(
        room, 'roof', ('#6a4536', '#785040', '#5a3a30'), '#3c2a26', 0.24, 0.15, 0.014, 0.5, 'xy', 0.07, 0.9
    )
    plaster, glass = room.mottled('#8b806e', '#776d5a', scale=3), room.paint('#39424a', 0.15, 0.5)
    with room.at((-3.4, -1.15, FRONT + 7), 14):
        room.box(4.2, 2.3, 2.6, (0, 0, 0), plaster, detail=0.4)
        loft(
            room, [[(x, 2.15, -1.62), (x, 3.65, 0), (x, 2.15, 1.62)] for x in (-2.3, 2.3)], (0, 0, 0), tiles, detail=0.5
        )
        room.box(0.46, 1.35, 0.5, (1.25, 2.9, -0.1), plaster, detail=0.4)
        room.box(0.56, 0.08, 0.6, (1.25, 4.25, -0.1), tiles, detail=0.4)
        for x in (1.13, 1.37):
            room.cylinder(0.08, 0.24, (x, 4.33, -0.1), clay_pot(room), sides=10, detail=0.4)
        for x in (-1.2, 0.3):
            room.box(0.78, 0.86, 0.06, (x, 1.15, -1.31), room.paint('#b3aa98', 0.5), detail=0.4)
            for dx in (-0.18, 0.18):
                room.box(0.31, 0.76, 0.02, (x + dx, 1.2, -1.345), glass, detail=0.4)
    sky, hills, trees = ('#f3d8c4', '#ddd2dc', '#a5bddf'), ('#b7aba9', '#9a9ba6'), ('#6d7a3a', '#b9a653')
    dusk = landscape(sky, hills, trees, '#dcbd6c', '#cbb98c', 0.4, 2.9)
    spans = (0, 18, -1.5, 4.5, 0.5), (0, 18, 4.5, 11, 0.2)
    horizon(room, -1.75, FRONT, 1, spans, light_only(room, 'dusk', 0.95, dusk))


def light(room):
    """The sun, low and from the right. The other lights stand in the openings and are the sky that is seen in them.
    Those in the doorway and the front window are flush with the wall, which leaves the sides of the opening to the real
    sky."""
    around, up = math.radians(55), math.radians(28)
    room.sun((-math.sin(around) * math.cos(up), -math.sin(up), math.cos(around) * math.cos(up)), 25, '#ffc78c', 0.012)
    room.sky('#c9d8f2', 2.0)
    x, y, w, h = WINDOW
    room.panel_light((x + w / 2, y + h / 2, BACK - 0.24), (x - 0.4, 0.9, 1), 42, w, h, '#ffe4c4')
    room.panel_light((DOOR[0] + 0.43, 1.1, BACK - 0.005), (0.6, 0.8, 1), 42, 0.8, 1.9, '#ffe4c4')
    room.panel_light((-1.75, 1.5, FRONT + 0.005), (-0.7, 0.9, -1.5), 80, 1.2, 1.0, '#d6e4ff')
    # Not mirrored in the tiles, where it would be a second bulb hanging in the air.
    room.lamp((-1.88, 2.07, BACK + 0.32), 13, '#ffc684', 0.03).visible_glossy = False


# --- what is fixed --------------------------------------------------------------------------------


def front(room, w, h, at, pull='knob', side=1, paint=None):
    """A framed door or drawer front, `at` the middle of its lower edge at the back."""
    x, y, z = at
    paint, rail = paint or sage(room), min(0.055, h / 3.4)
    # A drawer's panel is in two halves, each with its middle clear of the pull.
    half = w / 2 - 0.01
    for dx, wide in ((0, 2 * half),) if pull == 'knob' else ((-half / 2, half), (half / 2, half)):
        room.box(wide, h - 0.02, 0.012, (x + dx, y + 0.01, z + 0.006), paint)
    for wide, high, dx, dy in (
        (rail, h, -(w - rail) / 2, 0),
        (rail, h, (w - rail) / 2, 0),
        (w - 2 * rail, rail, 0, 0),
        (w - 2 * rail, rail, 0, h - rail),
    ):
        room.box(wide, high, 0.022, (x + dx, y + dy, z + 0.011), paint, bevel=0.0045)
    if pull == 'knob':
        spot = (x + side * (w / 2 - rail / 2), y + h * 0.72, z + 0.022)
        room.lathe(
            [(0.006, 0), (0.006, 0.012), (0.015, 0.018), (0.015, 0.026), (0, 0.03)],
            spot,
            brass(room),
            sides=12,
            tilt=90,
        )
    else:
        cup = [(0.045 * math.cos(a), 0.022 * math.sin(a)) for a in (math.pi * i / 8 for i in range(9))]
        room.slab(cup[::-1], 0.02, (x, y + h / 2 - 0.008, z + 0.012), brass(room), bevel=0.003)


def strips(room, xs, ys, z, mat):
    """What shows between the doors and drawers of a cupboard. The build leaves out a face whose middle and corners are
    hidden, as those of the cupboard itself are, and then the gaps between its doors would let the garden through.
    Each strip is its lower and its upper edge. Those that lie across go from one upright to the next, or their middle
    could be behind one."""
    low, high = ys[0][0], ys[-1][1]
    for a, b in xs:
        room.box(b - a, high - low, 0.003, ((a + b) / 2, low, z + 0.0015), mat)
    for (_, left), (right, _) in zip(xs, xs[1:]):
        for a, b in ys:
            room.box(right - left, b - a, 0.002, ((left + right) / 2, a, z + 0.001), mat)


def unit(room, x0, x1, doors):
    """A base cupboard: plinth, carcass, and drawers over doors."""
    w, x, high, z = x1 - x0, (x0 + x1) / 2, TOP - 0.17, EDGE - 0.05
    room.box(w, 0.1, 0.52, (x, 0, BACK + 0.28), room.paint('#3f463a', 0.7))
    room.box(w, TOP - 0.142, 0.58, (x, 0.1, BACK + 0.3), sage(room))
    joints = [min(max(x0 + w / doors * i, x0 + 0.01), x1 - 0.01) for i in range(doors + 1)]
    levels = (0.1, 0.12), (0.684, 0.704), (0.838, 0.858)
    strips(room, [(joint - 0.01, joint + 0.01) for joint in joints], levels, z, sage(room))
    for i in range(doors):
        at = x0 + w / doors * (i + 0.5)
        front(room, w / doors - 0.01, 0.15, (at, high - 0.032, z), 'cup')
        front(room, w / doors - 0.01, 0.575, (at, 0.115, z), 'knob', 1 if i % 2 == 0 else -1)


def cupboards(room):
    left, a, b = FRIDGE + 0.34, STOVE - 0.32, STOVE + 0.32
    unit(room, left, a, 2)
    unit(room, b, SINK[0], 3)
    unit(room, SINK[1], END, 1)
    for x0, x1, z1 in ((left, a, EDGE), (b, SINK[0], EDGE), (SINK[1], END + 0.02, EDGE), (*SINK, BACK + 0.12)):
        room.box(
            x1 - x0, 0.042, z1 - BACK, ((x0 + x1) / 2, TOP - 0.042, (BACK + z1) / 2), oak(room), bevel=0.005, detail=1.4
        )


def sink(room):
    x, w = sum(SINK) / 2, SINK[1] - SINK[0]
    z0, z1 = BACK + 0.12, EDGE + 0.018
    z, d = (z0 + z1) / 2, z1 - z0
    # The basin's skin, from under it, over the rim and down to the bottom: how far in, and how high.
    skin = ((0.004, 0.665), (0, 0.669), (0, 0.8935), (0.003, 0.8985), (0.008, 0.9), (0.022, 0.9), (0.028, 0.898))
    skin += ((0.031, 0.892), (0.036, 0.72), (0.044, 0.7), (0.07, 0.695))
    rings = [[(px, y, pz) for px, pz in oblong(w - 2 * off, d - 2 * off, 0.018 + off / 2)] for off, y in skin]
    loft(room, rings, (x, 0, z), white(room), detail=1.3)
    room.lathe(
        [(0.03, 0), (0.028, 0.004), (0.012, 0.002), (0, 0.002)], (x, 0.695, z), room.metal('#b9bcbe', 0.35), sides=16
    )
    room.box(w, 0.092, 0.03, (x, 0.575, BACK + 0.603), sage(room), bevel=0.0045)
    room.box(w, 0.7, 0.02, (x, 0, BACK + 0.45), room.paint('#3f463a', 0.8))
    rod(room, (SINK[0] - 0.018, 0.594, EDGE - 0.006), (SINK[1] + 0.018, 0.594, EDGE - 0.006), 0.006, brass(room))
    for end in (SINK[0] - 0.012, SINK[1] + 0.012):
        rod(room, (end, 0.594, EDGE - 0.032), (end, 0.594, EDGE - 0.006), 0.005, brass(room), sides=6)
    cloth = linen(room, 'curtain', '#e6dcc3', '#7d93a0', 0.05, 0.16)
    drape(
        room,
        w + 0.016,
        [(0.603 - 0.055 * k, 0) for k in range(11)],
        cloth,
        8,
        0.016,
        across=41,
        at=(x, 0, EDGE - 0.006),
    )
    gold, back = brass(room), BACK + 0.07
    room.tube(
        [(0, 0, 0), (0, 0.27, 0), (0, 0.33, 0.06), (0, 0.33, 0.13), (0, 0.26, 0.17)],
        0.011,
        gold,
        (x, TOP, back),
        bend=0.05,
        sides=10,
    )
    for dx in (-0.09, 0.09):
        room.lathe(
            [(0.018, 0), (0.011, 0.02), (0.011, 0.06), (0.02, 0.07), (0, 0.08)], (x + dx, TOP, back), gold, sides=12
        )
        rod(room, (x + dx - 0.03, TOP + 0.064, back), (x + dx + 0.03, TOP + 0.064, back), 0.005, gold, sides=6)
    rod(room, (x - 0.09, TOP + 0.045, back), (x + 0.09, TOP + 0.045, back), 0.009, gold)
    # A bar of soap in a dish, and the brush in its jar.
    room.lathe(
        [(0.03, 0), (0.05, 0.012), (0.046, 0.013), (0.028, 0.005), (0, 0.005)],
        (x - 0.21, TOP, back),
        white(room),
        sides=16,
    )
    soft_box(
        room, 0.06, 0.024, 0.038, 0.01, (x - 0.21, TOP + 0.007, back), room.paint('#c9b98b', 0.5), steps=2, turn=12
    )
    room.lathe(
        [(0.034, 0), (0.038, 0.085), (0.034, 0.085), (0.031, 0.02), (0, 0.02)],
        (x + 0.23, TOP, back),
        room.paint('#8fa9ad', 0.25, 0.5),
        sides=16,
    )
    rod(room, (x + 0.225, TOP + 0.03, back), (x + 0.25, TOP + 0.2, back + 0.012), 0.006, beech(room), 0.008)
    room.lathe(
        [(0.012, 0), (0.024, 0.02), (0.024, 0.038), (0, 0.04)],
        (x + 0.248, TOP + 0.185, back + 0.012),
        room.paint('#e3d2a6', 0.9),
        sides=12,
        roll=-8,
    )


def stove(room):
    enamel, black, cast = room.paint('#ebe1ca', 0.2, 0.6), room.paint('#1f1f20', 0.3, 0.4), room.paint('#1a1a1c', 0.6)
    with room.at((STOVE, 0, BACK + 0.32)):
        room.box(0.64, 0.06, 0.5, (0, 0, -0.03), cast)
        room.box(0.64, 0.81, 0.58, (0, 0.06, -0.02), enamel)
        strips(room, ((-0.32, -0.29), (0.29, 0.32)), ((0.06, 0.08), (0.2, 0.23), (0.71, 0.76)), 0.27, enamel)
        room.box(0.6, 0.13, 0.04, (0, 0.075, 0.29), enamel, bevel=0.006)
        room.box(0.6, 0.49, 0.044, (0, 0.225, 0.292), enamel, bevel=0.008)
        room.box(0.4, 0.25, 0.006, (0, 0.31, 0.315), room.paint('#1d1512', 0.08, 1), bevel=0.002)
        room.box(0.64, 0.117, 0.053, (0, 0.755, 0.296), black, bevel=0.006)
        for x in (-0.24, 0.24):
            rod(room, (x, 0.675, 0.31), (x, 0.675, 0.36), 0.007, brass(room))
        rod(room, (-0.28, 0.675, 0.36), (0.28, 0.675, 0.36), 0.01, brass(room), sides=10)
        for i in range(5):
            at = (-0.24 + 0.12 * i, 0.808, 0.322)
            room.lathe(
                [(0.021, 0), (0.021, 0.006), (0.016, 0.01), (0.014, 0.026), (0, 0.027)], at, enamel, sides=16, tilt=90
            )
            room.box(0.003, 0.012, 0.002, (at[0], 0.808, 0.349), black, roll=(0, 0, 0, 0, -20)[i])
        room.box(0.64, 0.022, 0.615, (0, 0.872, 0), black, bevel=0.006)
        room.box(0.64, 0.1, 0.02, (0, 0.89, -0.3), black, bevel=0.006)
        for x in (-0.155, 0.155):
            for z in (-0.13, 0.13):
                room.lathe(
                    [(0.05, 0), (0.05, 0.01), (0.036, 0.012), (0.036, 0.02), (0, 0.022)], (x, 0.894, z), cast, sides=20
                )
                # Four fingers from the frame toward the burner, a hair lower so that no two tops share a plane.
                for turn, end in enumerate((0.136, 0.126, 0.136, 0.126)):
                    s, c, middle = math.sin(turn * QUARTER), math.cos(turn * QUARTER), (0.036 + end) / 2
                    at = (x + middle * c, 0.9335, z - middle * s)
                    room.box(end - 0.036, 0.012, 0.011, at, cast, turn=90 * turn)
            for dx in (-0.14, 0.14):
                room.box(0.012, 0.012, 0.53, (x + dx, 0.934, 0), cast)
                for z in (-0.259, 0.259):
                    room.box(0.012, 0.04, 0.012, (x + dx, 0.894, z), cast)
            for z in (-0.259, 0, 0.259):
                room.box(0.268, 0.012, 0.012, (x, 0.934, z), cast)
        pan(room, (0.155, 0.946, 0.13))
        stockpot(room, (-0.155, 0.946, -0.13))
        cloth = linen(room, 'towel', '#efe6d0', '#c2913a', 0.052, 0.3)
        path = [
            (0.47, 0.342), (0.6, 0.344), (0.68, 0.347), (0.689, 0.36), (0.68, 0.373), (0.6, 0.376), (0.5, 0.378),
            (0.4, 0.379), (0.31, 0.38),
        ]
        drape(room, 0.23, path, cloth, 3, 0.009, at=(-0.13, 0, 0), detail=1.2)
        flames(room, (0.155, 0.912, 0.13))


def pan(room, at):
    """An old black pan with onions in it."""
    cast, pick = room.paint('#29282a', 0.42, 0.3), room.random.uniform
    with room.at(at, -28):
        room.lathe(
            [(0.095, 0), (0.105, 0.006), (0.128, 0.042), (0.124, 0.042), (0.1, 0.01), (0, 0.009)],
            (0, 0, 0),
            cast,
            sides=28,
            detail=1.2,
        )
        rod(room, (0.122, 0.034, 0), (0.31, 0.06, 0), 0.009, cast, 0.012)
        butter = room.mottled('#5a3310', '#8a5a22', scale=30, rough=0.12, coat=1)
        room.lathe([(0.1 * (1 - k / 8) ** 0.8, 0.008 + k / 2000) for k in range(9)], (0, 0.009, 0), butter, sides=20)
        golds = [room.paint(color, 0.22, 0.7) for color in ('#f0dba6', '#e6bf74', '#cf9548')]
        for i in range(30):
            a, r, wide = pick(0, 6.3), 0.082 * pick(0, 1) ** 0.6, pick(0.011, 0.019)
            arc = [(wide * math.sin(t), 0, wide * math.cos(t)) for t in (pick(0.6, 0.85) * k for k in range(5))]
            spot = (r * math.cos(a), 0.0195 + 0.004 * (i % 3), r * math.sin(a))
            room.tube(arc, 0.0026, golds[i % 3], spot, sides=5, turn=pick(0, 360), tilt=pick(-9, 9))


def stockpot(room, at):
    mustard = room.paint('#cf982f', 0.22, 0.6)
    with room.at(at, 20):
        room.lathe(
            [(0.105, 0), (0.118, 0.012), (0.12, 0.13), (0.124, 0.134), (0.1, 0.134)], (0, 0, 0), mustard, sides=28
        )
        room.lathe(
            [
                (0.125, 0), (0.125, 0.006), (0.09, 0.022), (0.02, 0.03), (0.012, 0.045), (0.022, 0.056), (0.018, 0.064),
                (0, 0.066),
            ],
            (0, 0.135, 0),
            mustard,
            sides=28,
        )
        for side in (-1, 1):
            room.tube(
                [(0.115, 0.1, -0.03), (0.15, 0.105, -0.024), (0.15, 0.105, 0.024), (0.115, 0.1, 0.03)],
                0.007,
                mustard,
                turn=90 + 90 * side,
                bend=0.02,
                sides=6,
            )


def flames(room, at):
    """A crown of blue tongues under the pan, and their light on the stove."""

    def tongue(n):
        up = axes(n, n.where('Generated'))[1]
        return three(n, ('#1f57ff', '#4fa0ff', '#ffd9a0'), n.range(up, 0, 1.15))

    def shine(n):
        x, _, z = axes(n, n.where())
        return n.blend('#050608', '#3a72ea', n.math('POWER', n.range(far(n, x, z), 0.03, 0.125, 1, 0), 3))

    with room.moving((at[0], at[1], at[2]), thing='stove', when='on'):
        room.floor(
            [(0.128 * math.sin(a), 0.128 * math.cos(a)) for a in (math.pi * i / 14 for i in range(28))],
            (0, -0.0165, 0),
            light_only(room, 'shine', 0.45, shine),
        )
        blue = light_only(room, 'flame', 1.9, tongue)
        for i in range(20):
            a = 2 * math.pi * i / 20
            tall = room.random.uniform(0.056, 0.072)
            with room.at((0.04 * math.sin(a), 0, 0.04 * math.cos(a)), math.degrees(a)):
                room.lathe(
                    [(0.004, 0), (0.0075, tall * 0.25), (0.0045, tall * 0.65), (0, tall)],
                    (0, 0, 0),
                    blue,
                    sides=6,
                    tilt=64,
                )


def fridge(room):
    enamel, chrome = room.paint('#e9dfc6', 0.18, 0.7), room.metal('#cfd2d4', 0.2)
    with room.at((FRIDGE, 0, BACK + 0.32)):
        room.box(0.68, 0.08, 0.5, (0, 0, 0), room.paint('#23221f', 0.7))
        room.box(0.014, 0.8, 0.01, (0.333, 0.06, 0.262), room.paint('#3f463a', 0.8))
        soft_box(room, 0.68, 1.5, 0.6, 0.075, (0, 0.06, 0), enamel, steps=6)
        soft_box(room, 0.672, 1.3, 0.09, 0.035, (0, 0.21, 0.3), enamel, steps=5)
        room.box(0.6, 0.1, 0.02, (0, 0.085, 0.3), room.paint('#a9a493', 0.5), bevel=0.004)
        for i in range(3):
            room.box(0.5, 0.006, 0.004, (0, 0.11 + 0.022 * i, 0.3085), room.paint('#2c2b28', 0.8))
        room.tube(
            [(0.27, 0.98, 0.34), (0.27, 0.98, 0.385), (0.27, 1.2, 0.385), (0.27, 1.2, 0.34)], 0.011, chrome, bend=0.03
        )
        for x, y, w, h, turn, color in (
            (-0.06, 1.12, 0.1, 0.14, 4, '#f3ecd8'),
            (0.07, 1.2, 0.075, 0.075, -6, '#e8cf7d'),
            (-0.18, 1.2, 0.09, 0.065, -3, '#dfe6e2'),
        ):
            sheet = written(room, 'list') if w == 0.1 else room.paint(color, 0.85)
            room.box(w, h, 0.0016, (x, y, 0.3458), sheet, roll=turn)
            room.lathe(
                [(0.011, 0), (0.011, 0.005), (0, 0.006)],
                (x, y + h - 0.014, 0.3466),
                room.paint('#a63d2b', 0.4),
                sides=10,
                tilt=90,
            )
        room.lathe(
            [(0.15, 0), (0.17, 0.02), (0.185, 0.15), (0.19, 0.16), (0.175, 0.16), (0.16, 0.03), (0, 0.03)],
            (-0.1, 1.56, -0.03),
            wicker(room, '#c69a5c', '#7a5429'),
            sides=24,
        )
        for x, z, r in ((-0.15, -0.06, 0.05), (-0.05, 0.02, 0.055), (-0.16, 0.05, 0.045)):
            onion(room, (x, 1.7, z), r * 0.75)
        flowerpot(room, (0.2, 1.56, 0.02), 0.065, 0.11)
        # Over the rim of its pot, and down the side of the fridge.
        pick, trail = room.random.uniform, []
        for _ in range(44):
            a, down = pick(-0.6, 2.2), pick(0, 1) ** 1.6
            out = 0.05 + 0.1 * min(1, down * 3)
            x, z = 0.2 + out * math.cos(a), 0.02 + out * math.sin(a)
            spot = (max(x, 0.2), pick(1.68, 1.73), z) if down < 0.2 else (pick(0.36, 0.39), 1.69 - 0.62 * down, z)
            trail.append((spot, (0.8, pick(-0.9, 0.5), pick(-0.8, 0.9)), pick(0.045, 0.075)))
        leaves(room, trail, leaf(room, '#6d8f4a', '#b7d06a'), BASIL, 1.1)


def clock(room):
    """Ten to seven, over the fridge."""
    with room.at((-2.72, 2.02, BACK + 0.002)):
        room.lathe(
            [(0.15, 0), (0.155, 0.012), (0.15, 0.036), (0.138, 0.04), (0.134, 0.022), (0, 0.022)],
            (0, 0, 0),
            room.paint('#5f7d79', 0.3, 0.4),
            sides=36,
            tilt=90,
        )
        face = room.nodes('clock', lambda n: n.color(dial(n, 0.133, '#f3ead3', '#2b2a28', 12)), rough=0.5)
        room.cylinder(0.133, 0.002, (0, 0, 0.022), face, sides=36, tilt=90, detail=1.3)
        for turn, long, wide in ((-205, 0.065, 0.011), (-300, 0.1, 0.007)):
            s, c = math.sin(math.radians(turn)), math.cos(math.radians(turn))
            tail, tip = (0.012 * s, -0.012 * c, 0.0255), (-long * s, long * c, 0.0255)
            rod(room, tail, tip, wide / 2, iron(room), wide / 3, sides=6)
        with room.moving((0, 0, 0.03), spin=(0, 0, -math.pi / 30)):
            rod(room, (0, -0.02, 0), (0, 0.108, 0), 0.0018, room.paint('#b5482f', 0.4), 0.0012, sides=5)
            room.lathe([(0.008, 0), (0.006, 0.004), (0, 0.005)], (0, 0, -0.002), brass(room), sides=10, tilt=90)


def swan_lamp(room):
    """The little lamp over the jars, which is always lit."""
    paint = room.paint('#5f7d79', 0.3, 0.4)
    with room.at((-1.88, 2.29, BACK)):
        room.lathe([(0.045, 0), (0.045, 0.012), (0.02, 0.022), (0, 0.022)], (0, 0, 0), brass(room), sides=20, tilt=90)
        room.tube(
            [(0, 0, 0.015), (0, 0.04, 0.12), (0, 0.06, 0.24), (0, -0.02, 0.32), (0, -0.09, 0.32)],
            0.008,
            brass(room),
            bend=0.08,
            sides=8,
        )
        shade = [(0.095, 0), (0.09, 0.03), (0.06, 0.065), (0.022, 0.08), (0.02, 0.105), (0, 0.108)]
        room.lathe(shade, (0, -0.2, 0.32), paint, sides=28)
        room.lathe([(r - 0.003, y) for r, y in shade[3::-1]], (0, -0.2, 0.32), room.paint('#f7eeda', 0.3), sides=28)
        room.ball(0.026, (0, -0.165, 0.32), light_only(room, 'bulb', 1.9, lambda n: n.rgb('#ffe0ad')), sides=14)


# --- on the walls and the worktop -----------------------------------------------------------------


def jars(room):
    """Two shelves of what is in the cupboard."""
    for y in (1.36, 1.68):
        room.box(0.8, 0.022, 0.16, (-1.88, y - 0.022, BACK + 0.092), oak(room), bevel=0.004, detail=1.2)
        for x in (-2.2, -1.56):
            room.tube(
                [(x, y - 0.15, BACK + 0.02), (x, y - 0.03, BACK + 0.02), (x, y - 0.03, BACK + 0.15)],
                0.006,
                iron(room),
                bend=0.02,
                sides=6,
            )
    fills = {
        'white beans': (('#e9dcc0', '#f4ecd8', '#d9c7a2'), 0.014, 1.0),
        'lentils': (('#b5642e', '#cf7d3c', '#9c5224'), 0.007, 0.7),
        'spaghetti': (('#e4bd62', '#efd083', '#cfa349'), 0.0045, 60),
        'chickpeas': (('#d9b679', '#e6c891', '#c49d5d'), 0.013, 1.0),
        'black beans': (('#2b2126', '#3d2f33', '#1c171b'), 0.012, 1.0),
        'rice': (('#efe8d8', '#f8f3e6', '#dfd5bf'), 0.0045, 1.6),
        'macaroni': (('#e8c26d', '#f2d48d', '#d3a650'), 0.015, 1.4),
        'peas': (('#8c9a4a', '#a3b05c', '#74823a'), 0.01, 1.0),
        'paprika': (('#b5431f', '#c4532a', '#a33a1a'), 0.0025, 1.0),
        'turmeric': (('#dd9d1f', '#e9b03a', '#cd8d14'), 0.0025, 1.0),
        'cumin': (('#8d6a3a', '#a17d48', '#74552b'), 0.003, 1.8),
        'bay': (('#7f8c56', '#93a067', '#6a7644'), 0.016, 1.3),
    }
    shelves = {
        1.36: (
            ('white beans', 0.055, 0.2),
            ('lentils', 0.05, 0.16),
            ('spaghetti', 0.052, 0.27),
            ('chickpeas', 0.058, 0.18),
            ('black beans', 0.055, 0.215),
            ('paprika', 0.036, 0.1),
        ),
        1.68: (
            ('rice', 0.056, 0.19),
            ('macaroni', 0.056, 0.22),
            ('cumin', 0.034, 0.095),
            ('turmeric', 0.034, 0.095),
            ('bay', 0.034, 0.105),
            ('peas', 0.055, 0.17),
            ('paprika', 0.034, 0.09),
        ),
    }
    for y, row in shelves.items():
        x = -2.25
        for name, r, h in row:
            shades, size, long = fills[name]
            at = (x + r, y, BACK + 0.095 + room.random.uniform(-0.012, 0.012))
            glass = grains(room, name, shades, size, long, label=r > 0.05)
            room.lathe(
                [(r * 0.93, 0), (r, 0.007), (r, h * 0.8), (r * 0.95, h * 0.88), (r * 0.8, h * 0.95), (r * 0.8, h)],
                at,
                glass,
                sides=18,
                detail=1.3,
            )
            lid = [(r * 0.86, 0), (r * 0.86, 0.02), (r * 0.8, 0.026), (0, 0.027)]
            room.lathe(lid, (at[0], y + h - 0.004, at[2]), beech(room, 'x') if r > 0.05 else brass(room), sides=18)
            x += 2 * r + room.random.uniform(0.008, 0.02)


def rail(room):
    """Copper pans, and the tools that are always wanted, over the stove."""
    y, z = 1.87, BACK + 0.08
    rod(room, (-1.42, y, z), (-0.52, y, z), 0.008, brass(room), sides=10)
    for x in (-1.38, -0.97, -0.56):
        rod(room, (x, y, BACK + 0.012), (x, y, z), 0.006, brass(room))
        room.lathe([(0.02, 0), (0.02, 0.006), (0, 0.007)], (x, y, BACK + 0.012), brass(room), sides=12, tilt=90)
    hook = [
        (0, 0.004, -0.012), (0, 0.013, 0), (0, 0.004, 0.012), (0, -0.03, 0.006), (0, -0.045, 0), (0, -0.036, -0.012)
    ]
    steel = room.metal('#b4b8ba', 0.3)
    for x, r, long, lean in ((-1.2, 0.078, 0.13, 2), (-1.02, 0.095, 0.15, -1.5), (-0.79, 0.12, 0.15, 1)):
        room.tube(hook, 0.0026, iron(room), (x, y, z), bend=0.01, sides=5)
        with room.at((x, y - 0.045, z)):
            room.box(0.02, long + 0.03, 0.005, (0, -long - 0.02, -0.005), iron(room), bevel=0.002, roll=lean)
            skin = [(r, 0), (r * 1.03, 0.004), (r * 0.97, 0.03), (r * 0.9, 0.055), (r * 0.84, 0.062), (0, 0.063)]
            room.lathe(
                skin, (math.radians(lean) * long, -long - r + 0.01, -0.036), copper(room), sides=32, tilt=90, detail=1.3
            )
    for x in (-1.34, -0.6):
        room.tube(hook, 0.0026, iron(room), (x, y, z), bend=0.01, sides=5)
    rod(room, (-1.34, y - 0.04, z), (-1.34, y - 0.31, z), 0.0045, steel, sides=6)
    scoop = [(0, 0), (0.026, 0.005), (0.038, 0.02), (0.04, 0.034), (0.037, 0.034), (0.024, 0.01), (0, 0.006)]
    room.lathe(scoop, (-1.34, y - 0.335, z + 0.024), steel, sides=16, tilt=28)
    rod(room, (-0.6, y - 0.035, z), (-0.6, y - 0.24, z), 0.006, beech(room), 0.008, sides=8)
    room.slab(oblong(0.062, 0.13, 0.026, 3), 0.007, (-0.6, y - 0.3, z - 0.004), beech(room, 'z'), tilt=90, bevel=0.002)


def onion(room, at, r, half=False):
    skin = room.mottled('#c8863f', '#b06a2c', scale=30, rough=0.35, coat=0.3)

    def rings(n):
        x, _, z = axes(n, n.where())
        n.color(n.blend('#f3ecd2', '#cfc98f', bars(n, far(n, x, z), 0.0075, 0.3)))

    if half:
        cut = room.nodes('cut', rings, rough=0.3)
        room.lathe([(r * 0.3, 0), (r * 0.8, r * 0.35), (r * 0.98, r * 0.86)], at, skin, sides=16)
        room.cylinder(r * 0.98, 0.001, (at[0], at[1] + r * 0.86, at[2]), cut, sides=16)
        return
    outline = [
        (0, 0),
        (r * 0.55, r * 0.12),
        (r * 0.95, r * 0.6),
        (r, r * 0.95),
        (r * 0.78, r * 1.45),
        (r * 0.3, r * 1.75),
        (r * 0.12, r * 2.15),
        (0, r * 2.2),
    ]
    room.lathe(outline, at, skin, sides=14, tilt=room.random.uniform(-14, 14), roll=room.random.uniform(-14, 14))


def tomato(room, at, r=0.032):
    red = room.mottled('#c23b1f', '#d8562a', scale=9, rough=0.15, coat=0.8)
    outline = [(0, 0), (r * 0.6, r * 0.08), (r, r * 0.7), (r * 0.9, r * 1.25), (r * 0.4, r * 1.55), (0, r * 1.45)]
    room.lathe(outline, at, red, sides=16, turn=room.random.uniform(0, 360))
    star = [
        ((at[0], at[1] + r * 1.5, at[2]), (math.cos(a), 0.12, math.sin(a)), r * 0.75)
        for a in (1.257 * k for k in range(5))
    ]
    leaves(room, star, room.paint('#55752f', 0.6), BLADE, 0.4)


def carrot(room, at, turn, long=0.17):
    with room.at(at, turn):
        shape = [
            (0, 0),
            (0.004, 0.004),
            (0.01, long * 0.4),
            (0.0165, long * 0.85),
            (0.015, long * 0.96),
            (0.006, long),
            (0, long),
        ]
        room.lathe(shape, (0, 0.0165, 0), room.mottled('#dd7a22', '#c9651a', scale=40, rough=0.5), sides=12, roll=-90)
        pick = room.random.uniform
        tuft = [((long, 0.017, 0), (1, pick(-0.05, 0.3), pick(-0.4, 0.4)), pick(0.07, 0.13)) for _ in range(12)]
        leaves(room, tuft, leaf(room, '#5f8f36', '#a5c94a'), BLADE, 0.18)


def board(room):
    """The chopping board, in the sun, with supper half cut on it."""
    pick, steel = room.random.uniform, room.metal('#c3c7c9', 0.25)
    with room.at((0.47, TOP, BACK + 0.36), 7):
        room.slab(
            oblong(0.4, 0.25, 0.03, 3),
            0.022,
            (0, 0, 0),
            room.wood('#d9b27a', '#b48148', rough=0.5),
            bevel=0.004,
            detail=1.5,
        )
        carrot(room, (-0.17, 0.022, 0.055), 9)
        carrot(room, (-0.15, 0.022, 0.095), -4, 0.15)
        onion(room, (-0.13, 0.022, -0.05), 0.036, half=True)
        onion(room, (-0.05, 0.022, -0.075), 0.036, half=True)
        for x, z in ((0.05, -0.07), (0.115, -0.055), (0.075, -0.012)):
            tomato(room, (x, 0.022, z))
        coin = room.paint('#e28a33', 0.4)
        for i in range(7):
            room.cylinder(
                0.013,
                0.004,
                (0.085 + 0.012 * i, 0.022 + 0.002 * (i % 2), 0.05 + pick(-0.012, 0.012)),
                coin,
                sides=12,
                tilt=pick(-9, 9),
            )
        blade = [(0, 0), (0.17, 0), (0.165, 0.018), (0.14, 0.031), (0, 0.034)]
        room.slab([(x, -z) for x, z in blade][::-1], 0.0022, (0.0, 0.0235, 0.03), steel, turn=-24)
        room.box(0.11, 0.017, 0.024, (-0.049, 0.022, 0.0355), room.paint('#2f2622', 0.5), bevel=0.004, turn=-24)
    for x, z, r in ((0.79, BACK + 0.24, 0.036), (0.76, BACK + 0.33, 0.033)):
        onion(room, (x, TOP, z), r)
    greens = []
    for _ in range(38):
        a, k = pick(0, 6.3), pick(0.1, 1)
        spot = (0.23 + 0.03 * k * math.cos(a), TOP + 0.01 + 0.04 * (1 - k), BACK + 0.2 + 0.03 * k * math.sin(a))
        greens.append((spot, (math.cos(a), pick(0.1, 1.1), math.sin(a)), pick(0.08, 0.12)))
    leaves(room, greens, leaf(room, '#6f9a3c', '#b9d65a'), FROND, 1.0, ribbed=True)


def bottle(room, at, r, h, mat, cork=True):
    room.lathe(
        [
            (r * 0.9, 0),
            (r, 0.008),
            (r, h * 0.6),
            (r * 0.85, h * 0.68),
            (r * 0.36, h * 0.8),
            (r * 0.36, h * 0.97),
            (r * 0.44, h),
            (0, h),
        ],
        at,
        mat,
        sides=18,
    )
    if cork:
        room.cylinder(r * 0.3, 0.018, (at[0], at[1] + h, at[2]), room.paint('#b58a55', 0.9), sides=10)


def by_the_stove(room):
    glass = room.paint('#3f4d1f', 0.1, 1)
    bottle(room, (-0.52, TOP, BACK + 0.16), 0.034, 0.27, glass)
    bottle(room, (-0.44, TOP, BACK + 0.12), 0.03, 0.22, room.paint('#6b3b1c', 0.1, 1))
    room.lathe(
        [
            (0.026, 0), (0.028, 0.012), (0.017, 0.04), (0.02, 0.1), (0.013, 0.115), (0.024, 0.13), (0.02, 0.152),
            (0, 0.158),
        ],
        (-0.53, TOP, BACK + 0.27),
        old_wood(room, 'y'),
        sides=14,
    )
    room.lathe(
        [(0.04, 0), (0.05, 0.02), (0.047, 0.055), (0.04, 0.062), (0.036, 0.05), (0, 0.045)],
        (-0.43, TOP, BACK + 0.24),
        white(room),
        sides=18,
    )
    # Lemons, low enough to stay out of the picture behind her.
    room.lathe(
        [
            (0.05, 0), (0.055, 0.008), (0.115, 0.06), (0.12, 0.075), (0.114, 0.075), (0.09, 0.046), (0.05, 0.014),
            (0, 0.013),
        ],
        (0.02, TOP, BACK + 0.27),
        room.paint('#6f8f96', 0.25, 0.5),
        sides=28,
    )
    peel = room.mottled('#e8bf3a', '#dcae27', scale=30, rough=0.4)
    for x, y, z, turn in (
        (-0.03, 0.03, 0.01, 20), (0.045, 0.03, -0.03, 80), (0.03, 0.032, 0.045, 140), (0.005, 0.066, 0.0, 50)
    ):
        shape = [(0, -0.044), (0.007, -0.04), (0.02, -0.026), (0.028, 0), (0.02, 0.026), (0.008, 0.04), (0, 0.045)]
        room.lathe(shape, (0.02 + x, TOP + y + 0.012, BACK + 0.27 + z), peel, sides=12, turn=turn, tilt=88)


def left_worktop(room):
    """Tools in a crock, bread, and a bowl of eggs, under the jars."""
    pick = room.random.uniform
    with room.at((-1.4, TOP, BACK + 0.22)):
        room.lathe(
            [(0.055, 0), (0.062, 0.01), (0.064, 0.14), (0.058, 0.142), (0.057, 0.11), (0.054, 0.03), (0, 0.03)],
            (0, 0, 0),
            white(room),
            sides=22,
        )
        room.lathe([(0.0645, 0), (0.0645, 0.018)], (0, 0.1, 0), room.paint('#54708a', 0.25, 0.5), sides=22)
        for i in range(5):
            a = 1.1 * i + 0.4
            foot, lean = (0.02 * math.cos(a), 0.035, 0.02 * math.sin(a)), pick(0.2, 0.34)
            tip = (foot[0] + lean * 0.2 * math.cos(a), pick(0.24, 0.29), foot[2] + lean * 0.2 * math.sin(a))
            rod(room, foot, tip, 0.005, beech(room), 0.006, sides=6)
            room.ball(0.024, tip, beech(room), sides=10, squash=1.5, turn=pick(0, 180), tilt=pick(-10, 10))
    with room.at((-1.83, TOP, BACK + 0.36), -6):
        room.slab(oblong(0.36, 0.22, 0.02, 3), 0.02, (0, 0, 0), old_wood(room, 'x'), bevel=0.004)
        crust = room.mottled('#b9732f', '#d99a4d', scale=16, amount=0.8, rough=0.7)
        soft_box(room, 0.23, 0.105, 0.12, 0.05, (0.04, 0.018, 0), crust, steps=4)
        # Three cuts where the crust has opened. Each follows the round of the loaf across its top and ends inside it.
        top = lambda z: 0.0535 + math.sqrt(0.05**2 - max(abs(z) - 0.01, 0) ** 2)
        cut = [(-0.046, 0.08), *((z, top(z)) for z in (0.012 * k for k in range(-3, 4))), (0.046, 0.08)]
        for x in (-0.05, 0, 0.05):
            line = [(x + 0.4 * z, y, z) for z, y in cut]
            room.tube(line, 0.0065, room.paint('#efd3a0', 0.9), (0.04, 0.018, 0), sides=6)
        room.slab(
            oblong(0.1, 0.1, 0.035, 3), 0.014, (-0.125, 0.02, 0.01), room.paint('#f0dcb4', 0.9), bevel=0.003, turn=14
        )
    with room.at((-2.17, TOP, BACK + 0.3)):
        room.lathe(
            [
                (0.045, 0), (0.05, 0.008), (0.098, 0.05), (0.104, 0.066), (0.098, 0.066), (0.076, 0.041),
                (0.045, 0.014), (0, 0.013),
            ],
            (0, 0, 0),
            room.paint('#6f8f96', 0.25, 0.5),
            sides=26,
        )
        for i, color in enumerate(('#d9a878', '#e8cda8', '#cf9a68', '#e3bf94', '#d9a878')):
            a = 1.257 * i
            spot = (0.046 * math.cos(a), 0.05, 0.046 * math.sin(a))
            room.ball(0.022, spot, room.paint(color, 0.5), sides=12, squash=1.28, turn=pick(0, 180), tilt=pick(60, 90))


def flowerpot(room, at, r, h, **how):
    clay = clay_pot(room)
    room.lathe(
        [
            (r * 0.7, 0),
            (r * 0.94, h * 0.72),
            (r * 1.06, h * 0.73),
            (r * 1.08, h),
            (r * 0.94, h),
            (r * 0.9, h * 0.86),
            (0, h * 0.86),
        ],
        at,
        clay,
        sides=20,
        **how,
    )
    room.lathe(
        [(r * 0.905, 0), (r * 0.5, 0.004), (0, 0.006)],
        (at[0], at[1] + h * 0.86, at[2]),
        room.paint('#3b2a1e', 1),
        sides=16,
        **how,
    )


def herbs(room):
    """Basil, thyme, mint, chives and rosemary, with the light behind them."""
    x0, y, pick = WINDOW[0], WINDOW[1] + 0.004, room.random.uniform
    z = BACK - 0.03

    def bush(x, r, tall, count, long, mat, shape, broad, up=0.4):
        places = []
        for _ in range(count):
            a, b = pick(0, 6.3), pick(-0.2, 1)
            flat = math.sqrt(1 - min(b * b, 1))
            way = (math.cos(a) * flat, b + up, math.sin(a) * flat)
            k = pick(0.35, 1)
            spot = (x + r * way[0] * k, y + 0.105 + tall * 0.5 * (1 + b * k), z + r * way[2] * k * 0.8)
            places.append((spot, way, pick(0.8, 1.2) * long))
        leaves(room, places, mat, shape, broad, detail=1.4)

    def sprigs(x, count, tall, lean, mat, long, step):
        places = []
        for _ in range(count):
            a, out = pick(0, 6.3), pick(0.1, 1) * lean
            for k in range(int(tall / step)):
                up = (k + 1) * step
                spot = (x + (0.02 + out * up) * math.cos(a), y + 0.1 + up, z + (0.02 + out * up) * math.sin(a))
                turn = a + 2.4 * k
                places.append((spot, (math.cos(turn), 0.7, math.sin(turn)), long * pick(0.8, 1.2)))
        leaves(room, places, mat, BLADE, 0.35, detail=2.8)

    for dx, r, h in (
        (0.13, 0.058, 0.115), (0.35, 0.05, 0.105), (0.6, 0.062, 0.12), (0.86, 0.05, 0.105), (1.12, 0.058, 0.115)
    ):
        flowerpot(room, (x0 + dx, y, z), r, h, detail=1.4)
        room.lathe(
            [(r * 0.95, 0), (r * 1.15, 0.01), (r * 1.1, 0.01), (r * 0.9, 0.004), (0, 0.004)],
            (x0 + dx, y - 0.002, z),
            clay_pot(room),
            sides=18,
        )
    bush(x0 + 0.13, 0.085, 0.16, 62, 0.055, leaf(room, '#6fa03a', '#b8dc4e'), BASIL, 1.05)
    sprigs(x0 + 0.35, 15, 0.13, 0.55, leaf(room, '#7d9268', '#a9bd7c'), 0.017, 0.012)
    bush(x0 + 0.6, 0.1, 0.15, 58, 0.05, leaf(room, '#4f8a45', '#9ccf5c'), BASIL, 0.85, 0.1)
    blades = []
    for _ in range(46):
        foot = (x0 + 0.86 + pick(-0.025, 0.025), y + 0.09, z + pick(-0.025, 0.025))
        blades.append((foot, (pick(-0.45, 0.45), 1, pick(-0.35, 0.35)), pick(0.15, 0.25)))
    leaves(room, blades, leaf(room, '#6d9a3f', '#b4d85a'), BLADE, 0.022, detail=1.4)
    sprigs(x0 + 1.12, 11, 0.24, 0.3, leaf(room, '#5f7d5c', '#93ad74'), 0.024, 0.014)


def drying(room):
    """Plates in a rack, a mug upside down, and the bucket for peelings, right of the sink."""
    with room.at((1.72, TOP, BACK + 0.3)):
        for z in (-0.1, 0.1):
            room.box(0.36, 0.014, 0.014, (0, 0.028, z), beech(room, 'x'), bevel=0.003)
            room.box(0.36, 0.014, 0.014, (0, 0.1, z * 1.25), beech(room, 'x'), bevel=0.003)
            for x in (-0.17, 0.17):
                rod(room, (x, 0, z * 0.95), (x, 0.112, z * 1.25), 0.007, beech(room))
        plate = china(room, 'plate', '#5b7c9a', 0.115)
        for i in range(4):
            room.lathe(
                [(0.06, 0), (0.066, 0.004), (0.115, 0.016), (0.115, 0.02), (0.07, 0.009), (0, 0.008)],
                (-0.125 + 0.062 * i, 0.14, 0),
                plate,
                sides=26,
                roll=-76,
            )
        room.lathe(
            [(0.04, 0), (0.042, 0.004), (0.036, 0.085), (0.026, 0.092), (0, 0.092)],
            (0.12, 0.042, 0.02),
            room.paint('#d9a441', 0.25, 0.4),
            sides=18,
        )
        rod(room, (0.12, 0.066, 0.056), (0.12, 0.066, 0.08), 0.005, room.paint('#d9a441', 0.25, 0.4), sides=6)


def pegs(room):
    """An apron and a string of onions on the strip of wall by the door, and the boots under them."""
    x = (END + 0.06 + DOOR[0] - 0.07) / 2
    room.box(0.36, 0.06, 0.018, (x, 1.7, BACK + 0.009), oak(room), bevel=0.004)
    for dx in (-0.09, 0.1):
        rod(room, (x + dx, 1.73, BACK + 0.016), (x + dx, 1.738, BACK + 0.07), 0.007, oak(room, 'z'))
    cloth = linen(room, 'apron', '#5d7384', '#cfc6b0', 0.3, 0.04)
    with room.at((x - 0.09, 0, BACK + 0.05)):
        room.tube(
            [(-0.06, 1.55, 0), (-0.02, 1.72, 0.008), (0, 1.746, 0.006), (0.02, 1.72, 0.008), (0.06, 1.55, 0)],
            0.004,
            cloth,
            bend=0.02,
            sides=6,
        )
        drape(room, 0.17, [(1.56 - 0.068 * k, 0.004 * k) for k in range(11)], cloth, 2.5, 0.02, 0.006)
    with room.at((x + 0.1, 0, BACK + 0.055)):
        rod(room, (0, 1.74, 0), (0, 1.2, 0), 0.004, room.paint('#b59a62', 0.9), sides=5)
        for i in range(8):
            onion(room, (0.024 * (-1) ** i, 1.2 + 0.056 * i, 0.012 * (i % 3)), 0.027)
    rubber = room.paint('#4e5c3c', 0.4, 0.2)
    for side, turn in ((-1, 6), (1, -9)):
        with room.at((2.29 + 0.066 * side, 0, BACK + 0.24), turn):
            rings = [
                [(px * w, y, pz * d + dz) for px, pz in oblong(1, 1, 0.42, 3)]
                for y, w, d, dz in (
                    (0, 0.088, 0.25, 0), (0.02, 0.092, 0.255, 0), (0.05, 0.09, 0.24, -0.002),
                    (0.085, 0.088, 0.15, -0.045), (0.14, 0.088, 0.12, -0.058), (0.3, 0.105, 0.125, -0.056),
                    (0.31, 0.107, 0.128, -0.056), (0.31, 0.092, 0.112, -0.056), (0.2, 0.08, 0.1, -0.056),
                )
            ]
            loft(room, rings, (0, 0, 0), rubber, smooth=50)


# --- the furniture --------------------------------------------------------------------------------


def chair(room, at, turn):
    """The top of its seat is 0.47 m up."""
    ash, flat = (room.wood('#c48f55', '#946033', along=along, rough=0.4) for along in 'yx')
    seat = [(-0.2, 0.2), (0.2, 0.2), (0.21, 0.05), (0.185, -0.19), (-0.185, -0.19), (-0.21, 0.05)]
    with room.at(at, turn):
        room.slab(seat, 0.034, (0, 0.436, 0), flat, bevel=0.01, detail=1.3)
        for side in (-1, 1):
            rod(room, (side * 0.2, 0, 0.2), (side * 0.165, 0.44, 0.16), 0.014, ash, 0.019, sides=10, parts=5)
            rod(room, (side * 0.19, 0, -0.23), (side * 0.155, 0.44, -0.16), 0.014, ash, 0.019, sides=10, parts=5)
            rod(room, (side * 0.16, 0.465, -0.165), (side * 0.182, 0.83, -0.253), 0.017, ash, 0.013, sides=10)
            rod(room, (side * 0.187, 0.176, 0.184), (side * 0.177, 0.176, -0.202), 0.011, flat, parts=4)
        rod(room, (-0.182, 0.176, -0.01), (0.182, 0.176, -0.01), 0.011, flat)
        for i in range(5):
            x = -0.1 + 0.05 * i
            rod(room, (x, 0.465, -0.17), (x * 1.15, 0.83, -0.26), 0.0085, ash, sides=6)
        rail = [(x, 0.05 * (1 - (x / 0.21) ** 2)) for x in (0.21 - 0.42 * i / 10 for i in range(11))]
        back = [(x, -z - 0.022) for x, z in rail] + [(x, -z) for x, z in reversed(rail)]
        room.slab(back, 0.09, (0, 0.82, -0.23), flat, bevel=0.006, tilt=-12)


def table(room):
    x, y, z = TABLE
    pine = room.wood('#deae74', '#b07c48', along='x', plank=0.11, rough=0.42)
    room.lathe(
        [(0, 0), (0.44, 0), (0.455, 0.008), (0.455, 0.022), (0.445, 0.03), (0, 0.03)],
        (x, y - 0.03, z),
        pine,
        sides=48,
        detail=1.4,
    )
    room.lathe([(0.335, 0), (0.335, 0.08)], (x, y - 0.109, z), pine, sides=32)
    for i in range(4):
        s, c = math.sin(QUARTER * (i + 0.5)), math.cos(QUARTER * (i + 0.5))
        rod(
            room,
            (x + 0.33 * s, 0, z + 0.33 * c),
            (x + 0.285 * s, y - 0.095, z + 0.285 * c),
            0.017,
            pine,
            0.027,
            sides=10,
        )
    # Everything on it twice: as it is by daylight, and with the lamp on.
    with room.moving((x, y, z), thing='lamp', when='off'):
        laid(room, lambda mat: mat)
        lining(room, (0, 1.6 - y, 0), lambda mat: mat)
        room.ball(0.054, (0, BULB[1] - y, 0), room.paint('#f3ead6', 0.2, 0.5), sides=20)
    with room.moving((x, y, z), thing='lamp', when='on'):
        bulb, first = (0, BULB[1] - y, 0), len(room.parts)

        def under(mat):
            return lit(room, mat, bulb, 1.1)

        laid(room, under)
        room.lathe([(0.455, 0.022), (0.445, 0.03), (0, 0.03)], (0, -0.03, 0), under(pine), sides=48, detail=1.4)
        room.ball(0.054, bulb, light_only(room, 'lamp', 1.95, lambda n: n.rgb('#ffe6bb')), sides=20)
        lining(room, (0, 1.6 - y, 0), under)
        # Half a millimetre bigger all round. Any more, and the build would take what is under it for hidden.
        for part in room.parts[first:]:
            for point, out in [(point, point.normal.copy()) for point in part.data.vertices]:
                point.co += 0.0005 * out


def laid(room, surface):
    """The cook's notebook, open, with a pencil, a mug of tea and a bowl of pears."""
    paper, leather = written(room, 'recipe'), room.paint('#7a4a2a', 0.6)
    with room.at((-0.13, 0, 0.17), -24):
        room.box(0.31, 0.005, 0.215, (0, 0, 0), surface(leather), bevel=0.002)
        for side in (-1, 1):
            room.box(
                0.146,
                0.012,
                0.203,
                (side * 0.0745, 0.005 + 0.002, 0),
                surface(paper),
                roll=side * -1.6,
                bevel=0.002,
                detail=1.6,
            )
    rod(room, (0.055, 0.005, 0.3), (0.12, 0.005, 0.16), 0.004, surface(room.paint('#d3a02c', 0.4)), sides=6)
    glaze = surface(room.paint('#7f9ba3', 0.25, 0.5))
    with room.at((-0.24, 0, -0.12), 40):
        room.lathe(
            [(0.032, 0), (0.038, 0.006), (0.04, 0.085), (0.036, 0.085), (0.034, 0.07)], (0, 0, 0), glaze, sides=20
        )
        room.lathe([(0.0345, 0), (0, 0.0005)], (0, 0.07, 0), surface(room.paint('#8a4a1c', 0.08, 1)), sides=20)
        room.tube(
            [(0.037, 0.068, 0), (0.064, 0.066, 0), (0.062, 0.026, 0), (0.037, 0.02, 0)],
            0.0055,
            glaze,
            bend=0.018,
            sides=6,
        )
    with room.at((0.14, 0, -0.12)):
        bowl = [
            (0.055, 0), (0.06, 0.01), (0.125, 0.055), (0.14, 0.08), (0.134, 0.081), (0.11, 0.053), (0.06, 0.018),
            (0, 0.016),
        ]
        room.lathe(bowl, (0, 0, 0), surface(old_wood(room, 'x')), sides=28)
        for i, (color, other) in enumerate(
            (('#b9b23e', '#9ba336'), ('#c7b84a', '#b98a35'), ('#a3b03c', '#8d9a30'), ('#c9ae42', '#b27a2f'))
        ):
            a = 1.6 * i + 0.5
            k = 0.058 if i < 3 else 0.0
            skin = surface(room.mottled(color, other, scale=22, rough=0.4, coat=0.2))
            shape = [(0, 0), (0.022, 0.004), (0.036, 0.028), (0.032, 0.052), (0.018, 0.074), (0.011, 0.086), (0, 0.09)]
            room.lathe(
                shape,
                (k * math.cos(a), 0.03 if i < 3 else 0.075, k * math.sin(a)),
                skin,
                sides=14,
                turn=57 * i,
                tilt=(24, 38, 30, 62)[i],
            )


# The outline of the lamp's shade, from its rim up.
SHADE = (
    (0.17, 0), (0.166, 0.025), (0.152, 0.06), (0.118, 0.1), (0.06, 0.135), (0.032, 0.148), (0.03, 0.19), (0.012, 0.2)
)


def lining(room, at, surface):
    """The inside of the lamp's shade."""
    room.lathe([(r - 0.003, h) for r, h in SHADE[4::-1]], at, surface(room.paint('#f7eeda', 0.3)), sides=36)


def pendant(room):
    x, _, z = BULB
    outside = room.paint('#cb9330', 0.25, 0.5)
    room.lathe(SHADE, (x, 1.6, z), outside, sides=36, detail=1.3)
    room.ring(0.1685, 0.0035, (x, 1.601, z), outside, sides=36, thick=6)
    rod(room, (x, 1.79, z), (x, HIGH, z), 0.004, room.paint('#2a2622', 0.8), sides=6)
    room.lathe([(0.05, 0), (0.05, 0.02), (0.02, 0.03)], (x, HIGH - 0.03, z), outside, sides=20)
    # The cord to pull.
    rod(room, (x - 0.1, 1.435, z - 0.11), (x - 0.1, 1.66, z - 0.11), 0.0016, room.paint('#d8c9a4', 0.8), sides=5)
    room.ball(0.013, (x - 0.1, 1.43, z - 0.11), oak(room, 'y'), sides=12, squash=1.3)


def cup(room, at, r, mat, turn=0):
    with room.at(at, turn):
        room.lathe(
            [(r * 0.6, 0), (r * 0.75, 0.006), (r, r * 1.2), (r * 0.9, r * 1.2), (r * 0.65, 0.012), (0, 0.011)],
            (0, 0, 0),
            mat,
            sides=16,
        )
        room.tube(
            [(r * 0.95, r, 0), (r * 1.5, r * 0.95, 0), (r * 1.4, r * 0.4, 0), (r * 0.85, r * 0.35, 0)],
            0.0045,
            mat,
            bend=0.014,
            sides=6,
        )


def dresser(room):
    """Plates, cups and the radio, against the left wall. Along it, +X is toward the garden."""
    paint, pine, pick = sage(room), oak(room), room.random.uniform
    with room.at((LEFT + 0.018, 0, DRESSER), 90):
        room.box(1.3, 0.06, 0.36, (0, 0, 0.19), room.paint('#3f463a', 0.7))
        room.box(1.36, 0.8, 0.4, (0, 0.06, 0.2), paint, bevel=0.004)
        room.box(1.42, 0.032, 0.45, (0, 0.86, 0.225), pine, bevel=0.006, detail=1.3)
        for x in (-0.34, 0.34):
            front(room, 0.64, 0.15, (x, 0.69, 0.4), 'cup')
            front(room, 0.64, 0.58, (x, 0.085, 0.4), 'knob', 1 if x < 0 else -1)
        for x in (-0.67, 0.67):
            room.box(0.026, 1.04, 0.2, (x, 0.892, 0.1), paint, bevel=0.004)
        for y in (1.3, 1.62):
            room.box(1.314, 0.024, 0.19, (0, y, 0.1), pine, bevel=0.004)
        room.box(1.42, 0.03, 0.24, (0, 1.932, 0.115), paint, bevel=0.005)
        for i in range(12):
            room.box(0.109, 1.04, 0.01, (-0.605 + 0.11 * i, 0.892, 0.006), paint, bevel=0.005, detail=0.7)
        big, blue = china(room, 'big plate', '#5b7c9a', 0.13), china(room, 'side plate', '#c08a2e', 0.1)
        for i in range(4):
            room.lathe(
                [(0.07, 0), (0.076, 0.004), (0.13, 0.018), (0.13, 0.022), (0.08, 0.009), (0, 0.008)],
                (-0.5 + 0.29 * i, 1.452, 0.045),
                big,
                sides=26,
                tilt=78,
            )
        for i in range(3):
            room.lathe(
                [(0.055, 0), (0.06, 0.004), (0.1, 0.014), (0.1, 0.018), (0.062, 0.008), (0, 0.007)],
                (0.02 + 0.235 * i, 1.742, 0.04),
                blue,
                sides=24,
                tilt=78,
            )
        for i, color in enumerate(('#7f9ba3', '#d9a441', '#efe7d6', '#8b9c74', '#efe7d6', '#7f9ba3')):
            with room.at((-0.55 + 0.21 * i, 1.29, 0.165), pick(-25, 25)):
                room.tube(
                    [(0, 0.012, 0), (0, -0.012, 0), (0, -0.02, 0.012), (0, -0.01, 0.02)], 0.0022, brass(room), sides=5
                )
                cup(room, (0.005, -0.095, 0.01), 0.036, room.paint(color, 0.25, 0.4), 90)
        for x, r in ((-0.5, 0.075), (-0.28, 0.085)):
            for k in range(3):
                shape = [
                    (r * 0.5, 0),
                    (r * 0.55, 0.008),
                    (r * 0.95, 0.05),
                    (r, 0.062),
                    (r * 0.94, 0.062),
                    (r * 0.5, 0.013),
                    (0, 0.012),
                ]
                room.lathe(
                    shape,
                    (x, 1.644 + 0.019 * k, 0.1),
                    room.paint(('#efe7d6', '#8b9c74', '#7f9ba3')[k], 0.25, 0.4),
                    sides=22,
                )
        teapot(room, (-0.18, 0.892, 0.2), 200)
        for i, (r, h) in enumerate(((0.075, 0.2), (0.06, 0.15), (0.05, 0.11))):
            tin = room.paint(('#5f7d79', '#d9c9a3', '#b9763a')[i], 0.35, 0.3)
            room.lathe(
                [
                    (r, 0),
                    (r, h * 0.82),
                    (r * 1.03, h * 0.82),
                    (r * 1.03, h),
                    (r * 0.3, h + 0.006),
                    (r * 0.2, h + 0.022),
                    (0, h + 0.024),
                ],
                (-0.58 + 0.15 * i, 0.892, 0.13),
                tin,
                sides=22,
            )
        room.lathe(
            [(0.13, 0), (0.15, 0.02), (0.17, 0.13), (0.176, 0.14), (0.16, 0.14), (0.14, 0.02), (0, 0.02)],
            (-0.38, 1.962, 0.12),
            wicker(room, '#c69a5c', '#7a5429'),
            sides=24,
        )
        bottle(room, (0.2, 1.962, 0.12), 0.05, 0.3, room.paint('#4d6b52', 0.1, 1))
        bottle(room, (0.36, 1.962, 0.1), 0.042, 0.24, room.paint('#8a5a2a', 0.1, 1))
        radio(room, (0.36, 0.892, 0.24), -16)


def teapot(room, at, turn):
    glaze = room.paint('#efe7d6', 0.2, 0.5)
    with room.at(at, turn):
        body = [
            (0.045, 0), (0.05, 0.006), (0.078, 0.045), (0.074, 0.085), (0.046, 0.112), (0.044, 0.117), (0.014, 0.128),
            (0.01, 0.136), (0.014, 0.144), (0, 0.15),
        ]
        room.lathe(body, (0, 0, 0), glaze, sides=26)
        room.tube(
            [(-0.066, 0.09, 0), (-0.115, 0.095, 0), (-0.11, 0.03, 0), (-0.07, 0.03, 0)],
            0.007,
            glaze,
            bend=0.03,
            sides=6,
        )
        rod(room, (0.06, 0.04, 0), (0.128, 0.108, 0), 0.018, glaze, 0.008)


def radio(room, at, turn):
    """The dial is there twice, dark and lit."""
    case, cloth = room.wood('#a8683a', '#74421f', rough=0.3, coat=0.5), room.mottled(
        '#cbb489', '#a98f63', scale=260, rough=0.9
    )
    gold = brass(room)
    with room.at(at, turn):
        soft_box(room, 0.32, 0.19, 0.115, 0.028, (0, 0.008, 0), case, steps=4, detail=1.4)
        for x in (-0.12, 0.12):
            room.box(0.03, 0.01, 0.08, (x, 0, 0), iron(room))
        room.slab(
            oblong(0.284, 0.156, 0.016, 3), 0.004, (0, 0.103, 0.0565), room.paint('#e9dcbd', 0.35), tilt=90, detail=1.4
        )
        room.slab(oblong(0.136, 0.128, 0.012, 3), 0.003, (-0.064, 0.103, 0.06), cloth, tilt=90)
        for i in range(7):
            room.box(0.13, 0.004, 0.005, (-0.064, 0.049 + 0.0177 * i, 0.0645), gold)
        room.ring(0.047, 0.004, (0.074, 0.12, 0.0615), gold, sides=28, thick=6, tilt=90)
        for x in (0.045, 0.103):
            room.lathe(
                [(0.013, 0), (0.013, 0.012), (0.011, 0.015), (0, 0.0155)], (x, 0.047, 0.0605), gold, sides=14, tilt=90
            )
        room.tube(
            [(-0.11, 0.194, 0), (-0.11, 0.236, 0), (0.11, 0.236, 0), (0.11, 0.194, 0)],
            0.006,
            room.paint('#5b3a22', 0.6),
            bend=0.03,
        )
        rod(room, (0.135, 0.19, -0.035), (0.245, 0.4, -0.05), 0.0028, room.metal('#c9ccce', 0.2), 0.0016, sides=6)
        spot = (0.074, 0.12, 0.0605)

        def needle(mat):
            rod(room, (0, 0, 0.0035), (0.022, 0.03, 0.0035), 0.0014, mat, 0.0008, sides=4)

        with room.moving(spot, thing='radio', when='off'):
            dark = room.nodes('dial off', lambda n: n.color(dial(n, 0.046, '#b8a981', '#4a3a26', 24, 0.66)), rough=0.3)
            room.cylinder(0.046, 0.002, (0, 0, 0), dark, sides=28, tilt=90, detail=1.6)
            needle(room.paint('#8f2f1d', 0.5))
        with room.moving(spot, thing='radio', when='on'):
            glow = light_only(room, 'dial on', 1.1, lambda n: dial(n, 0.046, '#ffc25e', '#7a3405', 24, 0.66))
            room.cylinder(0.046, 0.002, (0, 0, 0), glow, sides=28, tilt=90, detail=1.6)
            needle(light_only(room, 'needle', 0.9, lambda n: n.rgb('#c0280f')))


def bench(room):
    """A seat against the left wall. The top of its cushion is 0.47 m up."""
    with room.at((LEFT + 0.018, 0, BENCH), 90):
        room.box(1.1, 0.035, 0.44, (0, 0.375, 0.225), old_wood(room, 'x'), bevel=0.006)
        for x in (-0.576, 0.576):
            room.box(0.05, 0.035, 0.44, (x, 0.375, 0.225), old_wood(room, 'z'), bevel=0.006)
        for x in (-0.53, 0.53):
            room.box(0.05, 0.375, 0.4, (x, 0, 0.225), old_wood(room, 'y'), bevel=0.005)
        room.box(1.02, 0.07, 0.03, (0, 0.29, 0.4), old_wood(room, 'x'), bevel=0.004)
        soft_box(
            room,
            1.12,
            0.062,
            0.42,
            0.026,
            (0, 0.409, 0.23),
            linen(room, 'cushion', '#8a9a9f', '#e6dcc3', 0.09, 0.12),
            steps=3,
        )
        for x, turn, colors in (
            (-0.42, 14, ('ochre', '#c8963a', '#e4c27a')), (0.43, -10, ('stripe', '#e6dcc3', '#6f8794'))
        ):
            with room.at((x, 0.45, 0.12), turn):
                soft_box(room, 0.36, 0.34, 0.12, 0.055, (0, 0, 0), linen(room, *colors, 0.06, 0.25), steps=3, tilt=-14)
        soft_box(room, 0.34, 0.24, 0.26, 0.02, (0.25, 0.0, 0.2), wicker(room, '#b98d55', '#6f4c26', 0.02), steps=2)
        room.box(1.1, 0.07, 0.02, (0, 1.6, 0.0), oak(room), bevel=0.004)
        for i in range(5):
            rod(room, (-0.44 + 0.22 * i, 1.635, 0.005), (-0.44 + 0.22 * i, 1.645, 0.075), 0.008, oak(room, 'z'), 0.01)
        straw = wicker(room, '#dcbc7c', '#a9823f', 0.012)
        with room.at((-0.22, 1.5, 0.04)):
            room.lathe(
                [(0.19, 0), (0.192, 0.006), (0.095, 0.012), (0.09, 0.07), (0.075, 0.1), (0, 0.11)],
                (0, 0, 0),
                straw,
                sides=28,
                tilt=82,
            )
            room.lathe(
                [(0.0965, 0), (0.0945, 0.026)], (0, 0.0015, 0.0125), room.paint('#54708a', 0.8), sides=28, tilt=82
            )
        cloth = linen(room, 'bag', '#d8c79f', '#54708a', 0.2, 0.08)
        with room.at((0.44, 0, 0.045)):
            room.tube(
                [(-0.1, 1.28, 0), (-0.02, 1.62, 0.01), (0.02, 1.62, 0.01), (0.1, 1.28, 0)],
                0.006,
                cloth,
                bend=0.03,
                sides=6,
            )
            drape(
                room,
                0.3,
                [(1.29 - 0.05 * k, 0.012 * math.sin(k / 7 * math.pi)) for k in range(8)],
                cloth,
                2,
                0.02,
                0.03,
            )


def sideboard(room):
    """Low and against the right wall, with books, a plant and three pictures over it. Along it, +X is away from the
    garden."""
    pick, paint = room.random.uniform, room.mottled('#6d8a85', '#5b7872', scale=3, amount=0.8, rough=0.5)
    with room.at((RIGHT - 0.018, 0, 1.55), -90):
        room.box(1.0, 0.07, 0.3, (0, 0, 0.17), room.paint('#33403d', 0.7))
        room.box(1.04, 0.7, 0.36, (0, 0.07, 0.18), paint, bevel=0.005)
        room.box(1.1, 0.03, 0.4, (0, 0.77, 0.2), oak(room), bevel=0.006)
        joints = [(-0.52, -0.5), (-0.18, -0.16), (0.16, 0.18), (0.5, 0.52)]
        strips(room, joints, ((0.07, 0.125), (0.715, 0.77)), 0.36, paint)
        for i in range(3):
            room.box(0.325, 0.6, 0.018, (-0.34 + 0.34 * i, 0.12, 0.369), paint, bevel=0.006)
            room.ball(0.013, (-0.21 + 0.3 * i, 0.5, 0.388), brass(room), sides=10)
        x = -0.47
        for i in range(11):
            w, h, d = pick(0.018, 0.042), pick(0.17, 0.245), pick(0.13, 0.17)
            color = ('#a5552f', '#d9c9a3', '#54708a', '#8b9c74', '#c8963a', '#6a4a35', '#e5dabf', '#3f5a55')[i % 8]
            book(room, (x + w / 2, 0.8, 0.13), w, h, d, color, 0 if i < 10 else -9)
            x += w + 0.0015
        flowerpot(room, (0.36, 0.8, 0.2), 0.085, 0.15)
        fern = []
        for i in range(24):
            a = 2.4 * i
            foot = (0.36 + 0.02 * math.cos(a), 0.93, 0.2 + 0.02 * math.sin(a))
            fern.append((foot, (math.cos(a) * 0.9, pick(0.5, 1.4), math.sin(a) * 0.9), pick(0.2, 0.32)))
        leaves(room, fern, leaf(room, '#4f7d45', '#8fbb58'), FROND, 0.5, ribbed=True)
        for i, draw in enumerate((lemon_print, pear_print, carrot_print)):
            with room.at((-0.36 + 0.36 * i, 1.32 + 0.012 * (i % 2), 0)):
                for w, h, dx, dy in (
                    (0.28, 0.02, 0, 0), (0.28, 0.02, 0, 0.34), (0.02, 0.32, -0.13, 0.02), (0.02, 0.32, 0.13, 0.02)
                ):
                    room.box(w, h, 0.022, (dx, dy, 0.011), oak(room), bevel=0.0045)
                room.box(0.25, 0.33, 0.006, (0, 0.015, 0.006), room.paint('#f0e7d2', 0.85))
                draw(room)


def lemon_print(room):
    oval = [(0.062 * math.cos(a), 0.045 * math.sin(a)) for a in (2 * math.pi * i / 20 for i in range(20))]
    room.slab(oval[::-1], 0.001, (0, 0.18, 0.009), room.paint('#dcae2c', 0.9), tilt=90)
    leaves(room, [((-0.05, 0.2, 0.0115), (-0.5, 0.9, 0), 0.075)], room.paint('#5d7a3b', 0.9), BASIL, 1)


def pear_print(room):
    pear = [(0, 0.115), (0.016, 0.105), (0.026, 0.06), (0.05, 0.005), (0.046, -0.035), (0.02, -0.055), (0, -0.057)]
    outline = pear + [(-x, y) for x, y in pear[-2:0:-1]]
    room.slab([(x, -y) for x, y in outline][::-1], 0.001, (0, 0.16, 0.009), room.paint('#a3a63c', 0.9), tilt=90)
    rod(room, (0, 0.273, 0.011), (0.012, 0.305, 0.011), 0.003, room.paint('#6b4a2a', 0.9), sides=5)


def carrot_print(room):
    outline = [(-0.022, 0.05), (0.022, 0.05), (0.018, 0.0), (0.004, -0.09), (-0.004, -0.09), (-0.018, 0.0)]
    room.slab([(x, -y) for x, y in outline], 0.001, (0, 0.165, 0.009), room.paint('#cf7428', 0.9), tilt=90)
    tuft = [((0, 0.215, 0.0105), (x, 1, 0), 0.085) for x in (-0.6, -0.2, 0.2, 0.6)]
    leaves(room, tuft, room.paint('#5d7a3b', 0.9), BASIL, 0.5)


def book(room, at, w, h, d, color, lean=0):
    with room.at(at):
        cover = room.paint(color, 0.7)
        room.box(w - 0.005, h, d - 0.004, (0, 0, -0.002), room.paint('#eadfc3', 0.9), roll=lean)
        for dx in (-1, 1):
            room.box(0.0025, h, d - 0.004, (dx * (w / 2 - 0.00125), 0, -0.002), cover, roll=lean)
        room.box(w, h, 0.004, (0, 0, d / 2 - 0.002), cover, roll=lean)


def hall_door(room):
    """The way in, behind the visitor."""
    cream_paint, trim = room.paint('#d9cfb6', 0.45), room.paint('#dccfb3', 0.5)
    with room.at((1.73, 0, FRONT), 180):
        for x in (-0.46, 0.46):
            room.box(0.08, 2.08, 0.034, (x, 0, 0.017), trim, bevel=0.006, detail=0.6)
        room.box(1.02, 0.09, 0.04, (0, 2.04, 0.02), trim, bevel=0.006, detail=0.6)
        room.box(0.84, 2.04, 0.014, (0, 0, 0.007), cream_paint, detail=0.6)
        for w, h, x, y in (
            (0.1, 2.02, -0.37, 0.005), (0.1, 2.02, 0.37, 0.005), (0.1, 0.715, 0, 0.205), (0.1, 0.84, 0, 1.06),
            (0.64, 0.2, 0, 0.005), (0.64, 0.14, 0, 0.92), (0.64, 0.12, 0, 1.9),
        ):
            room.box(w, h, 0.03, (x, y, 0.015), cream_paint, bevel=0.005, detail=0.6)
        room.lathe(
            [(0.026, 0), (0.026, 0.004), (0.01, 0.008), (0.01, 0.035), (0.027, 0.045), (0.024, 0.066), (0, 0.072)],
            (0.36, 0.99, 0.03),
            brass(room),
            sides=16,
            tilt=90,
        )
        room.box(0.075, 0.12, 0.01, (0.66, 1.1, 0.005), white(room), bevel=0.003)
        room.box(0.014, 0.026, 0.012, (0.66, 1.147, 0.012), white(room), bevel=0.002, tilt=10)
        with room.at((-0.72, 0, 0.12)):
            rod(room, (0, 0.24, 0.05), (0, 1.38, -0.095), 0.011, beech(room), sides=8)
            soft_box(room, 0.26, 0.05, 0.05, 0.014, (0, 0.2, 0.055), old_wood(room, 'x'), steps=2, tilt=7)
            loft(
                room,
                [
                    [(px * w, y, pz * d + z) for px, pz in oblong(1, 1, 0.2, 2)]
                    for y, w, d, z in ((0, 0.3, 0.075, 0.085), (0.21, 0.24, 0.04, 0.058))
                ],
                (0, 0, 0),
                room.wood('#d3b069', '#a8823f', along='y', scale=6),
            )
    with room.at((-0.1, 0, FRONT), 180):
        room.box(0.95, 0.006, 0.58, (-1.83, 0, 0.42), linen(room, 'mat', '#b98f55', '#5f7d79', 0.12, 0.34), bevel=0.002)


def big_plant(room):
    pick, x, z = room.random.uniform, LEFT + 0.36, BENCH + 1.12
    room.lathe(
        [(0.15, 0), (0.2, 0.05), (0.21, 0.3), (0.218, 0.32), (0.19, 0.32), (0.18, 0.27), (0, 0.27)],
        (x, 0, z),
        wicker(room, '#c69a5c', '#7a5429', 0.024),
        sides=26,
    )
    places = []
    for i in range(7):
        a, tall = 0.9 * i, pick(0.7, 1.25)
        tip = (x + 0.16 * math.cos(a), 0.27 + tall, z + 0.16 * math.sin(a))
        rod(
            room,
            (x + 0.03 * math.cos(a), 0.26, z + 0.03 * math.sin(a)),
            tip,
            0.009,
            room.paint('#6a7440', 0.6),
            0.005,
            sides=6,
        )
        for k in range(5):
            t = 0.45 + 0.14 * k
            spot = (x + (0.03 + 0.13 * t) * math.cos(a), 0.26 + tall * t, z + (0.03 + 0.13 * t) * math.sin(a))
            b = a + 2.4 * k
            places.append((spot, (0.75 * math.cos(b), 0.6, 0.75 * math.sin(b)), pick(0.2, 0.29)))
    leaves(room, places, leaf(room, '#3f6b3f', '#7fae52'), FROND, 1.0, ribbed=True)


def larder(room):
    """A tall pine cupboard in the corner, beside the window behind the visitor."""
    pine = room.wood('#c99a5e', '#98683a', along='y', plank=0.14, rough=0.6)
    with room.at((LEFT + 0.018, 0, FRONT - 0.36), 90):
        room.box(0.58, 0.08, 0.42, (0, 0, 0.22), old_wood(room, 'x'), detail=0.5)
        room.box(0.62, 1.78, 0.45, (0, 0.08, 0.225), pine, bevel=0.005, detail=0.6)
        room.box(0.69, 0.035, 0.49, (0, 1.86, 0.245), pine, bevel=0.008, detail=0.6)
        front(room, 0.58, 1.1, (0, 0.72, 0.45), 'knob', 1, pine)
        front(room, 0.58, 0.58, (0, 0.115, 0.45), 'knob', 1, pine)
        soft_box(room, 0.34, 0.2, 0.28, 0.03, (-0.12, 1.895, 0.24), wicker(room, '#b98d55', '#6f4c26', 0.02), steps=2)
        enamel, rim = white(room), room.paint('#54708a', 0.25, 0.5)
        room.lathe(
            [(0.07, 0), (0.085, 0.012), (0.085, 0.15), (0.06, 0.19), (0.058, 0.23)],
            (0.2, 1.895, 0.24),
            enamel,
            sides=22,
        )
        room.lathe(
            [(0.06, 0), (0.066, 0.004), (0.066, 0.016), (0.02, 0.03), (0.02, 0.045), (0, 0.047)],
            (0.2, 2.123, 0.24),
            rim,
            sides=22,
        )


def coats(room):
    """What hangs by the door to the hall."""
    with room.at((RIGHT - 0.003, 0, 3.05), -90):
        room.box(0.72, 0.075, 0.02, (0, 1.62, 0.01), oak(room), bevel=0.004, detail=0.6)
        for x in (-0.27, -0.09, 0.09, 0.27):
            rod(room, (x, 1.655, 0.015), (x, 1.668, 0.085), 0.008, oak(room, 'z'), 0.01)
        wax = room.mottled('#c2903a', '#a87728', scale=4, rough=0.35, coat=0.2)
        shape = ((1.67, 0.05, 0.03, 0.075), (1.6, 0.14, 0.09, 0.07), (1.54, 0.38, 0.1, 0.07), (1.3, 0.39, 0.12, 0.075))
        shape += ((1.0, 0.42, 0.14, 0.08), (0.72, 0.48, 0.15, 0.09), (0.715, 0.45, 0.12, 0.09))
        loft(
            room,
            [[(-0.17 + px * w, y, z + pz * d) for px, pz in oblong(1, 1, 0.45, 3)] for y, w, d, z in shape[::-1]],
            (0, 0, 0),
            wax,
        )
        for side in (-1, 1):
            rod(room, (-0.17 + 0.165 * side, 1.5, 0.075), (-0.17 + 0.222 * side, 0.98, 0.1), 0.048, wax, 0.05, sides=10)
        room.tube(
            [(0.18, 1.5, 0.07), (0.18, 1.7, 0.07), (0.245, 1.7, 0.07), (0.245, 1.63, 0.07)],
            0.008,
            old_wood(room, 'y'),
            bend=0.04,
            sides=6,
        )
        ribs = [(0.006, 0), (0.012, 0.02), (0.034, 0.5), (0.024, 0.6), (0.01, 0.64)]
        room.lathe(ribs, (0.18, 0.88, 0.07), room.paint('#3d5a63', 0.6), sides=12)


def bundles(room):
    """Oregano, lavender and a string of chillies, drying on the beam at the left."""
    pick, twine, y = room.random.uniform, room.paint('#b59a62', 0.9), HIGH - 0.145
    for z, color, through in ((-1.34, '#94a06a', '#bcc27c'), (-1.1, '#a497b8', '#bdb0cc')):
        rod(room, (-1.8, y + 0.002, z), (-1.8, y - 0.09, z), 0.0025, twine, sides=5)
        stems = []
        for _ in range(26):
            way = (pick(-0.26, 0.26), -1, pick(-0.26, 0.26))
            stems.append(((-1.8 + pick(-0.01, 0.01), y - 0.08, z + pick(-0.01, 0.01)), way, pick(0.17, 0.26)))
        leaves(room, stems, leaf(room, color, through, 0.3), BLADE, 0.07)
        room.lathe([(0.018, 0), (0.015, 0.018)], (-1.8, y - 0.115, z), twine, sides=10)
    rod(room, (-1.8, y + 0.002, -0.86), (-1.8, y - 0.3, -0.86), 0.0025, twine, sides=5)
    red = room.mottled('#b3341c', '#8e2412', scale=12, rough=0.2, coat=0.6)
    for i in range(16):
        a, h = 2.4 * i, y - 0.05 - 0.016 * i
        s, c = math.sin(a), math.cos(a)
        room.lathe(
            [(0.005, 0), (0.008, 0.01), (0.006, 0.05), (0, 0.075)],
            (-1.8 + 0.008 * s, h, -0.86 + 0.008 * c),
            red,
            sides=6,
            turn=math.degrees(a),
            tilt=pick(125, 145),
        )


def platters(room):
    """Woven trays on the wall behind the table."""
    for z, y, r in ((-0.86, 1.72, 0.21), (-0.42, 1.93, 0.15), (-0.36, 1.5, 0.18)):
        straw = wicker(room, '#d5b071', '#a37a3e', 0.014) if r < 0.2 else wicker(room, '#c79b5e', '#8d6432', 0.014)
        dish = [(r * 0.62, 0), (r * 0.97, 0.024), (r, 0.032), (r * 0.95, 0.034), (r * 0.6, 0.012), (0, 0.011)]
        with room.at((RIGHT - 0.003, y, z), -90):
            room.lathe(dish, (0, 0, 0), straw, sides=30, tilt=90)


def blackboard(room):
    """What there is for supper, on the wall behind the visitor."""
    with room.at((0.42, 1.06, FRONT), 180):
        for w, h, x, y in (
            (0.7, 0.035, 0, 0), (0.7, 0.035, 0, 0.885), (0.035, 0.85, -0.3325, 0.035), (0.035, 0.85, 0.3325, 0.035)
        ):
            room.box(w, h, 0.026, (x, y, 0.013), oak(room), bevel=0.004)
        room.box(0.64, 0.86, 0.01, (0, 0.03, 0.007), room.mottled('#2f3a36', '#3e4a45', scale=5, amount=0.9, rough=0.9))
        room.box(0.4, 0.018, 0.05, (0, -0.012, 0.03), oak(room), bevel=0.004)
        chalk = room.paint('#e9e4d4', 0.95)
        room.cylinder(0.005, 0.06, (0.06, 0.012, 0.036), chalk, sides=8, roll=90)
        for text, size, y in (
            ('TONIGHT', 0.05, 0.75), ('bean soup', 0.062, 0.6), ('warm bread', 0.062, 0.48), ('pears', 0.062, 0.36)
        ):
            room.letters(text, size, (0, y, 0.0125), chalk, depth=0.0012)
        room.box(0.42, 0.006, 0.0012, (0, 0.71, 0.0122), chalk, roll=0.6)
        star = [((0, 0.2, 0.0135), (math.cos(a), math.sin(a), 0), 0.085) for a in (0.45 + 0.75 * k for k in range(4))]
        leaves(room, star, room.paint('#b9cf9a', 0.95), BASIL, 0.5)


def pumpkin(room, at, r, color, other):
    """A squash with ribs."""
    skin, ribs = room.mottled(color, other, scale=10, rough=0.45, coat=0.2), 9
    rings = []
    for k in range(11):
        a = math.pi * (0.04 + 0.92 * k / 10)
        flat, y = math.sin(a) ** 0.8, r * 0.78 * (1 - math.cos(a)) - 0.16 * r * (abs(math.cos(a)) ** 6)
        ring = []
        for i in range(ribs * 4):
            t = 2 * math.pi * i / (ribs * 4)
            wide = r * flat * (1 - 0.11 * (1 - abs(math.sin(ribs * t / 2))))
            ring.append((wide * math.sin(t), y, wide * math.cos(t)))
        rings.append(ring)
    # One more, up to the stem, because the build leaves out the lid under that.
    rings.append([(0.55 * x, y - 0.01 * r, 0.55 * z) for x, y, z in rings[-1]])
    loft(room, rings, at, skin, smooth=70)
    top = (at[0], at[1] + r * 1.36, at[2])
    rod(
        room,
        top,
        (top[0] + 0.012, top[1] + r * 0.42, top[2] + 0.008),
        r * 0.13,
        room.paint('#7b7a48', 0.8),
        r * 0.09,
        sides=6,
    )


def crate(room):
    """What came in from the garden, by the right wall."""
    slat = room.wood('#c9a673', '#9b7746', rough=0.8)
    with room.at((RIGHT - 0.24, 0, 0.42), -86):
        for y in (0.012, 0.1, 0.188):
            for z in (-0.145, 0.145):
                room.box(0.5, 0.07, 0.012, (0, y, z), slat, bevel=0.0035)
            for x in (-0.245, 0.245):
                room.box(0.012, 0.07, 0.278, (x, y, 0), slat, bevel=0.0035)
        for x in (-0.225, 0.225):
            for z in (-0.125, 0.125):
                room.box(0.028, 0.262, 0.028, (x, 0, z), slat)
                # What shows of it between the slats. The build leaves out its long sides, whose middles are hidden.
                for y in (0.07, 0.158):
                    room.box(0.0285, 0.042, 0.0285, (x, y, z), slat)
        room.box(0.478, 0.012, 0.278, (0, 0.012, 0), slat)
        pumpkin(room, (-0.12, 0.1, 0.0), 0.115, '#d07a2a', '#b9611c')
        pumpkin(room, (0.09, 0.13, 0.03), 0.09, '#b9b98a', '#97a071')
        leek = room.nodes(
            'leek',
            lambda n: n.color(three(n, ('#f2efdc', '#cfe0a8', '#5f8a4a'), axes(n, n.where('Generated'))[1])),
            rough=0.45,
        )
        for i in range(3):
            room.cylinder(
                0.014,
                0.34,
                (0.2 - 0.028 * i, 0.03, -0.09),
                leek,
                top=0.017,
                sides=10,
                tilt=(-4, 5, -2)[i],
                roll=(-7, 3, 9)[i],
            )
            fan = [((0.2 - 0.028 * i, 0.35, -0.09), (x, 1, z), 0.16) for x, z in ((-0.5, 0.1), (0.5, 0.2), (0, -0.5))]
            leaves(room, fan, leaf(room, '#5f8a4a', '#9cc063'), BLADE, 0.2)


def keep_lit(room):
    """More of the texture for thin and small parts. A face that is narrower than one of its dots may get no light."""
    for part in room.parts:
        points, faces = [v.co for v in part.data.vertices], part.data.polygons
        across = sorted(f.area / max((points[a] - points[b]).length for a, b in f.edge_keys) for f in faces)
        thin = min([across[len(across) // 3], *(1.4 * edge.width for edge in part.modifiers)])
        fair = min(0.007 / thin, math.sqrt(0.1 / sum(f.area for f in faces)), 4)
        part['detail'] = max(part['detail'], fair)


def build(room):
    room.inside = (-2.6, -1.5, 3.0, 3.75)
    shell(room)
    splashback(room)
    with room.at((WINDOW[0], WINDOW[1], BACK)):
        window(room, WINDOW[2], WINDOW[3])
    with room.at((-1.1, 0.95, FRONT), 180):
        window(room, 1.3, 1.1)
    room.pane(WINDOW[2], WINDOW[3], (WINDOW[0] + WINDOW[2] / 2, WINDOW[1], BACK - 0.17), '#ffe9cc', 0.06)
    doorway(room)
    garden(room)
    light(room)
    cupboards(room)
    sink(room)
    stove(room)
    fridge(room)
    clock(room)
    swan_lamp(room)
    jars(room)
    rail(room)
    board(room)
    by_the_stove(room)
    left_worktop(room)
    herbs(room)
    drying(room)
    pegs(room)
    dresser(room)
    table(room)
    pendant(room)
    chair(room, (1.35, 0, 0.05), -37)
    chair(room, (2.66, 0, -0.95), -62)
    bench(room)
    sideboard(room)
    hall_door(room)
    big_plant(room)
    bundles(room)
    crate(room)
    larder(room)
    coats(room)
    platters(room)
    blackboard(room)
    yard(room)
    keep_lit(room)
