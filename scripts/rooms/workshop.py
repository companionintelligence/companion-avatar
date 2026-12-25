"""Theo's bicycle workshop: an old brick garage with steel windows on the street side, on a bright morning."""

import math
from contextlib import contextmanager

import bmesh
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

LEFT, RIGHT, BACK, FRONT, TOP = -3.4, 3.1, -3.2, 3.7, 3.4
# The brick is painted white up to here.
PAINT = 2.2
# The windows on the street side: where each begins and ends along the wall, their sill and their head.
WINDOWS, SILL, HEAD = ((-2.75, -0.45), (0.1, 2.4)), 0.95, 3.05

WHITE, CREAM, INK, RUBBER = '#e9e6de', '#efe4cb', '#1f2226', '#191a1c'
ORANGE, YELLOW = '#ee6412', '#f2ae1c'
CHROME, BRASS = '#d3d6d9', '#c99a45'
BIRCH, OAK, TAN, WALL = '#d8b27c', '#a87842', '#8a4f28', '#b98a55'

cos = lambda a: math.cos(math.radians(a))
sin = lambda a: math.sin(math.radians(a))


# --- helpers ----------------------------------------------------------------------------------------------------------


@contextmanager
def posed(room, matrix):
    """Places what is inside it by a matrix, for what leans or steers."""
    outer = room.frame
    room.frame = outer @ matrix
    yield
    room.frame = outer


def aimed(room, at, along, face='Z'):
    """Places what is inside it with its own +Y pointing along a direction: bottles, handles, lamp shades."""
    return posed(room, Matrix.Translation(at) @ Vector(along).to_track_quat('Y', face).to_matrix().to_4x4())


def leaning(room, at, degrees):
    """Places what is inside it tipped to one side, about its own z."""
    return posed(room, Matrix.Translation(at) @ Matrix.Rotation(math.radians(degrees), 4, 'Z'))


@contextmanager
def finely(room, times):
    """Gives all that is made inside it more of the texture, or less."""
    first = len(room.parts)
    yield
    for part in room.parts[first:]:
        part['detail'] *= times


def divide(parts, step):
    """Cuts large and long faces into smaller ones.

    The bake asks at a few spots of every face whether anybody can see it, and from how near. A long face with
    something over its middle would be left out, and a wall with a cupboard before it would be a blur.
    """
    for part in parts:
        shape = bmesh.new()
        shape.from_mesh(part.data)
        for axis in range(3):
            along = [v.co[axis] for v in shape.verts]
            low, long = min(along), max(along) - min(along)
            pieces = math.ceil(long / step)
            for i in range(1, pieces):
                spot, across = Vector((0, 0, 0)), Vector((0, 0, 0))
                spot[axis], across[axis] = low + long * i / pieces, 1
                everything = [*shape.verts, *shape.edges, *shape.faces]
                bmesh.ops.bisect_plane(shape, geom=everything, plane_co=spot, plane_no=across)
        shape.to_mesh(part.data)
        shape.free()


def flatten(parts):
    """Cuts bent faces along a diagonal.

    The middle of a bent face lies inside the thing, so the bake would find that nobody can see it.
    """
    for part in parts:
        shape = bmesh.new()
        shape.from_mesh(part.data)
        bmesh.ops.connect_verts_nonplanar(shape, angle_limit=math.radians(0.5), faces=shape.faces[:])
        shape.to_mesh(part.data)
        shape.free()


def widen(room):
    """Gives thin parts more of the texture, so that each side of a cable or a frame has a colour of its own.

    The thinnest, like spokes, would need too much of it. They take their colour from others like them.
    """
    left, back, right, front = room.inside
    for part in room.parts:
        where = part.matrix_world @ (sum((Vector(c) for c in part.bound_box), Vector()) / 8)
        x, y, z = where.x, where.z, -where.y
        off = Vector(
            (max(left - x, x - right, 0) + 0.35, max(y - 1.75, 0.7 - y, 0), max(back - z, z - front, 0) + 0.35)
        )
        near = min(5, max(1.1, off.length))
        sides = []
        for side in part.data.polygons:
            if side.area < 1e-12:
                continue
            corners = [part.data.vertices[i].co for i in side.vertices]
            long = max((a - b).length for a, b in zip(corners, corners[1:] + corners[:1]))
            sides.append((side.area / long * (2 if len(corners) == 3 else 1), side.area))
        fifth, wide = sum(area for _, area in sides) / 5, 0
        for wide, area in sorted(sides):
            fifth -= area
            if fifth <= 0:
                break
        # A metre at one metre's distance gets some 200 texels, and a side needs one and a half.
        wanted = 0.0075 * near / max(wide, 1e-6)
        if wanted < 4:
            part['detail'] = max(part['detail'], wanted)


def uncover(room, parts, least):
    """Cuts faces that are partly covered, where the cover ends, if they are larger than `least` square metres.

    The bake judges a small face by its middle. Whole, the side of a post that carries a bracket would be left out.
    """
    left, back, right, front = room.inside
    points, sides = [], []
    for part in room.parts:
        first = len(points)
        points += [part.matrix_world @ v.co for v in part.data.vertices]
        sides += [[first + i for i in side.vertices] for side in part.data.polygons]
    tree = BVHTree.FromPolygons(points, sides)
    # The same places that the bake looks from, or the two would not agree.
    steps = lambda a, b, n: [a + 0.35 + (b - a - 0.7) * i / (n - 1) for i in range(n)]
    eyes = [
        Vector((x, -z, y))
        for x in steps(left, right, round((right - left) / 0.9))
        for z in steps(back, front, round((front - back) / 0.9))
        for y in (0.7, 1.25, 1.75)
    ]

    def seen(place, side, spot):
        way = (place.to_3x3() @ side.normal).normalized()
        spot = place @ spot + way * 0.0008
        looks = (eye - spot for eye in eyes)
        return any(aim.dot(way) > 0 and not tree.ray_cast(spot, aim.normalized(), aim.length)[0] for aim in looks)

    for part in parts:
        place = part.matrix_world
        shape = bmesh.new()
        shape.from_mesh(part.data)
        waiting = [(side, 0) for side in shape.faces if least < side.calc_area() < 0.004]
        while waiting:
            side, cuts = waiting.pop()
            if cuts == 6 or side.calc_area() < least / 6:
                continue
            middle, corners = side.calc_center_median(), [corner.co.copy() for corner in side.verts]
            toward = lambda *shares: [middle.lerp(corner, t) for t in shares for corner in corners]
            # A little round the middle too, as a bevel moves it.
            hidden = next((spot for spot in (middle, *toward(0.1)) if not seen(place, side, spot)), None)
            clear = [spot for spot in toward(0.92, 0.5) if seen(place, side, spot)] if hidden else []
            if not clear:
                continue
            spot = max(clear, key=lambda spot: (spot - middle).length)
            edges = [b - a for a, b in zip(corners, corners[1:] + corners[:1])]
            across = max(edges, key=lambda edge: abs(edge.normalized().dot(spot - middle)))
            for _ in range(5):
                half = hidden.lerp(spot, 0.5)
                hidden, spot = (hidden, half) if seen(place, side, half) else (half, spot)
            around = [side, *side.edges, *side.verts]
            made = bmesh.ops.bisect_plane(shape, geom=around, plane_co=hidden, plane_no=across)['geom']
            waiting += [(each, cuts + 1) for each in made if isinstance(each, bmesh.types.BMFace)]
        shape.to_mesh(part.data)
        shape.free()


def cutout(room, outline, thick, at, mat, **how):
    """A flat shape standing up, from (x, y) points: tools, cranks, brackets. `at` is on its back."""
    return room.slab([(x, -y) for x, y in outline], thick, at, mat, tilt=90, **how)


def sticks(room, pairs, r, mat, sides=4, **how):
    """Many thin rods as one part: spokes, bolts, bristles."""
    points, faces = [], []
    for a, b in pairs:
        a, b = Vector(a), Vector(b)
        along = (b - a).normalized()
        side = along.orthogonal().normalized()
        up = along.cross(side)
        first = len(points)
        for end in (a, b):
            points += [end + r * (cos(360 * k / sides) * side + sin(360 * k / sides) * up) for k in range(sides)]
        faces += [
            (first + k, first + (k + 1) % sides, first + sides + (k + 1) % sides, first + sides + k)
            for k in range(sides)
        ]
        faces += [tuple(range(first + sides - 1, first - 1, -1)), tuple(range(first + sides, first + 2 * sides))]
    return room.add(room.mesh(points, faces), (0, 0, 0), mat, **how)


def washer(room, inner, outer, thick, at, mat, sides=48, smooth=30, **how):
    """A flat ring standing up, `at` its middle: rims, chainrings. `outer` may be a radius for each step round it."""
    edge = outer if isinstance(outer, list) else [outer] * sides
    n = len(edge)
    points = [
        (r * sin(360 * i / n), r * cos(360 * i / n), z)
        for z in (-thick / 2, thick / 2)
        for i in range(n)
        for r in (inner, edge[i])
    ]
    faces = []
    for i in range(n):
        a, b, c, d = 2 * i, 2 * i + 1, 2 * ((i + 1) % n), 2 * ((i + 1) % n) + 1
        back, front = 0, 2 * n
        faces += [
            (front + a, front + c, front + d, front + b),
            (back + a, back + b, back + d, back + c),
            (back + b, front + b, front + d, back + d),
            (back + a, back + c, front + c, front + a),
        ]
    return room.add(room.outward(room.mesh(points, faces)), at, mat, smooth=smooth, **how)


def loft(room, rings, mat, at=(0, 0, 0), smooth=40, **how):
    """A closed skin over outlines that follow one another, each with as many points: saddles, grips, sacks."""
    n = len(rings[0])
    points = [point for ring in rings for point in ring]
    faces = [
        (k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i)
        for k in range(len(rings) - 1)
        for i in range(n)
    ]
    faces += [tuple(range(n - 1, -1, -1)), tuple(range((len(rings) - 1) * n, len(rings) * n))]
    return room.add(room.outward(room.mesh(points, faces)), at, mat, smooth=smooth, **how)


def teeth(count, root, tip):
    return [r for _ in range(count) for r in (root, tip)]


def bell(room, line, at, out, lining, thick=0.003, **how):
    """A thin shell that opens downward, from the (radius, height) line of its inside, from the rim to the middle."""
    middle = [(r + thick / 2 if r else 0, y + thick / 2) for r, y in line]
    outer = [(r + thick if r else 0, y + thick) for r, y in line]
    middle[0], outer[0] = (line[0][0] + thick / 2, line[0][1]), (line[0][0] + thick, line[0][1])
    room.lathe(line[::-1] + middle, at, lining, **how)
    room.lathe(middle[::-1] + outer, at, out, **how)


def cup(room, line, at, mat, thick=0.003, **how):
    """A thin shell that opens upward, from the (radius, height) line of its outside, from the foot to the rim."""
    (r, y), (_, foot) = line[-1], line[0]
    inner = [(a - thick, b) for a, b in line[1:]]
    inner[-1] = (r - thick, y)
    return room.lathe([(0, foot), *line, *inner[::-1], (line[0][0], foot + thick), (0, foot + thick)], at, mat, **how)


def strip(a, b, wide, end=None, more=0):
    """The outline of a flat bar between two points, with its corners off. `more` widens it all round."""
    a, b = Vector(a), Vector(b)
    along = (b - a).normalized()
    side = Vector((along.y, -along.x))
    w, e = wide / 2 + more, (end or wide) / 2 + more
    a, b, c, d = a - along * more, b + along * more, min(w, 0.4 * w + more), min(e, 0.4 * e + more)
    points = [a - side * (w - c), a + side * (w - c), a + side * w + along * c, b + side * e - along * d]
    points += [b + side * (e - d), b - side * (e - d), b - side * e - along * d, a - side * w + along * c]
    return [(p.x, p.y) for p in points]


def disc(x, y, r, sides=16):
    return [(x + r * cos(360 * i / sides), y + r * sin(360 * i / sides)) for i in range(sides)]


def belt(circles, step):
    """Where a chain runs round some wheels: points `step` apart with their headings.

    Each wheel is (x, y, radius, way), and `way` is -1 where the chain goes round it clockwise.
    """
    n, ways = len(circles), []
    for i, (ax, ay, ar, aw) in enumerate(circles):
        bx, by, br, bw = circles[(i + 1) % n]
        ways.append(math.atan2(by - ay, bx - ax) - math.asin((bw * br - aw * ar) / math.hypot(bx - ax, by - ay)))
    line = []
    for i, (x, y, r, way) in enumerate(circles):
        start, end = ways[i - 1], ways[i]
        turn = way * ((way * (end - start)) % (2 * math.pi))
        for k in range(25):
            a = start + turn * k / 24
            line.append(Vector((x + way * r * math.sin(a), y - way * r * math.cos(a))))
    out, left = [], 0
    for a, b in zip(line, line[1:] + line[:1]):
        long = (b - a).length
        while left <= long and long:
            out.append((a.lerp(b, left / long), math.degrees(math.atan2(b.y - a.y, b.x - a.x))))
            left += step
        left -= long
    return out


# --- surfaces ---------------------------------------------------------------------------------------------------------


def noise(n, scale, detail=4, rough=0.6):
    node = n.add('ShaderNodeTexNoise', Scale=scale, Detail=detail, Roughness=rough)
    n.link(n.where(), node, 'Vector')
    return node.outputs[0]


def dented(n, height, strength, deep):
    """Lets light from the side catch on what stands out."""
    bump = n.add('ShaderNodeBump', Strength=strength, Distance=deep)
    n.link(height, bump, 'Height')
    n.link(bump.outputs[0], n.shader, 'Normal')


def brick(room):
    """Brick, painted white up to a line, long enough ago to have chips in it."""

    def build(n):
        apart = n.add('ShaderNodeSeparateXYZ')
        n.link(n.where(), apart, 0)
        along, up = apart.outputs['X'], apart.outputs['Y']
        long, tall = 0.225, 0.075
        row = n.math('FLOOR', n.math('DIVIDE', up, tall))
        along = n.math('ADD', along, n.math('MULTIPLY', n.math('PINGPONG', row, 1), long / 2))
        which = n.add('ShaderNodeCombineXYZ')
        n.link(n.math('FLOOR', n.math('DIVIDE', along, long)), which, 0)
        n.link(row, which, 1)
        each = n.add('ShaderNodeTexWhiteNoise', noise_dimensions='2D')
        n.link(which.outputs[0], each, 'Vector')
        own = each.outputs['Value']
        face = n.math(
            'MINIMUM',
            n.range(n.math('PINGPONG', along, long / 2), 0.003, 0.009),
            n.range(n.math('PINGPONG', up, tall / 2), 0.003, 0.009),
        )
        fine, cloud = noise(n, 34), noise(n, 1.7)
        clay = n.scale(n.blend('#93503a', '#bd7050', own), n.range(fine, 0.3, 0.7, 0.75, 1.15))
        raw = n.mix(n.rgb('#a99c8c'), clay, face)
        shade = n.math('MULTIPLY', n.range(face, 0, 1, 0.84, 1), n.range(own, 0, 1, 0.95, 1.02))
        shade = n.math('MULTIPLY', shade, n.range(up, 0, 0.7, 0.86, 1))
        white = n.scale(n.blend('#dcd8cd', '#f0ede6', n.range(cloud, 0.35, 0.65)), shade)
        line = n.math('ADD', up, n.math('MULTIPLY', n.math('SUBTRACT', cloud, 0.5), 0.05))
        whole = n.range(noise(n, 9, 6, 0.7), 0.29, 0.31)
        painted = n.math('MULTIPLY', n.range(line, PAINT - 0.003, PAINT + 0.003, 1, 0), whole)
        n.color(n.mix(raw, white, painted))
        dented(n, n.math('ADD', face, n.math('MULTIPLY', fine, 0.35)), 0.55, 0.008)

    return room.nodes('brick', build, WHITE, 0.75)


def concrete(room):
    """The floor of a place that used to hold cars: worn lines, drips of paint, and oil where bicycles are mended."""

    def build(n):
        apart = n.add('ShaderNodeSeparateXYZ')
        n.link(n.where(), apart, 0)
        x, z = apart.outputs['X'], apart.outputs['Z']
        fine, mid, big = noise(n, 26, 6, 0.7), noise(n, 3.2, 6, 0.65), noise(n, 0.9, 3)
        tone = n.blend('#7f7c75', '#aeaaa1', n.range(mid, 0.3, 0.7))
        tone = n.scale(tone, n.math('MULTIPLY', n.range(fine, 0.3, 0.7, 0.86, 1.1), n.range(big, 0.3, 0.7, 0.88, 1.08)))
        worn = n.range(noise(n, 7, 8, 0.75), 0.43, 0.53)

        def lay(under, mask, color, wear=worn):
            return n.mix(under, n.rgb(color), n.math('MULTIPLY', mask, wear))

        def line(at, axis, a, b, wide=0.045):
            other = z if axis is x else x
            within = n.math('MULTIPLY', n.range(other, a, a + 0.004), n.range(other, b - 0.004, b, 1, 0))
            off = n.math('ABSOLUTE', n.math('SUBTRACT', axis, at))
            return n.math('MULTIPLY', n.range(off, wide - 0.003, wide + 0.003, 1, 0), within)

        tone = lay(tone, line(-0.42, x, -3.2, 2.1), '#d9d5cb')
        tone = lay(tone, line(2.35, x, -2.4, 2.1), '#d9d5cb')
        box = n.math(
            'MAXIMUM',
            n.math('SUBTRACT', n.math('ABSOLUTE', n.math('SUBTRACT', x, -1.72)), 1.0),
            n.math('SUBTRACT', n.math('ABSOLUTE', n.math('SUBTRACT', z, -1.45)), 0.72),
        )
        tone = lay(tone, n.range(n.math('ABSOLUTE', box), 0.032, 0.038, 1, 0), '#e0a01c')
        for scale, size, colors in ((3.1, 0.11, ('#d8d3c6', '#d9601f')), (8.3, 0.12, ('#e8e4da', '#dc9a1d'))):
            cells = n.add('ShaderNodeTexVoronoi', Scale=scale)
            n.link(n.where(), cells, 'Vector')
            own = n.add('ShaderNodeSeparateColor')
            n.link(cells.outputs['Color'], own, 0)
            rare = n.range(own.outputs[0], 0.80, 0.81)
            drop = n.range(
                n.math('ADD', cells.outputs['Distance'], n.math('MULTIPLY', fine, 0.12)), size, size + 0.02, 1, 0
            )
            tone = n.mix(tone, n.blend(*colors, n.range(own.outputs[1], 0.5, 0.51)), n.math('MULTIPLY', rare, drop))

        def away(cx, cz):
            squares = [n.math('POWER', n.math('SUBTRACT', *pair), 2) for pair in ((x, cx), (z, cz))]
            return n.math('SQRT', n.math('ADD', *squares))

        # Where tyres have turned on it.
        rubbed = n.range(noise(n, 5, 6, 0.7), 0.4, 0.62)
        for cx, cz, r in ((-2.6, 2.4, 2.9), (-2.45, 2.55, 2.75), (3.4, 1.9, 2.6), (0.4, 4.6, 3.4)):
            track = n.range(n.math('ABSOLUTE', n.math('SUBTRACT', away(cx, cz), r)), 0.006, 0.02, 1, 0)
            tone = n.scale(tone, n.range(n.math('MULTIPLY', track, rubbed), 0, 1, 1, 0.62))
        from_stand = away(-1.8, -1.4)
        oil = n.math('MULTIPLY', n.range(from_stand, 0.2, 1.1, 1, 0), n.range(noise(n, 4.4, 5), 0.47, 0.6))
        tone = n.scale(tone, n.range(oil, 0, 1, 1, 0.55))
        cut = n.math(
            'MINIMUM',
            n.range(n.math('PINGPONG', n.math('ADD', x, 4.75), 1.65), 0.003, 0.006),
            n.range(n.math('PINGPONG', n.math('ADD', z, 4.05), 1.75), 0.003, 0.006),
        )
        n.color(n.scale(tone, n.range(cut, 0, 1, 0.35, 1)))
        n.link(n.range(mid, 0.3, 0.7, 0.38, 0.62), n.shader, 'Roughness')
        dented(n, n.math('ADD', cut, n.math('MULTIPLY', fine, 0.2)), 0.25, 0.004)

    return room.nodes('concrete', build, '#8b8880', 0.5)


def backdrop(room, key, color):
    """Seen, but no light falls from it and it stops none: the sky, and whatever would stand in the way of the sun."""

    def build(n):
        n.shader.inputs['Base Color'].default_value = (0, 0, 0, 1)
        n.shader.inputs['Specular IOR Level'].default_value = 0
        n.link(color(n), n.shader, 'Emission Color')
        n.shader.inputs['Emission Strength'].default_value = 1
        path = n.add('ShaderNodeLightPath')
        clear, mix = n.add('ShaderNodeBsdfTransparent'), n.add('ShaderNodeMixShader')
        n.link(path.outputs['Is Camera Ray'], mix, 0)
        n.link(clear.outputs[0], mix, 1)
        n.link(n.shader.outputs[0], mix, 2)
        n.link(mix.outputs[0], n.tree.nodes['Material Output'], 'Surface')

    return room.nodes(key, build, '#000000', 1)


def bright(room, color=CHROME, rough=0.2):
    """Polished metal that keeps some colour of its own, since much of the room it would mirror is in shade."""

    def build(n):
        n.shader.inputs['Metallic'].default_value = 0.55

    return room.nodes(('bright', color, rough), build, color, rough)


def birch(room, along='x'):
    return room.wood(BIRCH, '#bd9058', along=along, scale=0.55, rough=0.5)


def plies(room):
    """The cut edge of plywood."""

    def build(n):
        apart = n.add('ShaderNodeSeparateXYZ')
        n.link(n.where(), apart, 0)
        n.color(n.blend('#d9b27a', '#8f6233', n.range(n.math('PINGPONG', apart.outputs['Y'], 0.004), 0.0015, 0.0025)))

    return room.nodes('plies', build, BIRCH, 0.6)


# --- the room ---------------------------------------------------------------------------------------------------------


def shell(room):
    wall = brick(room)
    outline = [(LEFT, FRONT), (RIGHT, FRONT), (RIGHT, BACK), (LEFT, BACK)]
    room.floor(outline, (0, 0, 0), concrete(room))
    boards = room.wood('#dedad0', '#c9c4b8', along='x', plank=0.16, scale=0.5, rough=0.7)
    room.floor(outline, (0, TOP, 0), boards, up=False, detail=0.6)
    room.wall((LEFT, BACK), (RIGHT, BACK), TOP, wall)
    room.wall((LEFT, FRONT), (LEFT, BACK), TOP, wall, detail=0.9)
    holes = [(a - BACK, SILL, b - a, HEAD - SILL) for a, b in WINDOWS]
    room.wall((RIGHT, BACK), (RIGHT, FRONT), TOP, wall, holes=holes, thick=0.34)
    room.wall((RIGHT, FRONT), (LEFT, FRONT), TOP, wall, detail=0.7)
    black = room.paint(INK, 0.45)
    for x, z, w, d in (
        ((LEFT + RIGHT) / 2, BACK + 0.012, RIGHT - LEFT, 0.024),
        (LEFT + 0.012, (BACK + FRONT) / 2, 0.024, FRONT - BACK),
        (RIGHT - 0.012, (BACK + FRONT) / 2, 0.024, FRONT - BACK),
        ((LEFT + RIGHT) / 2, FRONT - 0.012, RIGHT - LEFT, 0.024),
    ):
        room.box(w, 0.14, d, (x, 0, z), black, bevel=0.004)
    for z in (-2.0, 0.35, 2.6):
        beam(room, z)


def beam(room, z):
    """A steel beam under the ceiling, from wall to wall."""
    half, web, tall, flange = 0.075, 0.006, 0.2, 0.014
    outline = [
        (-half, 0),
        (half, 0),
        (half, flange),
        (web, flange),
        (web, tall - flange),
        (half, tall - flange),
        (half, tall),
        (-half, tall),
        (-half, tall - flange),
        (-web, tall - flange),
        (-web, flange),
        (-half, flange),
    ]
    rings = [[(x, TOP - tall + y, z + dz) for dz, y in outline] for x in (LEFT, RIGHT)]
    loft(room, rings, room.paint(INK, 0.5), smooth=None)


def windows(room):
    steel = room.paint('#24282c', 0.4)
    white = room.paint(WHITE, 0.6)
    tall = HEAD - SILL
    for a, b in WINDOWS:
        wide, middle = b - a, (a + b) / 2
        room.box(0.4, 0.035, wide + 0.12, (RIGHT + 0.145, SILL - 0.005, middle), white, bevel=0.006)
        for z in (a + 0.01, b - 0.01):
            room.box(0.34, tall - 0.03, 0.02, (RIGHT + 0.17, SILL + 0.03, z), white)
        room.box(0.34, 0.02, wide - 0.04, (RIGHT + 0.17, HEAD - 0.02, middle), white)
        with room.at((RIGHT + 0.2, SILL + 0.03, middle), -90):
            tall_in, wide = tall - 0.05, wide - 0.04
            for x in (-wide / 2 + 0.025, wide / 2 - 0.025):
                room.box(0.05, tall_in, 0.06, (x, 0, 0), steel)
            for y in (0, tall_in - 0.05):
                room.box(wide - 0.1, 0.05, 0.06, (0, y, 0), steel)
            for i in (1, 2, 3):
                room.box(0.024, tall_in - 0.1, 0.04, (-wide / 2 + wide * i / 4, 0.05, 0), steel)
            for i in (1, 2, 3):
                room.box(wide - 0.1, 0.024, 0.044, (0, tall_in * i / 4, 0), steel)


# How far off the houses opposite are.
ACROSS = 16.5
# The houses that are painted, each with the shade the rain has given it in places.
PAINTED = {'#e4dcc8': '#cec4ad', '#587a68': '#496757', '#e6d3a4': '#d0bb8b'}


def street(room):
    """What the windows look out on: a road, brick houses, and a small garden with the sky over it."""

    def heaven(n):
        # By the place in the world and not on the sheet, so that the clouds run on round its corners.
        here = n.add('ShaderNodeNewGeometry').outputs['Position']
        apart = n.add('ShaderNodeSeparateXYZ')
        n.link(here, apart, 0)
        blue = n.blend('#c0daee', '#6fa3d6', n.range(apart.outputs['Z'], 0, 18))
        puff = n.add('ShaderNodeTexNoise', Scale=0.07, Detail=6, Roughness=0.55)
        n.link(here, puff, 'Vector')
        return n.mix(blue, n.rgb((1.1, 1.1, 1.08)), n.range(puff.outputs[0], 0.5, 0.7))

    sky = backdrop(room, 'heaven', heaven)
    room.sheet(130, 34, (44, -1, 0), sky, turn=-90, detail=0.14)
    for z, turn in ((-60, 0), (60, 180)):
        room.sheet(60, 34, (20, -1, z), sky, turn=turn, detail=0.14)
    room.floor([(3.4, -60), (44, -60), (44, 60), (3.4, 60)], (0, 33, 0), sky, up=False, detail=0.14)
    slabs = room.tiles('#a8a49b', '#86827a', w=0.6, h=0.6, gap=0.012, face='xz', shift=0.5, rough=0.8)
    tar, kerb = room.mottled('#4c4d50', '#5f6062', 1.5, 0.6, 0.9), room.paint('#b9b5ab', 0.8)
    outside, near, far = RIGHT + 0.34, 5.6, ACROSS - 2.7
    ground = lambda a, b, y, mat: room.floor([(a, -42), (b, -42), (b, 42), (a, 42)], (0, y, 0), mat, detail=0.36)
    # In short lengths, as only its far edge shows over the window sill.
    for z in range(-42, 42, 6):
        room.floor([(outside, z), (near, z), (near, z + 6), (outside, z + 6)], (0, -0.12, 0), slabs, detail=0.36)
    ground(near + 0.14, far - 0.14, -0.25, tar)
    ground(far, ACROSS + 14, -0.12, slabs)
    for x in (near + 0.07, far - 0.07):
        room.box(0.14, 0.14, 84, (x, -0.26, 0), kerb, detail=0.36)
    dashes = room.paint('#d9d7cf', 0.8)
    for z in range(-30, 31, 4):
        room.box(0.1, 0.004, 2, ((near + far) / 2, -0.25, z), dashes, detail=0.4)
    z = -41.5
    for i, (wide, tall, face) in enumerate(
        (
            (8, 5.2, '#a3644a'),
            (7.5, 5.7, '#e4dcc8'),
            (7, 5.1, '#94583f'),
            (7, 5.6, '#b07450'),
            (8.5, 5.2, '#9c5c44'),
            (9.5, 0, None),
            (7, 5.4, '#587a68'),
            (8, 5.0, '#a0604a'),
            (7, 5.6, '#e6d3a4'),
            (8, 5.2, '#96563e'),
        )
    ):
        if face:
            house(room, z + wide / 2, wide, tall, face, i)
        else:
            garden(room, z + wide / 2, wide)
        z += wide
    for z, size in ((-24.5, 1.0), (-17.4, 1.15), (-10.2, 1.0), (7.4, 1.05), (14.5, 1.1), (21, 1.0)):
        tree(room, (far + 0.7, -0.12, z), size)
    steel = room.metal('#9a9ea2', 0.4)
    for z in (-6.2, -5.3, -4.4, 3.2, 4.1):
        hoop = [(4.7, -0.12, z), (4.7, 0.66, z), (5.35, 0.66, z), (5.35, -0.12, z)]
        room.tube(hoop, 0.024, steel, sides=6, bend=0.14, detail=0.8)


def house(room, z, wide, tall, color, seed):
    """Two floors under a slate roof, of brick or painted."""
    rnd = room.random
    if color in PAINTED:
        front = end = room.mottled(color, PAINTED[color], 0.8, 0.7, 0.9)
    else:
        front, end = (
            room.tiles(color, '#a98570', w=0.23, h=0.08, gap=0.01, face=face, shift=0.5, vary=0.2, rough=0.9)
            for face in ('xy', 'zy')
        )
    white = room.paint('#eceae3', 0.7)
    slate = room.tiles('#59626b', '#454d55', w=0.3, h=0.22, gap=0.012, face='xz', shift=0.5, rough=0.6)
    glass, blind = room.paint('#36474f', 0.15), room.paint('#d9cfb8', 0.8)
    stone = room.paint('#c9c4b8', 0.8)
    door = room.paint(('#2f5d50', '#b5452c', '#2c4a6b', '#d49a2a')[seed % 4], 0.5)
    pitch = 27
    with room.at((ACROSS, -0.12, z), -90):
        eaves, ridge = tall + 0.1, tall + 0.1 + 3.5 * math.tan(math.radians(pitch))
        side = [(0, -0.03), (eaves, -0.03), (ridge, -3.5), (eaves, -7), (0, -7)]
        loft(room, [[(x, y, z) for y, z in side] for x in (-wide / 2, wide / 2)], end, smooth=None, detail=1.6)
        room.box(wide, eaves, 0.06, (0, 0, -0.03), front)
        with posed(room, Matrix.Translation((0, tall, 0.28)) @ Matrix.Rotation(math.radians(pitch), 4, 'X')):
            room.box(wide + 0.1, 0.12, 4.4, (0, 0, -2.2), slate, detail=0.6)
        room.box(wide + 0.06, 0.1, 0.12, (0, tall - 0.1, 0.24), white)
        x = wide / 2 - 0.5
        room.box(0.75, 2.4, 0.6, (x, tall + 0.6, -3.0), end)
        for dx in (-0.18, 0.18):
            room.cylinder(0.1, 0.4, (x + dx, tall + 3.0, -3.0), room.paint('#a85f3c', 0.8), top=0.08, sides=8)
        n = max(2, round(wide / 2.4))
        for i in range(n):
            x = (i + 0.5) * wide / n - wide / 2
            for y, h in ((0.95, 1.45), (3.2, 1.35)):
                if y < 1 and i == seed % n:
                    room.box(1.3, 2.52, 0.1, (x, 0, 0.0), white)
                    room.box(0.95, 2.05, 0.06, (x, 0.12, 0.03), door)
                    room.box(0.95, 0.24, 0.05, (x, 2.22, 0.03), glass)
                    room.box(1.3, 0.12, 0.5, (x, 0, 0.25), stone)
                    continue
                room.box(1.16, h + 0.16, 0.08, (x, y - 0.08, 0.0), white)
                room.box(0.98, h, 0.05, (x, y, 0.02), glass)
                if rnd.random() < 0.55:
                    part = h * rnd.uniform(0.25, 0.6)
                    room.box(0.98, part, 0.052, (x, y + h - part, 0.02), blind)
                room.box(0.05, h, 0.07, (x, y, 0.02), white)
                room.box(0.98, 0.05, 0.07, (x, y + h / 2, 0.02), white)
                room.box(1.3, 0.09, 0.2, (x, y - 0.16, 0.06), white)


def garden(room, z, wide):
    """A gap between the houses: grass, a hedge behind a low wall, and two trees against the sky."""
    grass, hedge = room.mottled('#6f9a45', '#8db45c', 2, 0.7, 0.95), room.mottled('#3f6a30', '#6f9443', 6, 0.8, 0.95)
    wall = room.tiles('#a3644a', '#a98570', w=0.23, h=0.08, gap=0.01, face='xy', shift=0.5, vary=0.16, rough=0.9)
    stone = room.paint('#c9c4b8', 0.8)
    with room.at((ACROSS, -0.12, z), -90):
        room.box(wide, 0.02, 14, (0, 0, -7), grass, detail=0.3)
        room.box(wide, 0.75, 0.24, (0, 0, -0.1), wall)
        room.box(wide, 0.08, 0.32, (0, 0.75, -0.1), stone)
        rings, half = [], (0.0, 0.62, 0.95, 1.05, 0.95, 0.62, 0.0)
        for i in range(25):
            x = (i / 24 - 0.5) * wide
            grown = lambda: room.random.uniform(0.86, 1.12)
            rings.append(
                [(x, 0.02 + r * grown() * 0.72 + 0.55, -0.95 + 0.42 * (k - 3) / 3) for k, r in enumerate(half)]
            )
            rings[-1][0], rings[-1][-1] = (x, 0.02, -1.4), (x, 0.02, -0.5)
        loft(room, rings, hedge, smooth=70)
    tree(room, (ACROSS + 3.2, -0.12, z - 2.4), 1.25)
    tree(room, (ACROSS + 5.0, -0.12, z + 2.7), 1.1)


def tree(room, at, size):
    """A trunk, and a crown: one lumpy skin round many balls of leaves."""
    rnd = room.random

    def leaves(n):
        """Small light and dark dabs."""
        dabs, soft = noise(n, 11, 5, 0.75), noise(n, 2.2, 3)
        n.color(n.blend('#33561f', '#a3c057', n.range(n.math('ADD', dabs, n.math('MULTIPLY', soft, 0.6)), 0.62, 0.98)))
        dented(n, dabs, 0.9, 0.1)

    balls = []
    for i in range(22):
        up = (i + 0.5) / 22
        out = 0.95 * sin(180 * (0.08 + 0.84 * up)) ** 0.7
        balls.append((Vector((out * cos(137.5 * i), 2.1 * up - 1.0, out * sin(137.5 * i))), rnd.uniform(0.36, 0.62)))

    def edge(way):
        """The crown's outside, in one direction from its middle."""
        far = 0.6
        for middle, r in balls:
            along = way.dot(middle)
            inside = r * r - (middle - along * way).length_squared
            if inside > 0:
                far = max(far, along + math.sqrt(inside))
        return way * far * rnd.uniform(0.95, 1.05) + Vector((0, 3.45, 0))

    rings = []
    for i in range(17):
        low = -80 + 160 * i / 16
        around = [360 * (k + 0.5 * (i % 2)) / 32 for k in range(32)]
        rings.append([edge(Vector((cos(low) * cos(a), sin(low), cos(low) * sin(a)))) for a in around])
    with posed(room, Matrix.Translation(at) @ Matrix.Rotation(rnd.uniform(0, 6), 4, 'Y') @ Matrix.Scale(size, 4)):
        room.cylinder(0.12, 2.6, (0, 0, 0), room.mottled('#5b4a3a', '#7a6650', 8, 0.6, 0.9), top=0.08, sides=7)
        loft(room, rings, room.nodes('leaves', leaves, '#5f8a3a', 0.9), smooth=80, detail=3)


# --- wheels and the bicycle -------------------------------------------------------------------------------------------


def hoop(room, across, mat, sides, **how):
    """A band round an axle along z, from the (radius, z) line across it. It is open toward the axle."""
    points = [(r * sin(360 * i / sides), r * cos(360 * i / sides), z) for r, z in across for i in range(sides)]
    faces = []
    for k in range(0, (len(across) - 1) * sides, sides):
        for i in range(sides):
            j = (i + 1) % sides
            faces.append((k + i, k + sides + i, k + sides + j, k + j))
    return room.add(room.mesh(points, faces), (0, 0, 0), mat, smooth=60, **how)


def wheel(room, R=0.34, spokes=32, sides=56, thick=8, tyre=RUBBER, walls=TAN, mark=None, **how):
    """In its own x and y, with the axle along z. `mark` is the colour of a reflector between two spokes."""
    wide, steel = 0.016, bright(room, '#d5d8da', 0.3)
    bed = R - 2 * wide
    # The tyre begins just inside the rim: one wall, the tread, the other wall.
    for start, end, n, color in (
        (36, 94, thick // 4, walls or tyre), (94, 266, thick // 2, tyre), (266, 324, thick // 4, walls or tyre)
    ):
        turns = [start + (end - start) * i / n for i in range(n + 1)]
        across = [(R - wide - wide * cos(a), -wide * sin(a)) for a in turns]
        hoop(room, across, room.paint(color, 0.75), sides, **how)
    washer(room, bed - 0.017, bed + 0.004, wide * 1.35, (0, 0, 0), bright(room), sides=sides, **how)
    flange, reach, pairs = 0.02, 0.031, []
    for i in range(spokes):
        side = 1 if i % 2 else -1
        at = 360 * i / spokes
        hub = at + (62 if i // 2 % 2 else -62)
        low = (flange * sin(hub), flange * cos(hub), side * reach)
        pairs.append((low, ((bed - 0.015) * sin(at), (bed - 0.015) * cos(at), side * 0.003)))
    with finely(room, 1.7):
        sticks(room, pairs, 0.0015, steel, sides=3, **how)
    half = [(0.025, 0.034), (0.025, 0.029), (0.013, 0.024)]
    line = [(0.012, -0.05), *((r, -z) for r, z in half), *half[::-1], (0.012, 0.05)]
    room.lathe(line, (0, 0, 0), bright(room, '#c6cacd', 0.25), sides=14, tilt=90, **how)
    room.tube([(0, bed - 0.016, 0), (0, bed - 0.06, 0)], 0.0035, room.metal(BRASS, 0.3), sides=5, **how)
    if mark:
        with leaning(room, (0, 0, 0), -360 * 8.5 / spokes):
            room.box(0.032, 0.08, 0.014, (0, bed * 0.5, -0.007), room.paint(mark, 0.3), bevel=0.003, **how)


# A bicycle's own axes: +x is forward, +z is the side with the chain, and the origin is between the cranks.
REAR, AHEAD = (-0.425, 0.07), (0.595, 0.07)
SEAT, HEAD_TOP, HEAD_LOW = (-0.152, 0.497), (0.385, 0.57), (0.428, 0.437)


def between(a, b, t):
    return tuple(p + (q - p) * t for p, q in zip(a, b))


def pipe(room, a, b, r, mat, sides=12, **how):
    return room.tube([a if len(a) == 3 else (*a, 0), b if len(b) == 3 else (*b, 0)], r, mat, sides=sides, **how)


def frame(room, color, sides=12):
    """The two triangles, with their lugs and bands."""
    paint, cream, chrome = room.paint(color, 0.22, 0.7), room.paint(CREAM, 0.3, 0.5), bright(room)
    pipe(room, (0, 0), SEAT, 0.0148, paint, sides)
    pipe(room, (-0.148, 0.484), (0.393, 0.545), 0.0135, paint, sides)
    pipe(room, (0, 0), (0.42, 0.462), 0.0162, paint, sides)
    pipe(room, HEAD_TOP, HEAD_LOW, 0.019, paint, sides)
    for t in (0.02, 0.98):
        with aimed(room, (*between(HEAD_TOP, HEAD_LOW, t), 0), (-0.309, 0.951, 0)):
            room.cylinder(0.0215, 0.014, (0, -0.007, 0), chrome, sides=sides)
    for t in (0.42, 0.62):
        pipe(room, between((0, 0), SEAT, t), between((0, 0), SEAT, t + 0.025), 0.0154, cream, sides)
    pipe(room, between((0, 0), (0.42, 0.462), 0.54), between((0, 0), (0.42, 0.462), 0.78), 0.0168, cream, sides)
    pipe(room, between((0, 0), SEAT, 0.965), between((0, 0), SEAT, 1.01), 0.0175, chrome, sides)
    room.cylinder(0.021, 0.07, (0, 0, -0.035), paint, sides=sides, tilt=90)
    ends = [(-0.022, -0.022), (0.03, -0.012), (0.035, 0.012), (0.012, 0.035), (-0.018, 0.02)]
    for side in (-1, 1):
        stay = (*REAR, 0.062 * side)
        room.tube([(-0.01, 0, 0.02 * side), (-0.12, 0.012, 0.03 * side), stay], 0.0095, paint, sides=8, bend=0.06)
        room.tube([(-0.146, 0.478, 0.012 * side), (-0.2, 0.4, 0.03 * side), stay], 0.0078, paint, sides=8, bend=0.06)
        cutout(room, ends, 0.005, (*REAR, 0.062 * side - 0.0025), chrome)
    pipe(room, (-0.2225, 0.374, -0.03), (-0.2225, 0.374, 0.03), 0.006, paint, 8)


def saddle(room):
    chrome = bright(room)
    pipe(room, (-0.145, 0.474), (-0.207, 0.677), 0.0128, chrome)
    rings = []
    for x, half, y in (
        (-0.14, 0.05, 0.006),
        (-0.132, 0.068, 0.008),
        (-0.09, 0.074, 0.004),
        (-0.04, 0.055, -0.002),
        (0.01, 0.033, -0.004),
        (0.07, 0.022, -0.002),
        (0.125, 0.018, 0.0),
        (0.142, 0.011, -0.004),
    ):
        ring = [(x, y + 0.012 * cos(a) - 0.012, half * sin(a)) for a in range(-90, 91, 30)]
        rings.append(ring + [(x, y - 0.045, half * 0.9), (x, y - 0.045, -half * 0.9)])
    loft(room, rings, room.paint(TAN, 0.45), at=(-0.2, 0.735, 0), smooth=50)
    for side in (-1, 1):
        rail = [(-0.31, 0.7, 0.035), (-0.27, 0.682, 0.022), (-0.17, 0.68, 0.022), (-0.085, 0.708, 0.008)]
        room.tube([(x, y, z * side) for x, y, z in rail], 0.0035, chrome, sides=5, bend=0.02)
    room.box(0.045, 0.028, 0.055, (-0.21, 0.668, 0), bright(room, '#a5aaae', 0.35), bevel=0.005)


def steering(room, color):
    """The fork with its wheel, and the bars with their brakes, turned a little to the rider's left."""
    paint, cream, chrome = room.paint(color, 0.22, 0.7), room.paint(CREAM, 0.3, 0.5), bright(room)
    black, leather = room.paint(RUBBER, 0.6), room.paint(TAN, 0.45)
    pivot = Matrix.Translation((*HEAD_LOW, 0))
    turned = Matrix.Rotation(math.radians(-9), 4, Vector((-0.309, 0.951, 0)))
    with posed(room, pivot @ turned @ pivot.inverted()):
        room.box(0.03, 0.03, 0.1, (0.437, 0.4, 0), chrome, bevel=0.008)
        for side in (-1, 1):
            tip = (*AHEAD, 0.052 * side)
            blade = [(0.437, 0.415, 0.046 * side), (0.497, 0.235, 0.047 * side), (0.538, 0.13, 0.049 * side), tip]
            room.tube(blade, 0.0098, paint, sides=8, bend=0.1)
            room.tube(
                [(0.51, 0.198, 0.0475 * side), (0.538, 0.13, 0.049 * side), tip], 0.0103, cream, sides=8, bend=0.06
            )
            cutout(room, disc(0, 0, 0.016, 8), 0.005, (*AHEAD, 0.052 * side - 0.0025), chrome)
        with room.at((*AHEAD, 0)):
            wheel(room, walls=WALL)
            room.cylinder(0.009, 0.13, (0, 0, -0.065), chrome, sides=8, tilt=90)
            room.tube([(0, 0, 0.066), (0.012, 0.016, 0.07), (0.05, 0.024, 0.066)], 0.0055, chrome, sides=6)
        calliper(room, (0.4645, 0.351), (0.446, 0.412), 65)
        pipe(room, HEAD_TOP, (0.373, 0.608), 0.0145, chrome)
        pipe(room, (0.374, 0.6), (0.47, 0.613), 0.0125, chrome)
        with room.at((0.47, 0.613, 0)):
            room.cylinder(0.019, 0.046, (0, 0, -0.023), chrome, sides=12, tilt=90)
            room.tube([(0, 0, -0.12), (0, 0, 0.12)], 0.0128, chrome, sides=10)
            for side in (-1, 1):
                run = lambda *points: [(x, y, z * side) for x, y, z in points]
                bar = run((0, 0, 0.1), (0, 0, 0.185), (0.03, -0.002, 0.208), (0.085, -0.012, 0.212))
                bar += run((0.102, -0.06, 0.215), (0.068, -0.118, 0.22), (0, -0.13, 0.222), (-0.045, -0.128, 0.222))
                room.tube(bar, 0.0155, leather, sides=8, bend=0.03)
                room.tube(run((0.06, 0, 0.212), (0.098, 0.012, 0.213), (0.122, 0.038, 0.213)), 0.0145, black)
                lever = run((0.118, 0.018, 0.213), (0.14, -0.03, 0.214), (0.128, -0.085, 0.216), (0.118, -0.115, 0.217))
                room.tube(lever, 0.0052, chrome, sides=6)
                loop = run((0.12, 0.045, 0.213), (0.13, 0.098, 0.18), (0.075, 0.108, 0.08 + 0.03 * side))
                loop += run((-0.03, 0.05, 0.02), (-0.045, -0.02, 0.022))
                room.tube(loop, 0.0024, black, sides=5, bend=0.05)


def chain(room, line):
    """Round the chainring and a sprocket by way of the two small wheels that keep it tight, link by link."""
    dull, black = bright(room, '#a5aaae', 0.35), room.paint(RUBBER, 0.6)
    guide, idler = (REAR[0] + 0.014, REAR[1] - 0.075), (REAR[0] + 0.042, REAR[1] - 0.135)
    points, faces = [], []
    corners = ((-1, -1, -1), (1, -1, -1), (1, 1, -1), (-1, 1, -1), (-1, -1, 1), (1, -1, 1), (1, 1, 1), (-1, 1, 1))
    sides = ((3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7))
    wheels = [(0, 0, 0.0895, -1), (*idler, 0.021, -1), (*guide, 0.021, 1), (*REAR, 0.0375, -1)]
    for i, (spot, way) in enumerate(belt(wheels, 0.0127)):
        faces += [tuple(8 * i + k for k in side) for side in sides]
        for sx, sy, sz in corners:
            x, y, z = sx * 0.0068, sy * 0.0046, sz * (0.0037 if i % 2 else 0.0027)
            points.append((spot.x + x * cos(way) - y * sin(way), spot.y + x * sin(way) + y * cos(way), line + z))
    room.add(room.mesh(points, faces), (0, 0, 0), bright(room, '#a8a398', 0.32))
    for x, y in (guide, idler):
        washer(room, 0.006, teeth(11, 0.017, 0.022), 0.006, (x, y, line), black)
    cage = [
        (guide[0] - 0.012, guide[1] + 0.012), (guide[0] + 0.014, guide[1] + 0.01), (idler[0] + 0.012, idler[1] - 0.006)
    ]
    cage += [(idler[0] - 0.004, idler[1] - 0.014), (idler[0] - 0.016, idler[1])]
    cutout(room, cage, 0.003, (0, 0, line + 0.007), dull)
    body = [(REAR[0] + 0.006, REAR[1] - 0.022, 0.062), (REAR[0] + 0.004, REAR[1] - 0.05, 0.066), (*guide, line + 0.012)]
    room.tube(body, 0.009, dull)
    cable = [(-0.33, 0.05, 0.05), (-0.43, 0.03, 0.075), (-0.47, -0.01, 0.075), (-0.425, -0.02, 0.064)]
    room.tube(cable, 0.0024, black, sides=5, bend=0.05)


def cranks(room, line):
    chrome, dull, black = bright(room), bright(room, '#a5aaae', 0.35), room.paint(RUBBER, 0.6)

    def turned(outline, a):
        return [(x * cos(a) + y * sin(a), y * cos(a) - x * sin(a)) for x, y in outline]

    washer(room, 0.074, teeth(44, 0.0865, 0.0935), 0.004, (0, 0, line), chrome, smooth=None)
    for i in range(5):
        a = 72 * i + 20
        spoke = [(-0.011, 0.012), (0.011, 0.012), (0.007, 0.079), (-0.007, 0.079)]
        cutout(room, turned(spoke, a), 0.006, (0, 0, line + 0.001), chrome)
        room.cylinder(0.0045, 0.004, (0.077 * sin(a), 0.077 * cos(a), line + 0.007), dull, sides=6, tilt=90)
    # The far pedal stands in the gap between the seat post and the bottle, where a hand on it can be seen.
    for side, a in ((1, 165), (-1, -15)):
        arm = [(-0.0145, -0.016), (0.0145, -0.016), (0.0105, 0.165), (0.007, 0.182), (-0.007, 0.182), (-0.0105, 0.165)]
        cutout(room, turned(arm, a), 0.014, (0, 0, 0.053 if side > 0 else -0.067), chrome, bevel=0.003)
        room.cylinder(0.011, 0.004, (0, 0, 0.067 if side > 0 else -0.071), dull, sides=10, tilt=90)
        with leaning(room, (0.17 * sin(a), 0.17 * cos(a), side * 0.117), 6):
            room.cylinder(0.006, 0.1, (0, 0, -0.05), dull, sides=6, tilt=90)
            for d in (-0.036, 0.036):
                room.box(0.007, 0.022, 0.082, (d, -0.011, 0), black, bevel=0.002)
                room.box(0.072, 0.02, 0.007, (0, -0.01, d), dull)
                room.box(0.003, 0.014, 0.04, (d * 1.125, -0.007, 0), room.paint('#ff9a22', 0.25))


def bicycle(room, thing):
    """A touring bicycle whose cranks and back wheel turn together while `thing` is in use."""
    chrome, black, dull = bright(room), room.paint(RUBBER, 0.6), bright(room, '#a5aaae', 0.35)
    frame(room, ORANGE)
    saddle(room)
    steering(room, ORANGE)
    calliper(room, (-0.253, 0.328), (-0.234, 0.386), 124)
    cable = [(-0.14, 0.505, 0.014), (-0.19, 0.46, 0.03), (-0.225, 0.42, 0.022), (-0.232, 0.395, 0.008)]
    room.tube(cable, 0.0024, black, sides=5)
    for t in (0.2, 0.5, 0.8):
        x, y = between((-0.148, 0.484), (0.393, 0.545), t)
        pipe(room, (x - 0.004, y), (x + 0.004, y), 0.0146, chrome)
    room.tube([(-0.14, 0.4995, 0.006), (0.36, 0.556, 0.006)], 0.0022, black, sides=5)
    with aimed(room, (0.062, 0.137, 0), (0.7, 0.714, 0)):
        bottle = [(0.033, 0), (0.036, 0.006), (0.036, 0.125), (0.033, 0.135), (0.036, 0.145), (0.036, 0.165)]
        bottle += [(0.03, 0.178), (0.03, 0.186), (0.012, 0.19), (0.01, 0.21)]
        room.lathe(bottle, (0, 0, 0), room.paint('#f1efe8', 0.35), sides=16)
        room.cylinder(0.0368, 0.03, (0, 0.06, 0), room.paint(ORANGE, 0.4), sides=16)
        for y in (0.02, 0.1):
            room.ring(0.039, 0.0025, (0, y, 0), chrome, sides=16, thick=5)
    # How far out from the middle of the frame the chain runs.
    line = 0.041
    chain(room, line)
    with room.moving((*REAR, 0), spin=(0, 0, -5.4), thing=thing):
        wheel(room, walls=WALL, mark='#ff8a1e')
        sprockets(room, line)
        room.cylinder(0.009, 0.15, (0, 0, -0.075), chrome, sides=8, tilt=90)
    with room.moving((0, 0, 0), spin=(0, 0, -2.2), thing=thing):
        cranks(room, line)


def sprockets(room, line, sides=22):
    """Six of them, with the second smallest `line` out from the middle of the wheel."""
    for i, r in enumerate((0.055, 0.0508, 0.0466, 0.0424, 0.0382, 0.034)):
        washer(room, 0.013, r, 0.002, (0, 0, line + 0.0044 * (i - 4)), bright(room, '#a5aaae', 0.35), sides=sides)


def calliper(room, rim, bolt, lean):
    """A rim brake: two arms from one bolt, down either side of the tyre to a block each."""
    metal, (x, y) = bright(room), rim
    for side in (-1, 1):
        arm = [(*bolt, 0.002 * side), (*between(bolt, rim, 0.2), 0.03 * side), (x, y, 0.028 * side)]
        room.tube(arm, 0.0055, metal, sides=6, bend=0.02)
        with leaning(room, (x, y, 0.0185 * side), lean - 90):
            room.box(0.05, 0.011, 0.012, (0, -0.0055, 0), room.paint(RUBBER, 0.6), bevel=0.002)
    room.cylinder(0.007, 0.03, (*bolt, -0.008), metal, sides=8, tilt=90)


# --- mending ----------------------------------------------------------------------------------------------------------


def repair_stand(room):
    """The bicycle hangs by its seat post, at a height to work at without bending."""
    black, dull = room.paint(INK, 0.4), room.metal('#a9adb1', 0.3)
    high, lean = 0.78, -1.5
    with room.at((-1.66, 0, -1.5), 5):
        with leaning(room, (0, high, 0), lean):
            bicycle(room, 'bicycle')
        # Where the jaws hold the post, once the bicycle leans in them.
        grip = Matrix.Rotation(math.radians(lean), 4, 'Z') @ Vector((-0.1835, 0.6, 0))
        x, y, back = grip.x, high + grip.y, -0.36
        room.lathe([(0.14, 0), (0.14, 0.012), (0.06, 0.016), (0.04, 0.05), (0.04, 0.09)], (x, 0, back), black, sides=24)
        for i in range(4):
            spot = (x + 0.1 * cos(90 * i + 45), 0.012, back + 0.1 * sin(90 * i + 45))
            room.cylinder(0.011, 0.01, spot, dull, sides=6)
        room.cylinder(0.03, y + 0.1, (x, 0.02, back), black, sides=16)
        room.cylinder(0.036, 0.13, (x, y - 0.17, back), room.paint(YELLOW, 0.35), sides=16)
        room.cylinder(0.034, 0.07, (x, y - 0.035, back), black, sides=16)
        room.tube([(x, y, back), (x, y, -0.07)], 0.021, dull, sides=14)
        room.cylinder(0.03, 0.06, (x, y, -0.13), black, sides=14, tilt=90)
        with leaning(room, (x, y, 0), lean + 17):
            for dx in (-0.03, 0.03):
                room.box(0.032, 0.085, 0.05, (dx, -0.0425, 0), black, bevel=0.006)
            room.box(0.1, 0.05, 0.03, (0, -0.025, -0.045), black, bevel=0.005)
        room.tube(
            [(x, y, back), (x - 0.07, y + 0.02, back - 0.05), (x - 0.15, y + 0.02, back - 0.05)], 0.007, dull, bend=0.02
        )
        room.ball(0.016, (x - 0.155, y + 0.02, back - 0.05), black, sides=10)


def truing_stand(room):
    """A wheel between two arms, on a post of its own, with a gauge at the rim and a dish for the small things."""
    black, dull, yellow = room.paint(INK, 0.4), room.metal('#a9adb1', 0.3), room.paint(YELLOW, 0.35)
    high = 1.16
    with room.at((0.9, 0, -1.75), 4):
        room.lathe(
            [(0.25, 0), (0.25, 0.018), (0.23, 0.03), (0.07, 0.045), (0.045, 0.08), (0.034, 0.12), (0.034, 0.75)],
            (0, 0, 0),
            black,
            sides=36,
        )
        for i in range(4):
            room.cylinder(0.013, 0.012, (0.19 * cos(90 * i + 45), 0.024, 0.19 * sin(90 * i + 45)), dull, sides=6)
        cup(
            room,
            [(0.05, 0.735), (0.17, 0.74), (0.195, 0.758), (0.195, 0.782)],
            (0, 0, 0),
            room.metal('#9da2a6', 0.35),
            0.006,
            sides=36,
        )
        room.box(0.07, 0.038, 0.22, (0, 0.733, 0), black, bevel=0.006)
        for side in (-1, 1):
            arm = [
                (0.017, 0), (0.013, high - 0.76), (0.012, high - 0.742), (0.0065, high - 0.742), (0.0065, high - 0.768)
            ]
            arm = [(-x, y) for x, y in arm] + arm[::-1]
            cutout(room, arm, 0.012, (0, 0.771, 0.078 * side - 0.006), yellow, bevel=0.002)
            room.box(0.05, 0.04, 0.02, (0, 0.768, 0.078 * side), black, bevel=0.004)
            room.cylinder(0.013, 0.016, (0, high, 0.083 if side > 0 else -0.099), dull, sides=12, tilt=90)
        # The gauge: two fingers that almost touch the rim.
        a, r = 128, 0.302
        x, y = r * sin(a), high + r * cos(a)
        room.tube([(0.02, 0.785, 0.0), (0.13, 0.80, 0.0), (x + 0.075, y - 0.05, 0.0)], 0.0065, black, bend=0.04)
        for side in (-1, 1):
            room.tube(
                [(x + 0.075, y - 0.05, 0), (x + 0.06, y - 0.036, 0.034 * side), (x + 0.005, y, 0.016 * side)],
                0.0042,
                dull,
                sides=6,
                bend=0.02,
            )
        with room.at((x + 0.08, y - 0.055, 0)):
            knob = [(0.01, 0), (0.014, 0.004), (0.014, 0.02), (0.01, 0.024)]
            room.lathe(knob, (0, 0, -0.012), yellow, sides=12, tilt=90)
            room.cylinder(0.006, 0.003, (0, 0, 0.012), black, sides=6, tilt=90)
        with room.moving((0, high, 0), spin=(0, 0, -4.4), thing='wheel'):
            wheel(room, walls=WALL, mark='#ff8a1e')
            sprockets(room, 0.05, 18)
            room.cylinder(0.006, 0.18, (0, 0, -0.09), dull, sides=8, tilt=90)
        # Spoke keys, and nipples in a lid.
        for x, z, turn, color in ((-0.11, 0.07, 30, ORANGE), (-0.09, 0.115, -20, YELLOW)):
            washer(room, 0.007, 0.015, 0.006, (x, 0.75, z), room.paint(color, 0.4), sides=12, tilt=90, turn=turn)
        cup(room, [(0.03, 0), (0.032, 0.018)], (0.12, 0.747, 0.08), dull, 0.002, sides=16)
        room.cylinder(0.029, 0.006, (0.12, 0.75, 0.08), room.metal(BRASS, 0.35), sides=16)


# --- the bench --------------------------------------------------------------------------------------------------------

BENCH = 0.92


def workbench(room):
    black, top = room.paint(INK, 0.45), birch(room)
    a, b, back, front = 1.5, RIGHT - 0.024, BACK + 0.024, -2.5
    middle, deep, z = (a + b) / 2, front - back, (front + back) / 2
    room.box(b - a, 0.05, deep, (middle, BENCH - 0.05, z), top, bevel=0.003, detail=1.2)
    room.box(b - a, 0.044, 0.004, (middle, BENCH - 0.047, front + 0.002), plies(room), detail=1.3)
    room.box(0.004, 0.044, deep, (a - 0.002, BENCH - 0.047, z), plies(room), detail=1.3)
    for x in (a + 0.05, b - 0.05):
        for z2 in (front - 0.05, back + 0.05):
            room.box(0.06, BENCH - 0.05, 0.06, (x, 0, z2), black, bevel=0.004)
            room.box(0.09, 0.008, 0.09, (x, 0, z2), black)
    low = 0.15
    room.box(b - a - 0.02, 0.028, deep - 0.06, (middle, low, z), top)
    room.box(b - a - 0.02, 0.03, 0.004, (middle, low - 0.001, front - 0.028), plies(room))
    room.box(b - a - 0.16, 0.07, 0.03, (middle, BENCH - 0.12, front - 0.04), black)
    low += 0.028
    drawers(room, (b - 0.42, low, z + 0.02))
    # On the lower shelf.
    crate(room, (a + 0.36, low, z + 0.04), 4, w=0.46, h=0.24, d=0.34, full=True)
    toolbox(room, (a + 0.86, low, z + 0.05), -6)
    # Along the back, under the tools.
    rail = room.metal('#8d9195', 0.4)
    for y in (0.99, 1.13):
        room.box(1.26, 0.02, 0.012, (2.39, y + 0.07, back + 0.006), rail)
        for i in range(8):
            color = (YELLOW, YELLOW, ORANGE, INK, YELLOW, ORANGE, YELLOW, INK)[(i + int(y * 20)) % 8]
            part_bin(room, (1.84 + 0.157 * i, y, back + 0.012), color, i % 3)
    vice(room, (2.02, BENCH, front), 0)
    mug(room, (1.72, BENCH, -2.66), 40)
    oil_can(room, (2.32, BENCH, -2.86), 150)
    spray(room, (2.66, BENCH, -2.94), 20)
    can_of_spokes(room, (1.72, BENCH, -3.02))
    chain_tray(room, (2.42, BENCH, -2.64), 8)
    rag(room, (2.8, BENCH, -2.66))
    for i, (color, wide) in enumerate(((INK, 0.03), (YELLOW, 0.026), ('#d8d5cc', 0.03))):
        room.lathe(
            [(0.02, 0), (0.036, 0), (0.036, wide), (0.02, wide), (0.02, 0)],
            (2.96, BENCH + (0, 0.03, 0.056)[i], -2.95),
            room.paint(color, 0.4),
            sides=20,
        )


def carcass(room, w, h, d, rails, at, mat, side=0.02):
    """The body round some drawers or doors: two sides, a top, and a rail wherever there is a gap between them.

    `at` is the middle of its foot, at the back, and each rail is (height, how high it is).
    """
    x, y, z = at
    for dx in (side / 2 - w / 2, w / 2 - side / 2):
        room.box(side, h, d, (x + dx, y, z + d / 2), mat)
    room.box(w - 2 * side, 0.012, d - 0.02, (x, y + h - 0.012, z + d / 2 - 0.01), mat)
    for low, tall in rails:
        room.box(w - 2 * side, tall, 0.02, (x, y + low, z + d - 0.01), mat)


def drawers(room, at):
    ply, black = birch(room), room.paint(INK, 0.5)
    with room.at(at):
        carcass(
            room,
            0.66,
            0.54,
            0.56,
            ((0, 0.018), (0.18, 0.012), (0.354, 0.012), (0.528, 0.012)),
            (0, 0, -0.28),
            black,
            0.015,
        )
        for i in range(3):
            y = 0.018 + 0.174 * i
            room.box(0.63, 0.162, 0.018, (0, y, 0.283), ply, bevel=0.002)
            room.tube(
                [(-0.09, y + 0.11, 0.29), (-0.09, y + 0.11, 0.325), (0.09, y + 0.11, 0.325), (0.09, y + 0.11, 0.29)],
                0.006,
                black,
                sides=6,
                bend=0.012,
            )


def crate(room, at, turn, w=0.44, h=0.24, d=0.32, full=False):
    """Slats on corner posts, with rolled inner tubes in it when it is full."""
    slat = room.wood('#c79b63', '#9c7243', along='x', scale=0.7, rough=0.7)
    with room.at(at, turn):
        room.box(w - 0.02, 0.012, d - 0.02, (0, 0.006, 0), slat)
        tall = (h - 0.02) / 3
        for i in range(3):
            y = i * (tall + 0.01)
            for side in (-1, 1):
                room.box(w, tall, 0.012, (0, y, side * (d / 2 - 0.006)), slat, bevel=0.002)
                room.box(d - 0.024, tall, 0.012, (side * (w / 2 - 0.006), y, 0), slat, turn=90, bevel=0.002)
        for sx in (-1, 1):
            for sz in (-1, 1):
                room.box(0.03, h - 0.01, 0.02, (sx * (w / 2 - 0.028), 0.002, sz * (d / 2 - 0.022)), slat)
        if full:
            for i in range(8):
                x, z = ((i % 4) - 1.5) * w * 0.21, (i // 4 - 0.5) * d * 0.44
                y = h - 0.045 + room.random.uniform(-0.015, 0.02)
                coil(room, (x, y, z), (INK, '#33363a', '#7a2f22')[i % 3], room.random.uniform(0, 90))
            room.box(w - 0.05, h - 0.09, d - 0.05, (0, 0.02, 0), room.paint(INK, 0.9))


def coil(room, at, color, turn):
    """An inner tube, folded flat and held with a band."""
    with room.at(at, turn):
        rubber = room.paint(color, 0.7)
        for x in (-0.016, 0.016):
            room.tube([(x, 0, -0.045), (x, 0.01, -0.02), (x, 0.01, 0.02), (x, 0, 0.045)], 0.0155, rubber, sides=6)
        room.box(0.062, 0.028, 0.012, (0, -0.008, 0), room.paint(YELLOW, 0.5))


def toolbox(room, at, turn):
    red, black = room.paint(ORANGE, 0.35, 0.3), room.paint(INK, 0.5)
    with room.at(at, turn):
        room.box(0.4, 0.13, 0.2, (0, 0, 0), red, bevel=0.005)
        rings = [
            [
                (x, 0.133, -0.1),
                (x, 0.133, 0.1),
                (x, 0.165, 0.07),
                (x, 0.185, 0.03),
                (x, 0.185, -0.03),
                (x, 0.165, -0.07),
            ]
            for x in (-0.2, 0.2)
        ]
        loft(room, rings, red, smooth=20)
        room.tube(
            [(-0.08, 0.18, 0), (-0.08, 0.215, 0), (0.08, 0.215, 0), (0.08, 0.18, 0)], 0.007, black, sides=6, bend=0.02
        )
        for x in (-0.12, 0.12):
            room.box(0.03, 0.045, 0.006, (x, 0.105, 0.102), room.metal(CHROME, 0.3), bevel=0.001)


def part_bin(room, at, color, seed):
    """An open box with a low lip, hooked on a rail, with something small in it."""
    plastic, x = room.paint(color, 0.45), 0.071
    side = [(0, 0), (0.12, 0), (0.135, 0.045), (0.09, 0.055), (0.05, 0.1), (0, 0.1)]
    with room.at(at):
        for s in (-1, 1):
            rings = [[(s * (x - e), y, z) for z, y in side] for e in (0, 0.004)]
            loft(room, rings, plastic, smooth=None)
        room.box(2 * x - 0.008, 0.004, 0.12, (0, 0, 0.06), plastic)
        room.box(2 * x - 0.008, 0.1, 0.004, (0, 0, 0.002), plastic)
        room.box(2 * x - 0.008, 0.046, 0.004, (0, 0.001, 0.125), plastic, tilt=18)
        filling = (room.metal('#b5b8bb', 0.35), room.metal(BRASS, 0.4), room.paint('#3a3d41', 0.6))[seed]
        rnd = room.random
        pairs = []
        for _ in range(7):
            a = Vector((rnd.uniform(-0.05, 0.05), rnd.uniform(0.036, 0.05), rnd.uniform(0.02, 0.1)))
            way = Vector((rnd.uniform(-1, 1), rnd.uniform(-0.2, 0.3), rnd.uniform(-1, 1))).normalized()
            pairs.append((a, a + way * 0.022))
        sticks(room, pairs, 0.0065, filling)
        room.box(2 * x - 0.01, 0.034, 0.11, (0, 0.004, 0.06), filling)


def vice(room, at, turn):
    iron, steel = room.paint('#39464d', 0.45), room.metal('#c0c4c8', 0.25)
    with room.at(at, turn):
        room.lathe([(0.075, 0), (0.075, 0.014), (0.055, 0.02), (0.05, 0.04)], (0, 0, -0.1), iron, sides=20)
        room.box(0.1, 0.075, 0.15, (0, 0.035, -0.1), iron, bevel=0.012)
        room.box(0.056, 0.05, 0.24, (0, 0.045, 0.0), iron, bevel=0.006)
        for z, thick in ((-0.045, 0.05), (0.032, 0.036)):
            room.box(0.135, 0.055, thick, (0, 0.1, z), iron, bevel=0.007)
            room.box(0.07, 0.07, thick, (0, 0.045, z), iron, bevel=0.006)
        for z in (-0.018, 0.012):
            room.box(0.13, 0.03, 0.005, (0, 0.122, z), steel)
        room.cylinder(0.024, 0.03, (0, 0.07, 0.11), iron, sides=14, tilt=90)
        room.cylinder(0.0115, 0.05, (0, 0.07, 0.13), steel, sides=10, tilt=90)
        room.ball(0.02, (0, 0.07, 0.185), steel, sides=12)
        with leaning(room, (0, 0.07, 0.185), 24):
            room.tube([(-0.075, 0, 0), (0.115, 0, 0)], 0.006, steel)
            for x in (-0.077, 0.117):
                room.ball(0.0105, (x, 0, 0), steel, sides=8)


def mug(room, at, turn):
    enamel = room.paint(CREAM, 0.25, 0.4)
    with room.at(at, turn):
        cup(room, [(0.038, 0), (0.041, 0.006), (0.041, 0.086)], (0, 0, 0), enamel, 0.003, sides=20)
        room.ring(0.0398, 0.0024, (0, 0.086, 0), room.paint(ORANGE, 0.3), sides=20, thick=5)
        room.tube(
            [(0.04, 0.07, 0), (0.072, 0.068, 0), (0.072, 0.026, 0), (0.04, 0.022, 0)],
            0.0052,
            enamel,
            sides=8,
            bend=0.02,
        )
        room.cylinder(0.0375, 0.002, (0, 0.068, 0), room.paint('#2a170d', 0.15), sides=24)


def oil_can(room, at, turn):
    tin = room.metal('#b08a52', 0.3)
    with room.at(at, turn):
        room.lathe(
            [(0.045, 0), (0.047, 0.004), (0.047, 0.06), (0.04, 0.085), (0.016, 0.1), (0.014, 0.125)],
            (0, 0, 0),
            tin,
            sides=20,
        )
        room.tube([(0, 0.12, 0), (0.03, 0.17, 0), (0.12, 0.23, 0)], 0.0045, tin, sides=8, bend=0.05)
        room.tube(
            [(-0.01, 0.105, 0), (-0.07, 0.11, 0), (-0.075, 0.02, 0), (-0.045, 0.015, 0)], 0.005, tin, sides=6, bend=0.03
        )


def spray(room, at, turn):
    with room.at(at, turn):
        room.lathe(
            [(0.036, 0), (0.038, 0.006), (0.038, 0.13), (0.03, 0.155), (0.013, 0.17), (0.013, 0.185)],
            (0, 0, 0),
            room.paint('#e6e8ea', 0.35),
            sides=18,
        )
        room.cylinder(0.0385, 0.06, (0, 0.045, 0), room.paint(YELLOW, 0.5), sides=18)
        trigger = room.paint(ORANGE, 0.4)
        room.box(0.075, 0.026, 0.024, (0.012, 0.188, 0), trigger, bevel=0.004)
        room.cylinder(0.015, 0.02, (0, 0.176, 0), trigger, sides=12)
        room.box(0.009, 0.05, 0.016, (0.032, 0.146, 0), trigger, roll=12, bevel=0.002)


def can_of_spokes(room, at):
    rnd = room.random
    with room.at(at):
        cup(room, [(0.045, 0), (0.045, 0.13)], (0, 0, 0), room.metal('#aeb2b5', 0.35), 0.002, sides=20)
        room.cylinder(0.0456, 0.06, (0, 0.03, 0), room.paint(ORANGE, 0.5), sides=20)
        pairs = []
        for _ in range(16):
            a, b = rnd.uniform(0, 360), rnd.uniform(0, 360)
            low, top = Vector((0.03 * cos(a), 0.006, 0.03 * sin(a))), Vector((0.05 * cos(b), 0.29, 0.05 * sin(b)))
            pairs.append((low, low.lerp(top, rnd.uniform(0.9, 1.05))))
        sticks(room, pairs, 0.0014, room.metal('#ccd0d3', 0.3), sides=3)


def chain_tray(room, at, turn):
    tray, links = room.paint('#2c3a3f', 0.5), room.metal('#9a948a', 0.35)
    with room.at(at, turn):
        room.box(0.2, 0.004, 0.14, (0, 0, 0), tray)
        for x, z, w, d in (
            (0, 0.068, 0.2, 0.004), (0, -0.068, 0.2, 0.004), (0.098, 0, 0.004, 0.132), (-0.098, 0, 0.004, 0.132)
        ):
            room.box(w, 0.02, d, (x, 0.004, z), tray)
        loop = [(0.05 - 0.00075 * i, 24 * i) for i in range(40)]
        room.tube([(r * cos(a) - 0.02, 0.0085, r * sin(a)) for r, a in loop], 0.0042, links, sides=4)
        for i, r in enumerate((0.024, 0.021, 0.018)):
            washer(
                room,
                0.009,
                teeth(13 - i, r - 0.002, r + 0.002),
                0.003,
                (0.062, 0.0062 + 0.004 * i, 0.02),
                room.metal('#8f9498', 0.35),
                smooth=None,
                tilt=90,
            )


def rag(room, at):
    """A cloth somebody has wiped his hands on. Its edge lies on the bench, so it needs no thickness."""
    rnd, n = room.random, 9
    bumps = [
        (rnd.uniform(-0.09, 0.09), rnd.uniform(-0.07, 0.07), rnd.uniform(0.02, 0.05), rnd.uniform(0.012, 0.03))
        for _ in range(9)
    ]
    points = []
    for i in range(n):
        for k in range(n):
            u, v = i / (n - 1) * 2 - 1, k / (n - 1) * 2 - 1
            x, z = u * 0.12 + 0.012 * math.sin(5 * v), v * 0.09 + 0.012 * math.sin(4 * u + 1)
            y = sum(h * math.exp(-((x - a) ** 2 + (z - b) ** 2) / (2 * w * w)) for a, b, w, h in bumps)
            points.append((x, 0.0008 + y * (1 - u**4) * (1 - v**4), z))
    faces = [
        (i * n + k, i * n + k + 1, (i + 1) * n + k + 1, (i + 1) * n + k) for i in range(n - 1) for k in range(n - 1)
    ]
    mesh = room.mesh(points, faces)
    if mesh.polygons[0].normal.y < 0:
        mesh.flip_normals()
    room.add(mesh, at, room.mottled('#c8502a', '#7d2f1c', 14, 0.7, 0.9), smooth=70, turn=20)


# --- the tool wall ----------------------------------------------------------------------------------------------------


class Hung:
    """One tool on the board. Whatever it is made of is painted behind it as well, a little larger."""

    layer = 0

    def __init__(self, room, x, y, there=True):
        self.room, self.x, self.y, self.there = room, x, y, there

    def shadow(self, outline):
        Hung.layer = (Hung.layer + 1) % 12
        mesh = self.room.mesh([(self.x + x, self.y + y, 0) for x, y in outline], [tuple(range(len(outline)))])
        self.room.add(mesh, (0, 0, 0.0008 + 0.0001 * Hung.layer), self.room.paint(INK, 0.7))

    def bar(self, a, b, mat, wide, end=None, thick=0.006, up=0.008, **how):
        self.shadow(strip(a, b, wide, end, 0.009))
        if self.there:
            cutout(self.room, strip(a, b, wide, end), thick, (self.x, self.y, up), mat, **how)

    def plate(self, outline, mat, thick=0.006, up=0.008, shadow=None, **how):
        self.shadow(shadow or outline)
        if self.there:
            cutout(self.room, outline, thick, (self.x, self.y, up), mat, **how)

    def rod(self, points, r, mat, up=0.016, sides=8, **how):
        for a, b in zip(points, points[1:]):
            self.shadow(strip(a, b, 2 * r, None, 0.009))
        if self.there:
            self.room.tube([(self.x + x, self.y + y, up) for x, y in points], r, mat, sides=sides, **how)

    def grip(self, a, b, r, mat, up=0.017, waist=0.85):
        """A turned handle: thick, a waist, thick again."""
        self.shadow(strip(a, b, 2 * r, None, 0.009))
        if not self.there:
            return
        a, b = Vector((*a, 0)), Vector((*b, 0))
        long = (b - a).length
        with aimed(self.room, Vector((self.x, self.y, up)) + a, b - a):
            line = [
                (r * 0.7, 0),
                (r, long * 0.08),
                (r, long * 0.35),
                (r * waist, long * 0.6),
                (r, long * 0.85),
                (r * 0.7, long),
            ]
            self.room.lathe(line, (0, 0, 0), mat, sides=10)

    def peg(self, x, y):
        self.room.cylinder(0.0035, 0.034, (self.x + x, self.y + y, 0), self.room.paint(INK, 0.4), sides=6, tilt=90)


def spanner(room, x, top, long, there=True):
    steel, tool = room.metal('#c2c6ca', 0.22), Hung(room, x, top - long, there)
    ring, jaw = 0.068 * long + 0.004, 0.088 * long + 0.005
    tool.bar((0, ring * 1.6), (0, long - jaw * 1.7), steel, 0.05 * long + 0.003, 0.058 * long + 0.003, 0.005)
    tool.shadow(disc(0, ring, ring + 0.009))
    tool.shadow(disc(0, long - jaw, jaw + 0.009))
    if there:
        washer(room, ring * 0.58, ring, 0.008, (x, top - long + ring, 0.012), steel, sides=16)
        gap, turn = 0.42 * jaw, 15
        edge = [(jaw * sin(t), jaw * cos(t)) for t in range(28, 333, 19)] + [(-gap, -0.1 * jaw), (gap, -0.1 * jaw)]
        edge = [(a * cos(turn) + b * sin(turn), b * cos(turn) - a * sin(turn) + long - jaw) for a, b in edge]
        cutout(room, edge, 0.007, (x, top - long, 0.0085), steel)
    tool.peg(0, ring * 1.1)


def screwdriver(room, x, top, long, color, there=True):
    tool, grip = Hung(room, x, top, there), 0.095
    tool.rod([(0, -grip), (0, -long)], 0.0032, room.metal('#cfd3d6', 0.2), sides=6)
    tool.grip((0, -grip), (0, 0), 0.0145, room.paint(color, 0.35))


def pliers(room, x, top, long, color, nose, there=True):
    """`nose` is how far it reaches past the pivot, as a share of its length."""
    steel, grip = room.metal('#9ba0a5', 0.3), room.paint(color, 0.45)
    tool, pivot = Hung(room, x, top, there), -nose * long
    for side in (-1, 1):
        tool.bar((side * 0.011, pivot - 0.012), (side * 0.004, 0), steel, 0.02, 0.009, 0.009)
        tool.rod(
            [(side * 0.008, pivot - 0.01), (side * 0.028, pivot - 0.3 * long), (side * 0.02, -long)],
            0.0068,
            grip,
            sides=8,
            bend=0.04,
        )
    tool.plate(disc(0, pivot - 0.006, 0.017), steel, 0.014, 0.007)
    tool.peg(0, pivot - 0.034)


def hammer(room, x, top, long, head, handle, there=True):
    tool = Hung(room, x, top, there)
    tool.grip((0, -long), (0, -0.01), 0.0125, handle, 0.024, 0.8)
    steel = isinstance(head, float)
    tool.shadow(strip((-0.055, -0.012), (0.055, -0.012), 0.032 if steel else 0.05, None, 0.009))
    if not there:
        return
    metal = room.metal('#a4a9ad', 0.28)
    if steel:
        room.cylinder(0.015, 0.03, (x + 0.055, top - 0.012, 0.024), metal, sides=12, roll=90)
        room.box(0.05, 0.028, 0.028, (x, top - 0.026, 0.024), metal, bevel=0.005)
        room.ball(0.014, (x - 0.036, top - 0.012, 0.024), metal, sides=12)
    else:
        room.cylinder(0.025, 0.1, (x + 0.05, top - 0.012, 0.028), room.paint(RUBBER, 0.8), sides=16, roll=90)


def hacksaw(room, x, y):
    tool, steel = Hung(room, x, y), room.metal('#b9bdc1', 0.25)
    tool.rod([(-0.15, 0), (-0.15, 0.085), (0.14, 0.085), (0.14, 0.0)], 0.0055, room.paint(INK, 0.4), bend=0.025)
    tool.bar((-0.155, -0.002), (0.145, -0.002), steel, 0.013, thick=0.0016, up=0.015)
    tool.grip((0.165, -0.055), (0.15, 0.06), 0.015, room.paint(ORANGE, 0.4))


def tools(room):
    """The board over the bench, where everything has its own shape painted behind it."""

    def holes(n):
        apart = n.add('ShaderNodeSeparateXYZ')
        n.link(n.where(), apart, 0)
        squares = [n.math('POWER', n.math('PINGPONG', apart.outputs[axis], 0.0125), 2) for axis in 'XY']
        far = n.math('SQRT', n.math('ADD', *squares))
        grain = noise(n, 5)
        n.color(
            n.scale(n.blend('#dcb780', '#c89d63', n.range(grain, 0.35, 0.65)), n.range(far, 0.0026, 0.0036, 0.35, 1))
        )

    wide, tall = 1.26, 1.12
    chrome, dark = room.metal(CHROME, 0.2), room.metal('#7f8488', 0.35)
    ash = room.wood('#d9ac6d', '#b98a4d', along='y', scale=1.0, rough=0.5)
    for x in (-0.5, 0.5):
        room.box(0.05, tall - 0.06, 0.02, (2.39 + x, 1.29, BACK + 0.01), birch(room))
    with room.at((2.39, 1.26, BACK + 0.038)):
        room.box(wide, tall, 0.018, (0, 0, -0.009), room.nodes('pegs', holes, BIRCH, 0.6), bevel=0.002, detail=1.3)
        for i, long in enumerate((0.3, 0.275, 0.25, 0.228, 0.207, 0.187, 0.168, 0.15)):
            spanner(room, -0.565 + 0.064 * i, 1.06, long, there=i != 4)
        hammer(room, 0.03, 1.05, 0.3, 1.0, ash)
        hammer(room, 0.19, 1.05, 0.3, None, ash)
        hacksaw(room, 0.44, 0.96)
        for i, (long, color) in enumerate(
            ((0.24, ORANGE), (0.22, YELLOW), (0.2, ORANGE), (0.235, INK), (0.2, YELLOW), (0.17, INK))
        ):
            screwdriver(room, -0.565 + 0.056 * i, 0.68, long, color)
        pliers(room, -0.17, 0.68, 0.21, ORANGE, 0.28)
        pliers(room, -0.06, 0.68, 0.19, YELLOW, 0.2)
        pliers(room, 0.05, 0.69, 0.24, INK, 0.2)
        # An adjustable spanner.
        tool = Hung(room, 0.17, 0.42)
        tool.bar((0, 0), (0, 0.2), chrome, 0.024, 0.03, 0.009, bevel=0.002)
        tool.plate(
            [
                (-0.03, 0.185),
                (0.03, 0.185),
                (0.036, 0.215),
                (0.036, 0.262),
                (0.018, 0.268),
                (0.014, 0.225),
                (-0.006, 0.22),
                (-0.012, 0.268),
                (-0.034, 0.25),
            ],
            chrome,
            0.013,
            0.007,
            shadow=strip((0, 0.19), (0, 0.262), 0.07, None, 0.009),
        )
        # A chain whip: a bar with a tail of chain, to hold a sprocket still.
        tool = Hung(room, 0.3, 0.37)
        tool.bar((0, 0), (0, 0.31), room.paint(INK, 0.35), 0.026, thick=0.006)
        tool.rod([(0, 0.3), (0.05, 0.29), (0.062, 0.2), (0.04, 0.1)], 0.0055, dark, sides=6, bend=0.04)
        # Cable cutters.
        tool = Hung(room, 0.45, 0.68)
        for side in (-1, 1):
            tool.rod(
                [(side * 0.006, -0.06), (side * 0.03, -0.12), (side * 0.026, -0.27)],
                0.0085,
                room.paint(ORANGE, 0.45),
                bend=0.05,
            )
            tool.bar((side * 0.004, -0.07), (side * 0.013, 0), dark, 0.018, 0.012, 0.008)
        tool.plate(disc(0, -0.062, 0.018), dark, 0.016, 0.006)
        # Tape on one peg, one roll over another.
        for i, (color, r) in enumerate(((YELLOW, 0.045), (WHITE, 0.041), (INK, 0.037))):
            washer(room, 0.024, r, 0.02, (0.56, 0.6 - 0.002 * i, 0.012 + 0.021 * i), room.paint(color, 0.45), sides=20)
        room.cylinder(0.006, 0.085, (0.56, 0.62, 0), room.paint(INK, 0.4), sides=8, tilt=90)
        # Bottom row: keys in a block, levers, thin spanners, a rule.
        room.box(0.23, 0.024, 0.03, (-0.47, 0.29, 0.016), ash, bevel=0.003)
        for i in range(7):
            r, long = 0.0046 - 0.00042 * i, 0.15 - 0.013 * i
            x = -0.565 + 0.031 * i
            room.tube(
                [(x, 0.325, 0.016), (x, 0.325 - long, 0.016), (x + 0.03, 0.319 - long, 0.016)],
                r,
                dark,
                sides=6,
                bend=0.008,
            )
        for i, color in enumerate((YELLOW, YELLOW, ORANGE)):
            tool = Hung(room, -0.26 + 0.034 * i, 0.16, there=i != 1)
            tool.bar((0, 0), (0, 0.13), room.paint(color, 0.4), 0.021, 0.014, 0.007, bevel=0.002)
            tool.peg(0, 0.02)
        for i in range(3):
            tool = Hung(room, -0.09 + 0.05 * i, 0.13)
            tool.bar((0, 0.02), (0, 0.17), room.metal('#a7abaf', 0.25), 0.017, 0.017, 0.003)
            tool.plate(disc(0, 0.17, 0.018, 12), room.metal('#a7abaf', 0.25), 0.003, 0.0085)
            tool.peg(0, 0.035)
        tool = Hung(room, 0.12, 0.09)
        tool.bar((0, 0), (0.44, 0), chrome, 0.03, thick=0.002)
        sticks(
            room,
            [
                ((0.135 + 0.02 * i, 0.088, 0.0095), (0.135 + 0.02 * i, 0.103 - 0.005 * (i % 2), 0.0095))
                for i in range(21)
            ],
            0.0007,
            room.paint(INK, 0.6),
            sides=3,
        )
        tool = Hung(room, 0.17, 0.2)
        tool.bar((0, 0), (0.17, 0), ash, 0.024, 0.02, 0.012, bevel=0.003)
        tool.bar((0.165, 0), (0.25, 0), room.paint('#2b2420', 0.9), 0.034, thick=0.024, up=0.006)
        tool = Hung(room, 0.5, 0.17)
        for side in (-1, 1):
            tool.bar((side * 0.012, 0.06), (-side * 0.008, 0.2), chrome, 0.016, 0.006, 0.003, 0.009 + 0.003 * side)
            tool.shadow(disc(side * 0.022, 0.035, 0.033))
            washer(room, 0.013, 0.024, 0.009, (0.5 + side * 0.022, 0.205, 0.013), room.paint(ORANGE, 0.4), sides=16)


def work_lamp(room):
    """On two arms from the end of the bench. Its bulb is dark in the room, and one more piece shows it lit."""
    black, dull = room.paint(INK, 0.4), room.metal('#a9adb1', 0.3)
    foot, elbow, head = Vector((1.56, BENCH, -2.62)), Vector((1.78, 1.37, -2.77)), Vector((1.56, 1.49, -2.27))
    room.box(0.07, 0.03, 0.08, foot, black, bevel=0.004)
    room.box(0.05, 0.012, 0.07, foot - Vector((0.0, 0.075, 0)), black)
    room.box(0.012, 0.1, 0.05, foot + Vector((-0.074, -0.075, 0)), black)
    room.box(0.05, 0.012, 0.05, foot + Vector((-0.055, 0.012, 0)), black)
    room.box(0.05, 0.012, 0.05, foot + Vector((-0.055, -0.075, 0)), black)
    room.cylinder(0.014, 0.06, foot + Vector((0, 0.028, 0)), dull, sides=12)
    start = foot + Vector((0, 0.08, 0))
    for off in (-0.013, 0.013):
        room.tube([start + Vector((off, 0, 0)), elbow + Vector((off, 0, 0))], 0.006, dull, sides=8)
        room.tube([elbow + Vector((0, off, 0)), head + Vector((0, off + 0.02, 0))], 0.006, dull, sides=8)
    for spot in (start, elbow):
        room.cylinder(0.024, 0.05, spot - Vector((0.025, 0, 0)), black, sides=14, roll=-90)
    along = Vector((0.55, 0.62, -0.38)).normalized()
    with aimed(room, head - along * 0.1, along):
        line = [(0.088, -0.045), (0.082, -0.01), (0.056, 0.06), (0.036, 0.085), (0, 0.09)]
        bell(room, line, (0, 0, 0), room.paint(ORANGE, 0.3, 0.5), room.paint('#f0eee8', 0.4), sides=28)
        room.cylinder(0.026, 0.05, (0, 0.088, 0), black, sides=14)
        room.cylinder(0.008, 0.02, (0, 0.136, 0), room.paint(YELLOW, 0.4), sides=10)
        bulb = [(0, -0.012), (0.018, -0.006), (0.026, 0.012), (0.022, 0.034), (0.013, 0.05), (0.013, 0.07), (0, 0.07)]
        room.lathe(bulb, (0, 0, 0), room.paint('#e8e6df', 0.3), sides=14)
        with room.moving((0, 0, 0), thing='lamp', when='on'):
            glow = backdrop(room, 'lamp on', lambda n: n.rgb((2.0, 1.6, 0.95)))
            warm = backdrop(room, 'lining on', lambda n: n.rgb((1.8, 1.0, 0.42)))
            # Only half a millimetre off the dark ones, or each would hide the other from the bake.
            room.lathe([(r + 0.0005 if r else 0, y) for r, y in bulb], (0, 0, 0), glow, sides=14)
            skin = [(max(0, r - 0.0005), y - 0.0004) for r, y in line[::-1]]
            skin += [(r + 0.0008 if r else 0, y + 0.0008) for r, y in line]
            room.lathe(skin, (0, 0, 0), warm, sides=28)
    room.tube(
        [
            elbow,
            elbow + Vector((0.03, 0.03, -0.06)),
            start + Vector((0.07, 0.03, -0.05)),
            foot + Vector((0.08, 0.004, -0.1)),
            (1.62, BENCH + 0.004, -3.1),
            (1.62, 1.02, BACK + 0.01),
        ],
        0.0035,
        black,
        sides=6,
        bend=0.05,
    )


# --- on the walls -----------------------------------------------------------------------------------------------------


def socket(room, at, turn=0):
    white, black = room.paint('#e9e7e1', 0.4), room.paint(INK, 0.5)
    with room.at(at, turn):
        room.box(0.15, 0.086, 0.012, (0, 0, 0.006), white, bevel=0.003)
        for x in (-0.037, 0.037):
            for dx, dy in ((0, 0.03), (-0.011, 0.012), (0.011, 0.012)):
                room.box(0.005, 0.009, 0.001, (x + dx, dy + 0.01, 0.0122), black)


def sign(room):
    """A board on two hooks, over everybody's head."""
    black, cream = room.paint('#22262a', 0.55), room.paint(CREAM, 0.6)
    with room.at((0, 2.5, BACK)):
        room.box(2.02, 0.34, 0.025, (0, 0, 0.03), black, bevel=0.004)
        for y in (0.018, 0.314):
            room.box(1.96, 0.008, 0.002, (0, y, 0.0433), room.paint(ORANGE, 0.5))
        with finely(room, 3):
            room.letters('PUNCTURES MENDED', 0.128, (0, 0.105, 0.0425), cream, depth=0.006)
        for x in (-0.8, 0.8):
            room.box(0.03, 0.05, 0.036, (x, 0.32, 0.018), room.metal('#8d9195', 0.4))


def clock(room, at):
    black, cream = room.paint(INK, 0.35), room.paint('#f3efe4', 0.5)
    with room.at(at):
        room.cylinder(0.17, 0.03, (0, 0, 0), black, sides=36, tilt=90)
        washer(room, 0.152, 0.175, 0.02, (0, 0, 0.04), black, sides=36)
        room.cylinder(0.153, 0.002, (0, 0, 0.03), cream, sides=36, tilt=90)
        marks = []
        for i in range(12):
            r = 0.113 if i % 3 else 0.1
            marks.append(
                ((r * sin(30 * i), r * cos(30 * i), 0.0335), (0.138 * sin(30 * i), 0.138 * cos(30 * i), 0.0335))
            )
        sticks(room, marks, 0.0035, black)
        for a, long, wide, z in ((9.35 * 30, 0.082, 0.013, 0.036), (0.35 * 360, 0.12, 0.009, 0.0385)):
            cutout(
                room,
                strip((-0.02 * sin(a), -0.02 * cos(a)), (long * sin(a), long * cos(a)), wide, wide * 0.6),
                0.0015,
                (0, 0, z),
                black,
            )
        with room.moving((0, 0, 0.041), spin=(0, 0, -math.pi / 30)):
            cutout(room, strip((0, -0.035), (0, 0.128), 0.005, 0.003), 0.0012, (0, 0, 0), room.paint(ORANGE, 0.4))
            room.cylinder(0.008, 0.004, (0, 0, 0), room.paint(ORANGE, 0.4), sides=12, tilt=90)


def hooks(room):
    """A rail high on the back wall for the wheels that wait, and a peg for the tyres."""
    steel = room.metal('#8d9195', 0.4)
    y = 3.08
    room.box(1.95, 0.05, 0.012, (-2.12, y, BACK + 0.006), steel, bevel=0.002)
    for i, (x, R, tyre, walls) in enumerate(
        (
            (-2.75, 0.34, RUBBER, WALL),
            (-2.22, 0.33, '#3a3d40', None),
            (-1.72, 0.29, RUBBER, '#d8d2c4'),
            (-1.32, 0.23, RUBBER, WALL),
        )
    ):
        z = BACK + 0.075 + 0.05 * (i % 2)
        room.tube(
            [(x, y + 0.025, BACK + 0.01), (x, y + 0.025, z), (x, y - 0.012, z + 0.02)],
            0.006,
            steel,
            sides=6,
            bend=0.015,
        )
        with room.at((x, y + 0.018 - (R - 0.052), z), 0):
            with leaning(room, (0, 0, 0), (12, 47, -20, 5)[i]):
                wheel(room, R, spokes=(28, 24, 20, 16)[i], sides=40, thick=6, tyre=tyre, walls=walls, detail=0.8)


def tyres(room, at, sizes, turn=0):
    """Tyres on one peg, the largest at the wall."""
    steel = room.metal('#8d9195', 0.4)
    with room.at(at, turn):
        room.tube(
            [(0, 0, 0), (0, 0, 0.05 * len(sizes) + 0.03), (0, 0.03, 0.05 * len(sizes) + 0.045)],
            0.009,
            steel,
            sides=8,
            bend=0.02,
        )
        for i, (r, color) in enumerate(sizes):
            sag = r - 0.024
            room.ring(
                r,
                0.0185,
                (0.012 * (-1) ** i, -sag, 0.03 + 0.046 * i),
                room.paint(color, 0.8),
                sides=40,
                thick=6,
                tilt=90 + (i % 3 - 1) * 1.2,
                detail=0.8,
            )


def pendant(room, at, watts, drop):
    black = room.paint(INK, 0.4)
    x, y, z = at
    line = [(0.2, 0), (0.185, 0.02), (0.11, 0.09), (0.06, 0.13), (0.045, 0.17), (0, 0.175)]
    bell(room, line, at, room.paint(YELLOW, 0.3, 0.5), room.paint('#f4f1ea', 0.4), 0.004, sides=36)
    room.cylinder(0.034, 0.05, (x, y + 0.176, z), black, sides=14)
    room.tube([(x, y + 0.22, z), (x, y + drop, z)], 0.0045, black, sides=6)
    room.cylinder(0.05, 0.025, (x, y + drop - 0.025, z), black, sides=16)
    room.ball(0.036, (x, y + 0.05, z), room.glow('#ffdca6', 2.0), sides=14)
    # High in its shade, so that it lights what is under it and leaves the top of the wall alone.
    room.lamp((x, y + 0.1, z), watts, '#ffc37a', 0.07)


def spools(room, at, turn):
    """Cable and its sleeving, by the metre, on a bar over the chest."""
    black, steel, card = room.paint(INK, 0.5), room.metal('#8d9195', 0.4), room.paint('#c9a26e', 0.8)
    with room.at(at, turn):
        for x in (-0.42, 0.42):
            room.box(0.03, 0.05, 0.16, (x, -0.025, 0.08), black, bevel=0.004)
        room.tube([(-0.45, 0, 0.12), (0.45, 0, 0.12)], 0.009, steel, sides=6)
        for i, color in enumerate((INK, ORANGE, '#d8d5cc', YELLOW, INK)):
            x, full = -0.3 + 0.15 * i, (0.058, 0.066, 0.05, 0.062, 0.06)[i]
            for dx in (-0.042, 0.047):
                room.cylinder(0.078, 0.005, (x + dx, 0, 0.12), card, sides=20, roll=90)
            wound = [(full - 0.004 * (k % 2), 0.084 * k / 8) for k in range(9)]
            sleeve = room.paint(color, 0.45)
            room.lathe(wound, (x + 0.042, 0, 0.12), sleeve, sides=16, roll=90)
            loose = [
                (x, 0.01, 0.12 + full),
                (x + 0.004, -0.09, 0.125 + full),
                (x + 0.02, -0.16 - 0.05 * (i * 2 % 3), 0.11 + full),
            ]
            room.tube(loose, 0.004, sleeve, sides=5, bend=0.05)


def bottles(room, at, turn):
    """Oils on the window sill, one for dry roads, one for wet ones, and one that is nearly empty."""
    with room.at(at, turn):
        for i, (x, z, r, h, color) in enumerate(
            ((0, 0, 0.022, 0.1, ORANGE), (0.075, 0.016, 0.026, 0.13, '#f1efe8'), (0.145, -0.012, 0.022, 0.09, YELLOW))
        ):
            line = [(r * 0.9, 0), (r, 0.004), (r, h * 0.72), (r * 0.42, h * 0.86), (r * 0.42, h)]
            room.lathe(line, (x, 0, z), room.paint(color, 0.3), sides=14)
            room.lathe(
                [(r * 0.5, 0), (r * 0.5, 0.012), (0.004, 0.022), (0.003, 0.05)],
                (x, h, z),
                room.paint(INK, 0.5),
                sides=10,
            )
            room.cylinder(r + 0.0006, h * 0.34, (x, h * 0.18, z), room.paint(INK if i else CREAM, 0.6), sides=14)


def pump(room, at, turn):
    """A floor pump, with its hose clipped to the handle."""
    black, yellow, dull = room.paint(INK, 0.5), room.paint(YELLOW, 0.35), room.metal('#a9adb1', 0.3)
    with room.at(at, turn):
        room.box(0.24, 0.018, 0.075, (0, 0, 0), black, bevel=0.005)
        room.cylinder(0.026, 0.03, (0, 0.016, 0), black, sides=16)
        room.cylinder(0.019, 0.47, (0, 0.04, 0), yellow, sides=16)
        room.cylinder(0.023, 0.03, (0, 0.5, 0), black, sides=16)
        room.cylinder(0.0055, 0.1, (0, 0.53, 0), dull, sides=8)
        room.tube(
            [(-0.12, 0.625, 0), (-0.03, 0.635, 0), (0.03, 0.635, 0), (0.12, 0.625, 0)],
            0.0135,
            room.wood(OAK, '#6d4a28', along='x'),
            sides=10,
            bend=0.02,
        )
        room.cylinder(0.036, 0.022, (0, 0.09, 0.018), black, sides=20, tilt=90)
        room.cylinder(0.03, 0.002, (0, 0.09, 0.04), room.paint('#f3efe4', 0.4), sides=20, tilt=90)
        room.tube(
            [
                (0.02, 0.05, 0),
                (0.09, 0.05, 0.01),
                (0.15, 0.2, 0.02),
                (0.13, 0.5, 0.01),
                (0.075, 0.6, 0.012),
                (0.045, 0.52, 0.018),
                (0.028, 0.44, 0.02),
            ],
            0.0062,
            black,
            sides=8,
            bend=0.09,
        )


def chest(room):
    """A tall chest of drawers for the tools that have no place on the wall."""
    yellow, black, dull = room.paint(YELLOW, 0.3, 0.4), room.paint(INK, 0.4), room.metal('#a9adb1', 0.3)
    with room.at((LEFT + 0.03, 0, -2.08), 90):
        for x in (-0.3, 0.3):
            for z in (0.07, 0.4):
                room.cylinder(0.045, 0.03, (x + 0.015, 0.045, z), black, sides=16, roll=90)
                room.box(0.05, 0.03, 0.06, (x, 0.09, z), dull)
        rails = ((0, 0.032), (0.26, 0.022), (0.44, 0.022), (0.57, 0.022), (0.7, 0.022), (0.825, 0.025))
        carcass(room, 0.7, 0.85, 0.46, rails, (0, 0.118, 0), yellow, 0.04)
        room.box(0.7, 0.025, 0.48, (0, 0.968, 0.24), black, bevel=0.004)
        rails = ((0, 0.027), (0.135, 0.022), (0.235, 0.022), (0.335, 0.022), (0.43, 0.03))
        carcass(room, 0.66, 0.46, 0.38, rails, (0, 0.993, 0.01), yellow, 0.02)
        rows = [(0.15, 0.24, 0.462), (0.4, 0.17, 0.462), (0.58, 0.12, 0.462), (0.71, 0.12, 0.462), (0.84, 0.115, 0.462)]
        rows += [(1.02, 0.12, 0.392), (1.15, 0.09, 0.392), (1.25, 0.09, 0.392), (1.35, 0.085, 0.392)]
        for y, h, z in rows:
            room.box(0.62, h - 0.012, 0.012, (0, y, z), yellow, bevel=0.003)
            room.box(0.56, 0.02, 0.016, (0, y + h - 0.042, z + 0.012), dull, bevel=0.003)
        room.tube(
            [(-0.36, 0.8, 0.12), (-0.41, 0.8, 0.12), (-0.41, 0.8, 0.36), (-0.36, 0.8, 0.36)], 0.011, dull, bend=0.02
        )
        # On top of it.
        radio(room, (0.12, 1.453, 0.2), -8)
        carton(room, (-0.18, 1.453, 0.19), 6, 0.2, 0.12, 0.16)


def radio(room, at, turn):
    body, black, dull = room.paint('#d9cdb4', 0.45), room.paint(INK, 0.6), room.metal('#a9adb1', 0.3)
    with room.at(at, turn):
        room.box(0.27, 0.16, 0.08, (0, 0, 0), body, bevel=0.012)
        room.box(0.13, 0.12, 0.004, (-0.055, 0.02, 0.04), black, bevel=0.001)
        for i in range(6):
            room.box(0.126, 0.007, 0.004, (-0.055, 0.03 + 0.018 * i, 0.043), body)
        room.cylinder(0.026, 0.012, (0.075, 0.05, 0.04), dull, sides=18, tilt=90)
        room.box(0.085, 0.026, 0.004, (0.075, 0.1, 0.04), room.paint('#f0a040', 0.3))
        room.tube([(-0.1, 0.155, 0), (-0.1, 0.2, 0), (0.1, 0.2, 0), (0.1, 0.155, 0)], 0.006, black, sides=6, bend=0.02)
        room.tube([(0.12, 0.15, -0.03), (0.2, 0.42, -0.035)], 0.0022, dull, sides=5)


def carton(room, at, turn, w, h, d, color='#b98d5c'):
    card = room.mottled(color, '#a67b4b', 3, 0.5, 0.85)
    with room.at(at, turn):
        room.box(w, h, d, (0, 0, 0), card, bevel=0.002)
        room.box(0.045, 0.0008, d + 0.001, (0, h, 0), room.paint('#cda677', 0.35))
        room.box(0.045, h * 0.3, d + 0.0016, (0, h * 0.7 + 0.0004, 0), room.paint('#cda677', 0.35))


def stool(room, at, turn=0):
    black = room.paint(INK, 0.4)
    with room.at(at, turn):
        room.lathe(
            [(0.15, 0.435), (0.172, 0.44), (0.178, 0.452), (0.172, 0.466), (0.15, 0.47)],
            (0, 0, 0),
            room.paint(ORANGE, 0.4),
            sides=32,
        )
        for i in range(4):
            a = 45 + 90 * i
            room.tube([(0.1 * cos(a), 0.437, 0.1 * sin(a)), (0.185 * cos(a), 0.012, 0.185 * sin(a))], 0.011, black)
            room.cylinder(0.015, 0.02, (0.185 * cos(a), 0, 0.185 * sin(a)), room.paint(RUBBER, 0.8), sides=8)
        room.ring(0.155, 0.007, (0, 0.17, 0), black, sides=28, thick=6)


def radiator(room, at, turn, sections=13):
    white = room.paint('#e4e1d8', 0.4)
    with room.at(at, turn):
        for i in range(sections):
            room.box(0.044, 0.58, 0.1, ((i - (sections - 1) / 2) * 0.052, 0.1, 0.08), white, bevel=0.012, detail=1.2)
        for y in (0.16, 0.62):
            room.tube([(-sections * 0.026 - 0.05, y, 0.08), (sections * 0.026 + 0.02, y, 0.08)], 0.013, white)
        for x in (-sections * 0.026 - 0.05,):
            room.tube([(x, 0, 0.08), (x, 0.62, 0.08)], 0.011, white)
        for x in (-0.25, 0.25):
            room.box(0.03, 0.1, 0.08, (x, 0, 0.08), white)


def window_seat(room):
    """Where people wait for their bicycles: a plywood bench under the second window."""
    ply, edge, a, b = birch(room, 'x'), plies(room), 0.5, 2.0
    with room.at((RIGHT - 0.024, 0, (a + b) / 2), -90):
        long = b - a
        room.box(long, 0.036, 0.42, (0, 0.434, 0.21), ply, bevel=0.003)
        room.box(long, 0.03, 0.003, (0, 0.437, 0.4215), edge)
        for x in (-long / 2 + 0.06, 0.0, long / 2 - 0.06):
            room.box(0.03, 0.434, 0.36, (x, 0, 0.2), ply)
            room.box(0.024, 0.434, 0.002, (x, 0, 0.381), edge)
        room.box(long - 0.12, 0.02, 0.34, (0, 0.07, 0.19), ply)
        carton(room, (-0.42, 0.09, 0.19), 5, 0.34, 0.2, 0.26)
        carton(room, (-0.38, 0.29, 0.2), -9, 0.22, 0.09, 0.2, '#c9a26e')
        helmet(room, (0.24, 0.09, 0.2), 60, WHITE)
        helmet(room, (0.52, 0.09, 0.19), 110, YELLOW)
        cushion = room.mottled(YELLOW, '#d8921a', 20, 0.6, 0.9)
        room.box(0.36, 0.06, 0.34, (0.52, 0.47, 0.2), cushion, bevel=0.022, turn=4)


def helmet(room, at, turn, color):
    shell, black = room.paint(color, 0.3, 0.5), room.paint(RUBBER, 0.7)
    with posed(
        room, Matrix.Translation(at) @ Matrix.Rotation(math.radians(turn), 4, 'Y') @ Matrix.Diagonal((1.3, 1, 1, 1))
    ):
        dome = [(0.092 * cos(t), 0.028 + 0.112 * sin(t)) for t in range(0, 91, 18)]
        room.lathe([(0, 0.01), (0.08, 0.0), (0.09, 0.012), *dome], (0, 0, 0), shell, sides=18)
        for side in (-1, 0, 1):
            vent = [
                (
                    0.096 * cos(t) * cos(24 * side),
                    0.028 + 0.1135 * sin(t),
                    0.096 * cos(t) * sin(24 * side) + 0.02 * side * sin(t),
                )
                for t in range(28, 153, 25)
            ]
            room.tube(vent, 0.0055, black, sides=5)


def plant(room, at, size, blades=9):
    """Upright leaves in a clay pot."""
    rnd = room.random
    leaf = room.mottled('#2f6b3c', '#8db45c', 16, 0.7, 0.45)
    with posed(room, Matrix.Translation(at) @ Matrix.Rotation(rnd.uniform(0, 6), 4, 'Y') @ Matrix.Scale(size, 4)):
        cup(
            room,
            [(0.055, 0), (0.072, 0.105), (0.08, 0.105), (0.08, 0.13)],
            (0, 0, 0),
            room.mottled('#b5603a', '#c97a50', 9, 0.6, 0.8),
            0.006,
            sides=18,
        )
        room.cylinder(0.07, 0.004, (0, 0.112, 0), room.paint('#3a2a20', 0.95), sides=18)
        for i in range(blades):
            a, lean, long = 137.5 * i, 0.03 + 0.012 * i, rnd.uniform(0.24, 0.4)
            out, side = Vector((cos(a), 0, sin(a))), Vector((-sin(a), 0, cos(a)))
            rings = []
            for t, w in ((0, 0.6), (0.35, 1), (0.75, 0.75), (1, 0.06)):
                middle = out * (0.012 + 0.004 * i + lean * 4 * long * t * t) + Vector((0, 0.11 + long * t, 0))
                rings.append(
                    [middle + side * 0.021 * w, middle + out * 0.004, middle - side * 0.021 * w, middle - out * 0.004]
                )
            loft(room, rings, leaf, smooth=30)


def hose_corner(room):
    """The compressor, and its hose on a drum over it."""
    black, dull, orange = room.paint(INK, 0.45), room.metal('#a9adb1', 0.3), room.paint(ORANGE, 0.45)
    with room.at((LEFT + 0.29, 0, -0.62), 90):
        tank = [
            (0, 0), (0.09, 0.012), (0.135, 0.045), (0.15, 0.09), (0.15, 0.53), (0.135, 0.575), (0.09, 0.608), (0, 0.62)
        ]
        room.lathe(tank, (-0.31, 0.25, 0), room.paint(YELLOW, 0.35, 0.3), sides=24, roll=-90)
        for x in (-0.2, 0.2):
            room.box(0.05, 0.11, 0.2, (x, 0, 0), black, bevel=0.004)
        room.box(0.36, 0.012, 0.18, (0, 0.395, 0), black)
        room.cylinder(0.075, 0.2, (-0.02, 0.485, 0), black, sides=18, roll=90)
        room.box(0.1, 0.13, 0.12, (0.09, 0.405, 0), dull, bevel=0.006)
        for i in range(4):
            room.box(0.13, 0.008, 0.15, (0.09, 0.44 + 0.024 * i, 0), dull)
        room.cylinder(0.05, 0.03, (0.09, 0.535, 0), black, sides=16)
        room.cylinder(0.026, 0.014, (-0.13, 0.33, 0.13), dull, sides=16, tilt=90)
        room.cylinder(0.022, 0.002, (-0.13, 0.33, 0.1445), room.paint('#f3efe4', 0.4), sides=16, tilt=90)
        room.tube([(0.15, 0.5, 0), (0.24, 0.5, 0), (0.24, 0.36, 0)], 0.008, dull, bend=0.04)
    with room.at((LEFT, 1.55, -0.62), 90):
        room.box(0.12, 0.3, 0.02, (0, -0.15, 0.01), black, bevel=0.003)
        room.cylinder(0.022, 0.16, (0, 0, 0.02), black, sides=12, tilt=90)
        washer(room, 0.03, 0.2, 0.006, (0, 0, 0.045), black, sides=28)
        washer(room, 0.188, 0.2, 0.008, (0, 0, 0.165), black, sides=28)
        washer(room, 0.02, 0.06, 0.008, (0, 0, 0.165), black, sides=20)
        for i in range(4):
            cutout(
                room,
                strip(
                    (0.05 * cos(90 * i + 20), 0.05 * sin(90 * i + 20)),
                    (0.192 * cos(90 * i + 20), 0.192 * sin(90 * i + 20)),
                    0.02,
                ),
                0.006,
                (0, 0, 0.162),
                black,
            )
        washer(room, 0.03, 0.15, 0.1, (0, 0, 0.105), black, sides=28)
        for i, (r, z) in enumerate(((0.165, 0.066), (0.165, 0.105), (0.165, 0.144), (0.18, 0.086), (0.18, 0.125))):
            room.ring(r, 0.0105, (0, 0, z), orange, sides=28, thick=6, tilt=90)
        hose = [
            (0.19, 0.0, 0.105),
            (0.19, -0.4, 0.11),
            (0.1, -0.72, 0.16),
            (-0.08, -0.62, 0.17),
            (-0.13, -0.95, 0.22),
            (-0.13, -1.18, 0.3),
        ]
        room.tube(hose, 0.0095, orange, sides=6, bend=0.16)


def shelves(room):
    """Stock and hopes: tyres, boxes, and things kept because they may still be good for something."""
    black, ply, edge = room.paint(INK, 0.45), birch(room), plies(room)
    wide, deep = 1.6, 0.4
    with room.at((LEFT + 0.03, 0, 1.0), 90):
        for x in (-wide / 2 + 0.02, wide / 2 - 0.02):
            for z in (0.02, deep - 0.02):
                room.box(0.035, 2.05, 0.035, (x, 0, z), black)
        for y in (0.12, 0.62, 1.1, 1.56, 2.0):
            room.box(wide - 0.075, 0.022, deep, (0, y, deep / 2), ply)
            room.box(wide - 0.075, 0.018, 0.002, (0, y + 0.002, deep + 0.001), edge)
        for x, y, turn, w, h, d in (
            (-0.5, 0.142, 3, 0.4, 0.3, 0.32),
            (0.0, 0.142, -4, 0.44, 0.36, 0.33),
            (0.5, 0.142, 2, 0.38, 0.24, 0.3),
            (0.49, 0.382, -7, 0.3, 0.14, 0.24),
            (-0.55, 1.122, -5, 0.28, 0.2, 0.26),
            (0.58, 1.582, 6, 0.26, 0.24, 0.28),
            (0.26, 1.582, -3, 0.3, 0.18, 0.28),
            (-0.5, 2.022, 4, 0.42, 0.26, 0.3),
        ):
            carton(room, (x, y, deep / 2 + 0.01), turn, w, h, d, '#b98d5c' if w > 0.29 else '#caa473')
        crate(room, (-0.46, 0.642, deep / 2), 3, w=0.46, h=0.2, d=0.33, full=True)
        for i in range(3):
            tin = room.paint((ORANGE, WHITE, YELLOW)[i], 0.4)
            room.cylinder(0.055, 0.12 + 0.02 * i, (0.0 + 0.14 * i, 0.642, 0.2 + 0.03 * (i % 2)), tin, sides=16)
            room.cylinder(
                0.057,
                0.006,
                (0.0 + 0.14 * i, 0.762 + 0.02 * i, 0.2 + 0.03 * (i % 2)),
                room.metal('#a9adb1', 0.35),
                sides=16,
            )
        helmet(room, (-0.2, 1.122, 0.21), 80, ORANGE)
        helmet(room, (0.1, 1.122, 0.2), 100, '#2f3a40')
        for i, r in enumerate((0.036, 0.036, 0.036)):
            room.cylinder(
                r, 0.2, (0.42 + 0.09 * i, 1.122, 0.2), room.paint(('#d9d5cb', YELLOW, '#d9d5cb')[i], 0.45), sides=14
            )
        room.box(0.14, 0.2, 0.2, (-0.6, 1.582, 0.2), room.paint('#39464d', 0.6), bevel=0.004)
        room.box(0.1, 0.24, 0.2, (-0.46, 1.582, 0.2), room.paint(ORANGE, 0.6), bevel=0.004)
        room.box(0.08, 0.22, 0.2, (-0.35, 1.582, 0.2), room.paint(CREAM, 0.6), bevel=0.004, roll=-4)


def notes(room, at, turn):
    """Jobs, each on its own card."""
    cork, wood = room.mottled('#b98a58', '#93683c', 60, 0.8, 0.9), room.wood(OAK, '#6d4a28', along='x')
    rnd = room.random
    with room.at(at, turn):
        room.box(1.0, 0.68, 0.014, (0, 0, 0.007), cork)
        for y in (-0.035, 0.68):
            room.box(1.07, 0.035, 0.026, (0, y, 0.013), wood, bevel=0.003)
        for x in (-0.5175, 0.5175):
            room.box(0.035, 0.68, 0.026, (x, 0, 0.013), wood, bevel=0.003)
        for i in range(12):
            x, y = -0.4 + 0.16 * (i % 6) + rnd.uniform(-0.015, 0.015), 0.38 - 0.32 * (i // 6) + rnd.uniform(-0.02, 0.02)
            color = ('#f3efe4', '#f6d77a', '#f3efe4', '#f0a873')[(i * 5) % 4]
            tilt = rnd.uniform(-5, 5)
            room.box(0.12, 0.17, 0.0016, (x, y, 0.0148), room.paint(color, 0.8), roll=tilt)
            lines = [
                ((x - 0.04, y + 0.05 + 0.022 * k, 0.0168), (x + rnd.uniform(0.0, 0.04), y + 0.05 + 0.022 * k, 0.0168))
                for k in range(4)
            ]
            sticks(room, lines, 0.0014, room.paint('#6b7076', 0.8), sides=3)
            room.ball(0.007, (x, y + 0.155, 0.02), room.paint((ORANGE, YELLOW, INK)[i % 3], 0.4), sides=8)


def doors(room):
    """The way in, wide enough for a bicycle, in the wall behind the visitor."""
    ply, black, dull = birch(room, 'y'), room.paint(INK, 0.45), room.metal('#a9adb1', 0.3)
    with room.at((0.1, 0, FRONT), 180):
        for x in (-0.9, 0.9):
            room.box(0.1, 2.42, 0.07, (x, 0, 0.035), black, bevel=0.004)
        room.box(1.9, 0.1, 0.07, (0, 2.405, 0.035), black, bevel=0.004)
        room.box(0.05, 2.4, 0.01, (0, 0.012, 0.043), black, bevel=0.002)
        room.box(1.7, 0.012, 0.09, (0, 0, 0.045), dull)
        for side in (-1, 1):
            room.box(0.848, 2.4, 0.04, (side * 0.426, 0.01, 0.02), ply)
            room.box(0.848, 0.27, 0.004, (side * 0.426, 0.012, 0.042), dull)
            for y in (0.42, 1.25, 2.12):
                room.box(0.56, 0.055, 0.008, (side * 0.56, y, 0.044), black, bevel=0.002)
                room.cylinder(0.014, 0.09, (side * 0.846, y - 0.017, 0.05), black, sides=8)
            pull = [
                (side * 0.09, 0.95, 0.04), (side * 0.09, 0.95, 0.09), (side * 0.09, 1.3, 0.09), (side * 0.09, 1.3, 0.04)
            ]
            room.tube(pull, 0.012, dull, bend=0.02)
        room.box(0.09, 0.14, 0.03, (-0.06, 0.72, 0.055), black, bevel=0.004)
        # A bell that knows when somebody comes in.
        room.tube([(0.5, 2.5, 0.07), (0.5, 2.5, 0.13), (0.42, 2.47, 0.17)], 0.004, dull, sides=6)
        bell(
            room,
            [(0.04, 0), (0.028, 0.012), (0.022, 0.035), (0, 0.045)],
            (0.42, 2.42, 0.17),
            room.metal(BRASS, 0.25),
            room.metal(BRASS, 0.25),
            sides=16,
        )
    mat = room.mottled('#5a4630', '#3f3122', 70, 0.8, 0.95)
    room.box(1.2, 0.007, 0.62, (0.1, 0, FRONT - 0.6), mat, turn=1.5)


def front_wall(room):
    black, wood, dull = room.paint(INK, 0.45), room.wood(OAK, '#6d4a28', along='x'), room.metal('#a9adb1', 0.3)
    doors(room)
    # Coats and an apron, to the right of the door as one leaves.
    with room.at((2.1, 1.62, FRONT), 180):
        room.box(1.1, 0.1, 0.024, (0, 0, 0.012), wood, bevel=0.004)
        for i in range(5):
            x = -0.44 + 0.22 * i
            room.tube([(x, 0.03, 0.02), (x, 0.02, 0.07), (x, 0.055, 0.08)], 0.006, black, sides=6, bend=0.015)
        jacket = room.paint('#2d3338', 0.9)
        cloth(room, (-0.22, 0.045, 0.024), 0.46, 0.8, jacket)
        for side in (-1, 1):
            arm = [
                (-0.22 + side * x, y, z)
                for x, y, z in ((0.09, -0.05, 0.06), (0.2, -0.22, 0.075), (0.215, -0.42, 0.07), (0.2, -0.6, 0.075))
            ]
            room.tube(arm, 0.042, jacket, sides=8, bend=0.08)
        cloth(room, (0.33, 0.045, 0.024), 0.36, 0.7, room.mottled('#c98a2b', '#a96f1e', 12, 0.6, 0.95))
    red = room.paint('#c0301c', 0.3, 0.4)
    with room.at((1.3, 0.55, FRONT), 180):
        room.box(0.09, 0.3, 0.012, (0, 0.05, 0.006), black)
        room.lathe(
            [(0.055, 0), (0.06, 0.01), (0.06, 0.33), (0.045, 0.375), (0.018, 0.395), (0.018, 0.42)],
            (0, 0, 0.08),
            red,
            sides=18,
        )
        room.box(0.05, 0.03, 0.09, (0, 0.42, 0.095), black, bevel=0.004)
        room.tube([(0.02, 0.43, 0.08), (0.085, 0.4, 0.08), (0.08, 0.15, 0.09)], 0.009, black, sides=6, bend=0.05)
    # The counter, and a frame that is waiting for its wheels.
    with room.at((-2.35, 0, FRONT - 0.34), 180):
        ply, edge = birch(room), plies(room)
        room.box(1.3, 0.036, 0.52, (0, 0.944, 0), ply, bevel=0.003)
        room.box(1.3, 0.03, 0.003, (0, 0.947, 0.2615), edge)
        carcass(room, 1.2, 0.94, 0.44, ((0, 0.05), (0.89, 0.054)), (0, 0, -0.23), black)
        room.box(0.03, 0.84, 0.02, (0, 0.05, 0.2), black)
        for x in (-0.3, 0.3):
            room.box(0.57, 0.84, 0.014, (x, 0.05, 0.214), ply, bevel=0.002)
        room.box(0.3, 0.022, 0.21, (0.18, 0.98, 0.03), room.paint('#2f5d50', 0.6), turn=8, bevel=0.003)
        room.box(0.28, 0.012, 0.19, (0.18, 0.986, 0.032), room.paint('#f3efe4', 0.8), turn=8)
        room.lathe(
            [(0.045, 0), (0.045, 0.008), (0.036, 0.012), (0.03, 0.03), (0.012, 0.04), (0.004, 0.044), (0.004, 0.052)],
            (-0.2, 0.98, 0.06),
            room.metal(BRASS, 0.2),
            sides=20,
        )
        cup(room, [(0.035, 0), (0.035, 0.1)], (0.45, 0.98, -0.1), room.paint(ORANGE, 0.4), sides=14)
        pens = [((0.45, 0.985, -0.1), (0.45 + 0.03 * cos(110 * i), 1.14, -0.1 + 0.03 * sin(110 * i))) for i in range(4)]
        sticks(room, pens, 0.004, room.paint(INK, 0.4), sides=5)
    with room.at((-2.35, 1.5, FRONT), 180):
        with leaning(room, (-0.02, 0, 0.12), -3):
            frame(room, YELLOW, 8)
        for x, y in ((-0.05, 0.476), (0.27, 0.515)):
            room.cylinder(0.012, 0.17, (x, y - 0.026, 0), dull, sides=8, tilt=90)


def cloth(room, at, wide, tall, mat):
    """Something hung on a hook. Its edges lie on the wall."""
    n, m = 13, 8
    points = []
    for k in range(m):
        t = k / (m - 1)
        for i in range(n):
            u = i / (n - 1) * 2 - 1
            half = wide / 2 * (0.16 + 0.84 * min(1, t * 2.4) ** 0.7)
            deep = (0.03 + 0.05 * t + 0.016 * math.sin(u * 9 + 0.6)) * (1 - u**4) * (1 if k else 0.4)
            points.append((u * half, -tall * t, 0.002 + deep))
    faces = [
        (k * n + i, (k + 1) * n + i, (k + 1) * n + i + 1, k * n + i + 1) for k in range(m - 1) for i in range(n - 1)
    ]
    faces.append(tuple((m - 1) * n + i for i in range(n)))
    room.add(room.mesh(points, faces), at, mat, smooth=60)


def overhead(room):
    """What runs along the ceiling: a duct, the pipes the cables are in, and two long lights, off by day."""
    zinc, black, white = room.metal('#aab0b4', 0.4), room.paint(INK, 0.5), room.paint('#eceae4', 0.5)
    z0, z1 = BACK, FRONT
    room.tube([(-2.72, TOP - 0.42, z0), (-2.72, TOP - 0.42, z1)], 0.15, zinc, sides=20, detail=0.5)
    for i in range(9):
        room.ring(0.152, 0.008, (-2.72, TOP - 0.42, z0 + 0.35 + 0.78 * i), zinc, sides=20, thick=5, tilt=90, detail=0.5)
    for x in (-1.3, 1.45):
        room.tube([(x, TOP - 0.012, z0), (x, TOP - 0.012, z1)], 0.011, zinc, sides=6, detail=0.5)
    for z in (-0.75, 1.55):
        room.box(0.11, 0.06, 1.3, (1.45, TOP - 0.5, z), white, bevel=0.01, detail=0.6)
        room.box(0.115, 0.066, 0.05, (1.45, TOP - 0.503, z - 0.66), black, detail=0.6)
        room.box(0.115, 0.066, 0.05, (1.45, TOP - 0.503, z + 0.66), black, detail=0.6)
        sticks(room, [((1.45, TOP - 0.44, z + d), (1.45, TOP - 0.01, z + d)) for d in (-0.5, 0.5)], 0.003, black)
    # Down to the switches between the windows.
    room.tube(
        [(1.45, TOP - 0.012, -0.17), (RIGHT - 0.012, TOP - 0.012, -0.17), (RIGHT - 0.012, 1.42, -0.17)],
        0.011,
        zinc,
        sides=6,
        bend=0.04,
    )
    with room.at((RIGHT, 1.28, -0.17), -90):
        room.box(0.09, 0.15, 0.04, (0, 0, 0.02), zinc, bevel=0.004)
        for x in (-0.018, 0.018):
            room.box(0.018, 0.036, 0.01, (x, 0.055, 0.044), white, bevel=0.002)


def light(room):
    """The sun over the roofs, the sky as the windows give it, and a warm lamp over the repair stand."""
    room.sky('#c4d8ff', 2.0)
    room.sun((-1.0, -0.9, -1.25), 9, '#ffe6c2', 0.02)
    for a, b in WINDOWS:
        z = (a + b) / 2
        room.panel_light((RIGHT - 0.03, (SILL + HEAD) / 2, z), (0, 0.9, z - 0.3), 82, b - a, HEAD - SILL, '#bfd5ff')
    room.panel_light((0.2, TOP - 0.1, 2.6), (0, 0.9, -1.2), 24, 3.5, 1.4, '#e4ecff')


def build(room):
    room.inside = (-3.1, -2.6, 2.8, 3.4)
    light(room)
    shell(room)
    divide(room.parts, 0.5)
    walls = len(room.parts)
    with finely(room, 1.7):
        repair_stand(room)
        truing_stand(room)
    stands = room.parts[walls:]
    with finely(room, 1.4):
        work_lamp(room)
        tools(room)
        sign(room)
        clock(room, (1.32, 2.72, BACK))
    with finely(room, 3):
        pendant(room, (-1.3, 2.36, -1.2), 115, 1.03)
    with finely(room, 1.3):
        workbench(room)
        hooks(room)
        tyres(room, (2.35, 3.12, BACK), ((0.335, RUBBER), (0.33, '#26282b'), (0.32, '#8d4a2c'), (0.31, RUBBER)))
        pump(room, (-0.84, 0, -2.96), 24)
        stool(room, (1.95, 0, -1.2), 10)
        plant(room, (RIGHT + 0.09, SILL + 0.03, -2.42), 1.0)
        plant(room, (RIGHT + 0.09, SILL + 0.03, 0.42), 0.85, 7)
        bottles(room, (RIGHT + 0.08, SILL + 0.03, -1.95), -84)
        spools(room, (LEFT, 2.06, -2.08), 90)
    windows(room)
    socket(room, (1.62, 1.02, BACK))
    chest(room)
    radiator(room, (RIGHT - 0.024, 0, -1.75), -90)
    window_seat(room)
    hose_corner(room)
    shelves(room)
    notes(room, (LEFT, 1.25, 2.75), 90)
    plant(room, (2.72, 0, 3.28), 2.4, 11)
    front_wall(room)
    overhead(room)
    divide(room.parts[walls:], 0.3)
    others = room.parts[walls + len(stands):]
    with finely(room, 0.5):
        street(room)
    flatten(room.parts)
    widen(room)
    uncover(room, stands, 0.0001)
    uncover(room, others, 0.0009)
