"""Iris's observatory: a round room under a dome on a clear night, with the slit standing open to the south.

Places are given by their angle about the dome's axis, which runs through the spot the host stands on: 0 is straight
back, where the slit is, and 90 is the visitor's right. The sky is the real one over a hill at 45 degrees north on a
summer night: the Archer and the Scorpion's tail stand in the slit, and the Milky Way rises between them.
"""

import math
from contextlib import contextmanager
from types import SimpleNamespace

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

from kit import AXES, linear

cos = lambda a: math.cos(math.radians(a))
sin = lambda a: math.sin(math.radians(a))

# The inside of the wall, and of the dome above it.
R = 3.9
# Where the wall ends and the dome begins.
SPRING = 2.62
# Half the width of the slit, the sill it stands on, and the angle at which its sides meet the wall.
SLIT, SILL = 0.95, 1.0
JAMB = math.degrees(math.asin(SLIT / R))
# How far over the slit goes, from 0 at its foot to 90 overhead.
OPEN = 104
# The gallery's inner edge, its floor, and where it stops on either side of the slit.
EDGE, DECK, GAP = 3.06, 2.48, 17
# The bookshelves: from one angle to the other, the front of them, and the boards.
SHELVES, FRONT, BOARDS = (30, 90), 3.54, (0.74, 1.09, 1.44, 1.79)

LATITUDE = 45
POLE = Vector((0, sin(LATITUDE), cos(LATITUDE)))
# The telescope: where its two axes cross, which way it looks, and where its tube is held.
HUB = Vector((-1.62, 1.95, -1.95))
SIGHT = Vector((0.465, 0.669, -0.580)).normalized()
ARM = POLE.cross(SIGHT).normalized()
CRADLE = HUB - 0.30 * ARM
PIER = (-1.62, 0, -2.16)

ORRERY = (0.84, 0, -1.75)
MOON = (-1.97, 1.07, -0.46)
DESK = (2.42, 0, -1.12)
CHAIR = (1.80, 0, -0.78)
# The lamps on the wall, by angle, and the hood of the one on the pier.
SCONCES = (315, 270, 210, 165, 98)
HOOD = (-1.36, 1.44, -1.72)


def spot(angle, r, y=0):
    return (r * sin(angle), y, -r * cos(angle))


LANTERN = spot(116, 2.95)

# Bright stars, as right ascension in hours, declination in degrees, magnitude and tint. Each figure is in the order
# it is drawn in on a chart.
FIGURES = {
    'archer': (
        (18.097, -30.42, 3.0, 'amber'), (18.350, -29.83, 2.7, 'amber'), (18.467, -25.42, 2.8, 'amber'),
        (18.761, -26.99, 3.2, 'blue'), (18.921, -26.30, 2.1, 'blue'), (19.116, -27.67, 3.3, 'amber'),
        (19.044, -29.88, 2.6, 'white'), (18.403, -34.38, 1.9, 'blue'),
    ),
    'scorpion': (
        (16.091, -19.81, 2.6, 'blue'), (16.006, -22.62, 2.3, 'blue'), (16.353, -25.59, 2.9, 'blue'),
        (16.490, -26.43, 1.1, 'amber'), (16.598, -28.22, 2.8, 'blue'), (16.836, -34.29, 2.3, 'amber'),
        (16.865, -38.05, 3.0, 'blue'), (16.910, -42.36, 3.6, 'amber'), (17.203, -43.24, 3.3, 'white'),
        (17.622, -43.00, 1.9, 'white'), (17.793, -40.13, 3.0, 'white'), (17.708, -39.03, 2.4, 'blue'),
        (17.560, -37.10, 1.6, 'blue'), (17.513, -37.30, 2.7, 'blue'),
    ),
    'eagle': (
        (19.922, 6.41, 3.7, 'amber'), (19.846, 8.87, 0.8, 'white'), (19.771, 10.61, 2.7, 'amber'),
        (19.090, 13.86, 3.0, 'white'), (19.425, 3.11, 3.4, 'white'), (19.104, -4.88, 3.4, 'blue'),
    ),
    'healer': (
        (17.582, 12.56, 2.1, 'white'), (17.725, 4.57, 2.8, 'amber'), (17.173, -15.72, 2.4, 'white'),
        (16.619, -10.57, 2.5, 'blue'), (16.239, -3.69, 2.7, 'amber'), (16.961, 9.38, 3.2, 'amber'),
        (17.582, 12.56, 2.1, 'white'),
    ),
    'hunter': (
        (5.588, -5.45, 2.8, 'white'), (5.604, -1.20, 1.7, 'blue'), (5.679, -1.94, 1.8, 'blue'),
        (5.796, -9.67, 2.1, 'blue'), (5.242, -8.20, 0.1, 'blue'), (5.533, -0.30, 2.2, 'blue'),
        (5.419, 6.35, 1.6, 'blue'), (5.585, 9.93, 3.3, 'blue'), (5.919, 7.41, 0.5, 'amber'),
        (5.679, -1.94, 1.8, 'blue'),
    ),
    'plough': (
        (13.792, 49.31, 1.9, 'blue'), (13.399, 54.93, 2.3, 'white'), (12.900, 55.96, 1.8, 'white'),
        (12.257, 57.03, 3.3, 'white'), (11.062, 61.75, 1.8, 'amber'), (11.031, 56.38, 2.4, 'white'),
        (11.897, 53.69, 2.4, 'white'), (12.257, 57.03, 3.3, 'white'),
    ),
    'queen': (
        (1.907, 63.67, 3.4, 'blue'), (1.430, 60.24, 2.7, 'white'), (0.945, 60.72, 2.5, 'blue'),
        (0.675, 56.54, 2.2, 'amber'), (0.153, 59.15, 2.3, 'white'),
    ),
}
LOOSE = (
    (19.163, -21.02, 2.9, 'white'), (18.229, -21.06, 3.8, 'blue'), (18.962, -21.11, 3.5, 'amber'),
    (18.294, -36.76, 3.1, 'amber'), (17.831, -37.04, 3.2, 'amber'), (15.981, -26.11, 2.9, 'blue'),
    (17.984, -9.77, 3.3, 'amber'), (17.367, -25.00, 3.2, 'blue'), (18.355, -2.90, 3.2, 'amber'),
    (18.587, -8.24, 3.8, 'amber'), (20.188, -0.82, 3.2, 'blue'), (18.616, 38.78, 0.0, 'blue'),
    (6.752, -16.72, -1.4, 'white'), (7.655, 5.22, 0.3, 'white'), (4.599, 16.51, 0.9, 'amber'),
    (5.278, 46.00, 0.1, 'white'), (7.577, 31.89, 1.6, 'white'), (7.755, 28.03, 1.1, 'amber'),
    (5.438, 28.61, 1.7, 'blue'), (3.791, 24.11, 2.9, 'blue'), (3.747, 24.11, 3.7, 'blue'),
    (3.763, 24.37, 3.9, 'blue'), (3.819, 24.05, 3.6, 'blue'), (2.530, 89.26, 2.0, 'white'),
)
TINTS = {'blue': (0.60, 0.77, 1.0), 'white': (0.94, 0.97, 1.0), 'amber': (1.0, 0.78, 0.52)}


def aloft(hours, up, clock):
    """Which way a star stands from here when the sky has turned to `clock`, in hours: +X is west and +Z north."""
    h = 15 * (clock - hours)
    return Vector((
        cos(up) * sin(h),
        sin(up) * sin(LATITUDE) + cos(up) * cos(LATITUDE) * cos(h),
        sin(up) * cos(LATITUDE) - cos(up) * sin(LATITUDE) * cos(h),
    ))


TONIGHT = 17.67
GALAXY, CENTRE = aloft(12.857, 27.13, TONIGHT), aloft(17.761, -29.0, TONIGHT)


# --- shapes that go round -------------------------------------------------------------------------------------------


def spread(a, b, n):
    return [a + (b - a) * i / n for i in range(n + 1)]


def lengths(start, end):
    """An arc in lengths that end at every fifteenth degree, where a post or a rib hides the joint.

    Each is laid out on the texture by itself. A whole ring would take as much of it as the disc it goes round.
    """
    low, high = sorted((start, end))
    joints = (15 * k for k in range(math.floor(low / 15), math.ceil(high / 15) + 1))
    joints = [low, *(a for a in joints if low + 1 < a < high - 1), high]
    return list(zip(joints, joints[1:]))


def sweep(room, outline, start, end, mat, arch=None, step=5, smooth=35, **how):
    """A solid with the same outline all along an arc: (distance from the middle, sideways) pairs.

    It goes round the room, where sideways is up, or with `arch` up and over it at that angle, where sideways is
    across. Such an arch starts from 0 at the foot of the dome.
    """
    if arch is None:
        ahead, over, side, foot = Vector((0, 0, -1)), Vector((1, 0, 0)), Vector((0, 1, 0)), 0
    else:
        ahead, over, side, foot = Vector(spot(arch, 1)), Vector((0, 1, 0)), Vector((cos(arch), 0, sin(arch))), SPRING
    points, faces, n = [], [], len(outline)
    for a, b in lengths(start, end):
        count, first = max(1, math.ceil((b - a) / step - 1e-6)), len(points)
        for t in spread(a, b, count):
            out = cos(t) * ahead + sin(t) * over
            points += [r * out + w * side for r, w in outline]
        for i in range(first, first + count * n, n):
            faces += [(i + k, i + (k + 1) % n, i + n + (k + 1) % n, i + n + k) for k in range(n)]
    faces += [tuple(range(n - 1, -1, -1)), tuple(range(len(points) - n, len(points)))]
    mesh = room.mesh(points, faces)
    # The lengths do not hang together, so only the whole of it can tell the inside from the outside.
    if sum(face.center.dot(face.normal) * face.area for face in mesh.polygons) < 0:
        mesh.flip_normals()
    return room.add(mesh, (0, foot, 0), mat, smooth=smooth, **how)


def rail(room, r, y, thick, start, end, mat, sides=6, **how):
    """A round bar that goes round the room."""
    ring = [(r + thick * cos(360 * k / sides), y + thick * sin(360 * k / sides)) for k in range(sides)]
    return sweep(room, ring, start, end, mat, **{'smooth': 60, **how})


def skin(room, place, us, vs, mat, toward=(0, 1.5, 0), smooth=60, **how):
    """One side of something curved, through `place(u, v)`, seen from `toward`."""
    n = len(vs)
    points = [place(u, v) for u in us for v in vs]
    faces = [
        (i * n + k, i * n + k + 1, (i + 1) * n + k + 1, (i + 1) * n + k)
        for i in range(len(us) - 1)
        for k in range(n - 1)
    ]
    mesh = room.mesh(points, faces)
    middle = mesh.polygons[len(faces) // 2]
    if middle.normal.dot(Vector(toward) - middle.center) < 0:
        mesh.flip_normals()
    return room.add(mesh, (0, 0, 0), mat, smooth=smooth, **how)


def fin(room, outline, angle, thick, mat, **how):
    """A board on edge that points at the middle of the room, from its (distance, height) outline."""
    n = len(outline)
    points = [(w, y, -r) for w in (-thick / 2, thick / 2) for r, y in outline]
    faces = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))]
    faces += [(k, (k + 1) % n, n + (k + 1) % n, n + k) for k in range(n)]
    return room.add(room.outward(room.mesh(points, faces)), (0, 0, 0), mat, turn=-angle, **how)


def block(room, middle, a, b, c, mat, **how):
    """A box from its middle and its three half sides, for what is square to nothing else."""
    middle, a, b, c = map(Vector, (middle, a, b, c))
    points = [middle + i * a + j * b + k * c for j in (-1, 1) for i, k in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    faces = [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)]
    return room.add(room.outward(room.mesh(points, faces)), (0, 0, 0), mat, **how)


def cut(part, **planes):
    """Cuts a part where another one begins to cover it, at places along its own `x`, `y` and `z`.

    The bake leaves a face out when its middle and its corners are hidden, although a strip of it may be in sight.
    """
    shape = bmesh.new()
    shape.from_mesh(part.data)
    for axis, places in planes.items():
        way = Vector([float(axis == other) for other in 'xyz'])
        for place in places:
            whole = [*shape.verts, *shape.edges, *shape.faces]
            bmesh.ops.bisect_plane(shape, geom=whole, plane_co=place * way, plane_no=way)
    shape.to_mesh(part.data)
    shape.free()
    return part


def gear(room, r, teeth, h, at, mat, **how):
    """A toothed wheel lying flat. Its two sides are fans, because an axle over the middle would hide a whole one."""
    rim = []
    for i in range(teeth):
        for share, reach in ((0, r), (0.4, r), (0.55, 0.9 * r), (0.95, 0.9 * r)):
            a = 360 * (i + share) / teeth
            rim.append((reach * sin(a), reach * cos(a)))
    n = len(rim)
    points = [*((x, y, z) for y in (0, h) for x, z in rim), (0, 0, 0), (0, h, 0)]
    faces = [(k, (k + 1) % n, n + (k + 1) % n, n + k) for k in range(n)]
    faces += [(low + k, low + (k + 1) % n, 2 * n + low // n) for low in (0, n) for k in range(n)]
    return room.add(room.outward(room.mesh(points, faces)), at, mat, **how)


@contextmanager
def along(room, at, toward):
    """Places what is inside it relative to `at`, with its own +Y pointing `toward`."""
    outer = room.frame
    room.frame = outer @ Matrix.Translation(at) @ Vector(toward).to_track_quat('Y', 'Z').to_matrix().to_4x4()
    yield
    room.frame = outer


def on_wall(room, angle, y=0, off=0.0):
    """Stands at the wall with its back to it, `off` metres away."""
    return room.at(spot(angle, R - off, y), -angle)


def dots(room, places, mat, large=0.045):
    """Little flat lights: (place, radius, the way it faces). Those smaller than `large` have only four corners.

    A star has to fill some dots of the texture or it bakes black. All those of one light are alike and share a place.
    """
    mat['plain'] = True
    points, faces = [], []
    for at, r, out in places:
        side = out.orthogonal().normalized()
        up = out.cross(side).normalized()
        n, turn = 4 if r < large else 6, 90 * room.random.random()
        faces.append(tuple(range(len(points), len(points) + n)))
        points += [at + r * (cos(turn + 360 * k / n) * side + sin(turn + 360 * k / n) * up) for k in range(n)]
    return room.add(room.mesh(points, faces), (0, 0, 0), mat, detail=12)


def sharpen(room):
    """Gives thin parts more of the texture: a wire that is narrower than a dot of it would take on any colour."""
    low, high = Vector((-2.45, 0.7, -2.45)), Vector((2.45, 1.75, 2.45))
    for part in room.parts:
        faces = [
            (f, max((part.data.vertices[a].co - part.data.vertices[b].co).length for a, b in f.edge_keys))
            for f in part.data.polygons
        ]
        # How wide it is, going by its longer sides. The sides of a round part are laid out two or three together.
        widths = sorted((f.area / long * (1.6 if f.use_smooth else 1), f.area) for f, long in faces if long > 0)
        half, wide = 0.35 * sum(area for _, area in widths), widths[-1][0]
        for width, area in widths:
            half -= area
            if half <= 0:
                wide = width
                break
        here = AXES.inverted() @ part.matrix_world @ (sum((Vector(c) for c in part.bound_box), Vector()) / 8)
        eye = Vector(min(max(v, a), b) for v, a, b in zip(here, low, high))
        near = min(5, max(1.1, (here - eye).length + 0.3))
        part['detail'] = max(part['detail'], min(4, 0.012 * near / max(wide, 1e-4)))


# --- surfaces -------------------------------------------------------------------------------------------------------


def grain(room, key, light, dark, stretch, rough=0.42, coat=0.12, fixed=False):
    """Wood. `fixed` grain runs on from one part to the next, for the walls: x and z in the room, and y up."""

    def build(n):
        x, y, z = stretch
        if fixed:
            here, stretched = n.add('ShaderNodeNewGeometry').outputs['Position'], (x, z, y)
        else:
            here, stretched = n.where(), stretch
        scaled = n.add('ShaderNodeVectorMath', operation='MULTIPLY')
        n.link(here, scaled, 0)
        scaled.inputs[1].default_value = stretched
        figure = n.add('ShaderNodeTexNoise', Scale=2.2, Detail=6, Roughness=0.65, Distortion=0.7)
        n.link(scaled.outputs[0], figure, 'Vector')
        n.color(n.blend(dark, light, n.range(figure.outputs[0], 0.34, 0.66)))
        n.shader.inputs['Coat Weight'].default_value = coat
        n.shader.inputs['Coat Roughness'].default_value = 0.25

    return room.nodes(key, build, light, rough)


def boards(room):
    """The floor: walnut boards that lead to the slit, each with its own tone and its own joints.

    A compass is let into them round the middle of the room, and a line of brass that runs true north and south.
    """

    def build(n):
        apart = n.add('ShaderNodeSeparateXYZ')
        n.link(n.where(), apart, 0)
        x, z = apart.outputs['X'], apart.outputs['Z']
        wide, long = 0.115, 1.7
        row = n.math('FLOOR', n.math('DIVIDE', x, wide))
        shift = n.add('ShaderNodeTexWhiteNoise', noise_dimensions='1D')
        n.link(row, shift, 'W')
        run = n.math('ADD', z, n.math('MULTIPLY', shift.outputs['Value'], long))
        piece = n.math('FLOOR', n.math('DIVIDE', run, long))
        pair = n.add('ShaderNodeCombineXYZ')
        n.link(row, pair, 0)
        n.link(piece, pair, 1)
        each = n.add('ShaderNodeTexWhiteNoise', noise_dimensions='2D')
        n.link(pair.outputs[0], each, 'Vector')
        where = n.add('ShaderNodeCombineXYZ')
        n.link(n.math('ADD', n.math('MULTIPLY', x, 9), n.math('MULTIPLY', each.outputs['Value'], 40)), where, 0)
        n.link(n.math('MULTIPLY', z, 0.7), where, 1)
        figure = n.add('ShaderNodeTexNoise', Scale=2.4, Detail=6, Roughness=0.62, Distortion=0.8)
        n.link(where.outputs[0], figure, 'Vector')
        wood = n.blend('#3a2215', '#7d4d2e', n.range(figure.outputs[0], 0.32, 0.68))
        wood = n.scale(wood, n.range(each.outputs['Value'], 0, 1, 0.62, 1.12))
        seams = n.math(
            'MINIMUM',
            n.range(n.math('PINGPONG', x, wide / 2), 0, 0.0025),
            n.range(n.math('PINGPONG', run, long / 2), 0, 0.0025),
        )
        color = n.scale(wood, n.range(seams, 0, 1, 0.25, 1))

        times, less = lambda a, b: n.math('MULTIPLY', a, b), lambda a, b: n.math('SUBTRACT', a, b)
        size = lambda a: n.math('ABSOLUTE', a)
        between = lambda v, a, b: times(n.range(v, a, a + 0.003), n.range(v, b - 0.003, b, 1, 0))

        def star(color, u, v, long, waist):
            """Four long points, each with a light and a dark side."""
            a, b = size(u), size(v)
            edge = times(less(long, n.math('MAXIMUM', a, b)), waist / (long - waist))
            light = n.range(times(times(u, v), less(a, b)), -1e-5, 1e-5)
            tone = n.scale(n.blend('#2b1d15', '#c39560', light), n.range(figure.outputs[0], 0.3, 0.7, 0.75, 1.1))
            return n.mix(color, tone, n.range(less(edge, n.math('MINIMUM', a, b)), -0.0015, 0.0015))

        turned = math.sqrt(0.5)
        color = star(color, times(n.math('ADD', x, z), turned), times(less(x, z), turned), 0.64, 0.105)
        color = star(color, x, z, 0.99, 0.12)
        away = n.math('SQRT', n.math('ADD', times(x, x), times(z, z)))
        angle = n.math('ARCTAN2', x, z)
        mark = lambda degrees, w: n.range(
            times(n.math('PINGPONG', angle, math.radians(degrees / 2)), away), w, w - 0.003
        )
        brass = n.math('MAXIMUM', between(away, 1.018, 1.050), between(away, 1.132, 1.146))
        for one in (
            times(mark(5, 0.006), between(away, 1.066, 1.090)),
            times(mark(30, 0.008), between(away, 1.060, 1.122)),
            times(n.range(size(x), 0.010, 0.007), n.range(away, 1.140, 1.143)),
        ):
            brass = n.math('MAXIMUM', brass, one)
        n.color(n.mix(color, n.rgb('#c99a45'), brass))
        n.link(brass, n.shader, 'Metallic')
        n.link(n.range(figure.outputs[0], 0.3, 0.7, 0.38, 0.27), n.shader, 'Roughness')
        n.shader.inputs['Coat Weight'].default_value = 0.2
        n.shader.inputs['Coat Roughness'].default_value = 0.12

    return room.nodes('boards', build, '#6b4128', 0.33)


def dial(room, r, count, every, w=0.004):
    """Brass with `count` marks round it, at `r` from the part's own middle. One in `every` is a wide one."""

    def build(n):
        apart = n.add('ShaderNodeSeparateXYZ')
        n.link(n.where(), apart, 0)
        angle = n.math('ARCTAN2', apart.outputs['X'], apart.outputs['Z'])
        mark = lambda apiece, w: n.range(
            n.math('MULTIPLY', n.math('PINGPONG', angle, math.pi * apiece / count), r), w * 0.6, w * 0.4
        )
        ink = n.math('MAXIMUM', n.math('MULTIPLY', mark(1, w), 0.75), mark(every, 2.2 * w))
        n.color(n.blend('#c99a45', '#120d08', ink))
        n.link(n.range(ink, 0, 1, 1, 0), n.shader, 'Metallic')

    return room.nodes(('dial', r, count, every), build, '#c99a45', 0.3)


def binding(room, color, gilt):
    """The cover of a book, some with bands of gold across the spine."""

    def build(n):
        apart = n.add('ShaderNodeSeparateXYZ')
        n.link(n.where('Generated'), apart, 0)
        band = 0
        for y, w in ((0.13, 0.012), (0.20, 0.006), (0.80, 0.006), (0.87, 0.012)):
            off = n.math('ABSOLUTE', n.math('SUBTRACT', apart.outputs['Y'], y))
            band = n.math('MAXIMUM', n.range(off, w, 0.8 * w), band)
        n.color(n.blend(color, '#c0903f', band) if gilt else n.rgb(color))

    return room.nodes(('binding', color, gilt), build, color, 0.55)


class Print:
    """A sheet with something drawn on it. Places on it are metres to the right of its middle and up from there."""

    def __init__(self, w, h, paper, fine=900):
        across, up = round(w * fine), round(h * fine)
        rows, columns = np.mgrid[0:up, 0:across]
        self.x, self.y = (columns + 0.5) / fine - w / 2, (rows + 0.5) / fine - h / 2
        self.fine, self.dots = fine, np.empty((up, across, 3), np.float32)
        self.dots[:] = linear(paper)[:3]

    def mark(self, off, color):
        """Colours in a shape, given how far off it everything is: less than nothing inside it."""
        share = np.clip(0.5 - off * self.fine, 0, 1)[..., None]
        self.dots += share * (np.array(linear(color)[:3], np.float32) - self.dots)

    def dot(self, at, r, color):
        self.mark(np.hypot(self.x - at[0], self.y - at[1]) - r, color)

    def ring(self, at, r, w, color):
        self.mark(np.abs(np.hypot(self.x - at[0], self.y - at[1]) - r) - w / 2, color)

    def line(self, a, b, w, color):
        x, y = b[0] - a[0], b[1] - a[1]
        t = np.clip(((self.x - a[0]) * x + (self.y - a[1]) * y) / (x * x + y * y), 0, 1)
        self.mark(np.hypot(self.x - a[0] - t * x, self.y - a[1] - t * y) - w / 2, color)

    def frame(self, w, h, thick, color):
        for x, y in ((w / 2, h / 2), (-w / 2, -h / 2)):
            self.line((x, y), (-x, y), thick, color)
            self.line((x, y), (x, -y), thick, color)

    def surface(self, room, key, lying=False):
        """The paint for a part that is as big as the sheet, seen from the front, or from above when it is lying."""

        def build(n):
            up, across = self.dots.shape[:2]
            image = bpy.data.images.new(key, across, up, alpha=False, float_buffer=True)
            image.colorspace_settings.name = 'Linear Rec.709'
            flat = np.ones((up, across, 4), np.float32)
            flat[:, :, :3] = self.dots
            image.pixels.foreach_set(flat.ravel())
            image.update()
            apart, place = n.add('ShaderNodeSeparateXYZ'), n.add('ShaderNodeCombineXYZ')
            n.link(n.where('Generated'), apart, 0)
            n.link(apart.outputs['X'], place, 0)
            n.link(n.math('SUBTRACT', 1, apart.outputs['Z']) if lying else apart.outputs['Y'], place, 1)
            picture = n.add('ShaderNodeTexImage', image=image, extension='EXTEND')
            n.link(place.outputs[0], picture, 'Vector')
            age = n.add('ShaderNodeTexNoise', Scale=7, Detail=5, Roughness=0.6)
            n.link(n.where(), age, 'Vector')
            n.color(n.scale(picture.outputs['Color'], n.range(age.outputs[0], 0.3, 0.7, 0.84, 1.06)))

        return room.nodes(('print', key), build, '#888888', 0.85)


def starmap(room, key, w, h, r, thick, lying=False):
    """The sky as charts show it: the Pole in the middle, and round it the figures that people see in the stars."""
    sheet, gold = Print(w, h, '#1b3160'), '#a98544'
    place = lambda hours, up: ((90 - up) / 130 * r * sin(15 * hours), (90 - up) / 130 * r * cos(15 * hours))
    for k in range(12):
        sheet.line(
            (0.12 * r * sin(30 * k), 0.12 * r * cos(30 * k)),
            (r * sin(30 * k), r * cos(30 * k)), 0.7 * thick, '#6d6148',
        )
    for share in (0.35, 0.69):
        sheet.ring((0, 0), share * r, 0.8 * thick, '#6d6148')
    sheet.ring((0, 0), r, 1.6 * thick, gold)
    sheet.ring((0, 0), 1.06 * r, 0.8 * thick, gold)
    sheet.frame(0.95 * w, h - 0.05 * w, 1.2 * thick, gold)
    for figure in FIGURES.values():
        places = [place(hours, up) for hours, up, *_ in figure]
        for a, b in zip(places, places[1:]):
            sheet.line(a, b, thick, '#9fb2d8')
    for hours, up, light, _ in (*(star for figure in FIGURES.values() for star in figure), *LOOSE):
        if up > -40:
            sheet.dot(place(hours, up), 0.9 * thick * (1 + 0.45 * max(0.0, 4 - light)), '#f6edd2')
    return sheet.surface(room, key, lying)


def phases(room, w, h):
    """The Moon through a month, from new to new."""
    sheet, r = Print(w, h, '#16284e'), 0.036
    sheet.frame(w - 0.03, h - 0.03, 0.003, '#a98544')
    for k in range(7):
        x, phase = 0.0967 * (k - 3), (k - 3) / 3
        sheet.dot((x, 0), r, '#33415f')
        half = np.sqrt(np.maximum(r * r - sheet.y ** 2, 0))
        # Lit from the right while it grows and from the left as it goes.
        lit = (sheet.x - x) * (1 if phase <= 0 else -1)
        sheet.mark(np.maximum(np.hypot(sheet.x - x, sheet.y) - r, -lit - (1 - 2 * abs(phase)) * half), '#f1e7cb')
    return sheet.surface(room, 'phases')


def orbits(room, w, h):
    """The planets on their rounds, drawn from above."""
    sheet, ink, middle = Print(w, h, '#d8c9a6'), '#4b3a2a', (0, 0.02)
    sheet.frame(w - 0.05, h - 0.05, 0.003, ink)
    for k in range(24):
        a, long = 15 * k, 0.012 if k % 6 else 0.022
        sheet.line(
            (0.262 * sin(a), 0.02 + 0.262 * cos(a)),
            ((0.262 + long) * sin(a), 0.02 + (0.262 + long) * cos(a)), 0.003, ink,
        )
    sheet.dot(middle, 0.020, '#b9822f')
    for r, a, size, color in (
        (0.050, 40, 0.007, '#7d7468'), (0.085, 200, 0.010, '#a98b52'), (0.125, 300, 0.011, '#34608f'),
        (0.165, 110, 0.009, '#a14e32'), (0.210, 235, 0.019, '#a5744c'), (0.250, 20, 0.015, '#b59b62'),
    ):
        sheet.ring(middle, r, 0.0028, ink)
        sheet.dot((r * sin(a), 0.02 + r * cos(a)), size, color)
    return sheet.surface(room, 'orbits')


def spiral(room, w, h):
    """A galaxy as it was drawn at the eyepiece, in white on black."""
    sheet, pick = Print(w, h, '#10131c'), room.random
    angle, away = np.arctan2(sheet.y * 1.5, sheet.x), np.hypot(sheet.x, sheet.y * 1.5)
    arms = 0.5 + 0.5 * np.cos(2 * (angle - 5.2 * np.log(away / 0.03 + 0.25)))
    glow = 1.1 * np.exp(-((away / 0.030) ** 1.2)) + 0.85 * arms ** 1.6 * np.exp(-((away / 0.115) ** 2))
    sheet.dots += np.clip(glow, 0, 1)[..., None] * np.array((0.62, 0.64, 0.70), np.float32)
    for _ in range(70):
        sheet.dot(
            (pick.uniform(-0.46, 0.46) * w, pick.uniform(-0.46, 0.46) * h),
            pick.choice((0.0012, 0.0016, 0.0028)), '#d9dce6',
        )
    sheet.frame(w - 0.03, h - 0.03, 0.003, '#8d8a80')
    return sheet.surface(room, 'spiral')


def clock_face(room, r):
    """Star time runs to twenty-four hours, so there are that many on the dial."""
    sheet, ink = Print(2 * r, 2 * r, '#7d5a2b'), '#1b1613'
    sheet.dot((0, 0), 0.98 * r, '#e9dfc2')
    sheet.ring((0, 0), 0.94 * r, 0.10 * r, '#c0903f')
    for k in range(24):
        a, long = 15 * k, 0.17 if k % 6 == 0 else 0.09
        inner = (0.86 - long) * r
        sheet.line(
            (inner * sin(a), inner * cos(a)), (0.86 * r * sin(a), 0.86 * r * cos(a)),
            0.006 if k % 6 == 0 else 0.004, ink,
        )
    return sheet.surface(room, 'clock face')


def notes(room, key, w, h, sketch, lying=True):
    """A page of somebody's observing notes: lines of writing, and a drawing of what was in the eyepiece."""
    sheet, ink, pick = Print(w, h, '#dccdaa'), '#3d3a45', room.random
    x, y, r = sketch
    sheet.ring((x, y), r, 0.0025, ink)
    for _ in range(9):
        a, far = pick.uniform(0, 360), 0.85 * r * math.sqrt(pick.random())
        sheet.dot((x + far * sin(a), y + far * cos(a)), pick.uniform(0.0012, 0.0028), ink)
    row = h / 2 - 0.024
    while row > 0.018 - h / 2:
        at = 0.018 - w / 2
        while at < w / 2 - 0.03:
            word = min(pick.uniform(0.012, 0.036), w / 2 - 0.014 - at)
            if math.hypot(at + word / 2 - x, row - y) > r + word / 2 + 0.006:
                sheet.line(
                    (at, row + pick.uniform(-0.001, 0.001)),
                    (at + word, row + pick.uniform(-0.001, 0.001)), 0.0028, ink,
                )
            at += word + 0.007
        row -= 0.0155
    return sheet.surface(room, key, lying)


def night(room):
    """The sky, by direction: pale over the hills, dark above, with the Milky Way standing up out of the south."""

    def build(n):
        away = n.add('ShaderNodeVectorMath', operation='NORMALIZE')
        n.link(n.where(), away, 0)
        apart = n.add('ShaderNodeSeparateXYZ')
        n.link(away.outputs[0], apart, 0)
        up = apart.outputs['Y']

        def off(direction):
            dot = n.add('ShaderNodeVectorMath', operation='DOT_PRODUCT')
            n.link(away.outputs[0], dot, 0)
            dot.inputs[1].default_value = direction
            return dot.outputs['Value']

        base = n.mix(n.rgb((0.090, 0.175, 0.315)), n.rgb((0.020, 0.050, 0.140)), n.range(up, -0.03, 0.27))
        base = n.mix(base, n.rgb((0.006, 0.015, 0.055)), n.range(up, 0.22, 0.9))
        wisp = n.add('ShaderNodeTexNoise', Scale=11, Detail=9, Roughness=0.62, Distortion=0.35)
        n.link(away.outputs[0], wisp, 'Vector')
        rift = n.add('ShaderNodeTexNoise', Scale=7, Detail=9, Roughness=0.66, Distortion=0.8)
        n.link(away.outputs[0], rift, 'Vector')
        # Bent a little by the noise, so that neither the band nor the dark lane in it has a straight edge.
        across = n.math('ADD', off(GALAXY), n.math('MULTIPLY', n.math('SUBTRACT', rift.outputs[0], 0.5), 0.13))
        bulge = n.range(off(CENTRE), cos(30), cos(3))
        share = n.math('DIVIDE', across, n.math('ADD', 0.075, n.math('MULTIPLY', bulge, 0.055)))
        band = n.math('EXPONENT', n.math('MULTIPLY', n.math('MULTIPLY', share, share), -1.5))
        band = n.math('MULTIPLY', band, n.range(wisp.outputs[0], 0.30, 0.74, 0.10, 1))
        lane = n.range(n.math('ABSOLUTE', n.math('ADD', across, 0.010)), 0.002, 0.034, 0.18, 1)
        dust = n.range(rift.outputs[0], 0.50, 0.66, 1, 0.5)
        band = n.math('MULTIPLY', n.math('MULTIPLY', band, lane), dust)
        glow = n.mix(n.rgb((0.17, 0.25, 0.45)), n.rgb((0.60, 0.51, 0.45)), bulge)
        light = n.add('ShaderNodeVectorMath', operation='ADD')
        n.link(base, light, 0)
        n.link(n.scale(glow, band), light, 1)
        n.link(light.outputs[0], n.shader, 'Emission Color')
        n.shader.inputs['Emission Strength'].default_value = 1

    return room.nodes('night', build, '#000000', 1)


def seen_only(n):
    """Light goes through it, so that what moves or comes and goes leaves neither a shadow nor a glow where it was."""
    path = n.add('ShaderNodeLightPath')
    clear, mixed = n.add('ShaderNodeBsdfTransparent'), n.add('ShaderNodeMixShader')
    n.link(path.outputs['Is Camera Ray'], mixed, 0)
    n.tree.links.new(clear.outputs[0], mixed.inputs[1])
    n.tree.links.new(n.shader.outputs[0], mixed.inputs[2])
    n.tree.links.new(mixed.outputs[0], n.tree.nodes['Material Output'].inputs['Surface'])


def spark(room, color, strength):
    """Something lit that lights nothing: a star, or a flame whose light is a lamp of its own."""

    def build(n):
        n.shader.inputs['Emission Color'].default_value = (*color, 1)
        n.shader.inputs['Emission Strength'].default_value = strength
        seen_only(n)

    return room.nodes(('spark', color, strength), build, '#000000', 1)


def shade(room):
    """Amber glass or parchment with a lamp inside it: brightest where the flame is."""

    def build(n):
        apart = n.add('ShaderNodeSeparateXYZ')
        n.link(n.where('Generated'), apart, 0)
        heart = n.range(n.math('ABSOLUTE', n.math('SUBTRACT', apart.outputs['Y'], 0.4)), 0.6, 0.0)
        n.link(n.mix(n.rgb((1.0, 0.30, 0.05)), n.rgb((1.0, 0.56, 0.21)), heart), n.shader, 'Emission Color')
        n.link(n.range(heart, 0, 1, 0.7, 1.9), n.shader, 'Emission Strength')
        seen_only(n)

    return room.nodes('shade', build, '#000000', 1)


def ghost(room, color, rough=0.45, metal=0):
    """Paint or metal for the small parts that move."""

    def build(n):
        n.shader.inputs['Metallic'].default_value = metal
        seen_only(n)

    return room.nodes(('ghost', color, rough, metal), build, color, rough)


def mist(room, key, low, high, y0, y1):
    """Far away in the dark: one colour that gives way to another with height."""

    def build(n):
        apart = n.add('ShaderNodeSeparateXYZ')
        n.link(n.where(), apart, 0)
        n.link(n.mix(n.rgb(low), n.rgb(high), n.range(apart.outputs['Y'], y0, y1)), n.shader, 'Emission Color')
        n.shader.inputs['Emission Strength'].default_value = 1

    return room.nodes(('mist', key), build, '#000000', 1)


# The Moon's near side: longitude and latitude in degrees, with the size of each dark sea, and of each bright splash.
SEAS = (
    (-16, 33, 19), (17, 28, 11), (31, 8, 13), (59, 17, 8), (51, -8, 11), (35, -15, 6), (-17, -21, 11), (-39, -24, 7),
    (-23, -10, 7), (4, 13, 5), (2, 2, 4), (-31, 7, 9), (-50, 34, 12), (-58, 16, 14), (-48, -2, 12), (-25, 57, 6),
    (0, 58, 6), (22, 56, 6), (-68, -5, 4),
)
SPLASHES = ((-11, -43, 34), (-20, 10, 15), (-38, 8, 10), (-47, 24, 9), (61, -9, 9), (47, 16, 8), (54, -32, 9))


def moonscape(room):
    """The near side faces the part's own +Z, with its north up and its east to the right."""
    face = lambda east, north: Vector((cos(north) * sin(east), sin(north), cos(north) * cos(east)))

    def build(n):
        def dot(place, direction):
            node = n.add('ShaderNodeVectorMath', operation='DOT_PRODUCT')
            n.link(place, node, 0)
            node.inputs[1].default_value = direction
            return node.outputs['Value']

        way = n.add('ShaderNodeVectorMath', operation='NORMALIZE')
        n.link(n.where(), way, 0)
        way = way.outputs[0]
        rough = n.add('ShaderNodeTexNoise', Scale=5, Detail=8, Roughness=0.62)
        n.link(way, rough, 'Vector')
        push = n.add('ShaderNodeVectorMath', operation='MULTIPLY_ADD')
        n.link(rough.outputs['Color'], push, 0)
        push.inputs[1].default_value = (0.14, 0.14, 0.14)
        n.link(way, push, 2)
        bent = n.add('ShaderNodeVectorMath', operation='SUBTRACT')
        n.link(push.outputs[0], bent, 0)
        bent.inputs[1].default_value = (0.07, 0.07, 0.07)

        sea = 0
        for east, north, size in SEAS:
            one = n.range(dot(bent.outputs[0], face(east, north)), cos(size + 3), cos(max(0.5, size - 4)))
            sea = n.math('MAXIMUM', one, sea)
        fine = n.add('ShaderNodeTexNoise', Scale=16, Detail=8, Roughness=0.66)
        n.link(way, fine, 'Vector')
        ground = n.blend('#b9b3a6', '#e8e3d6', n.range(fine.outputs[0], 0.36, 0.66))
        lava = n.blend('#4c4a4b', '#77736e', n.range(fine.outputs[0], 0.34, 0.68))
        color = n.mix(ground, lava, n.math('MULTIPLY', sea, 0.92))

        for east, north, reach in SPLASHES:
            out = face(east, north)
            side = Vector((0, 1, 0)).cross(out).normalized()
            angle = n.math('ARCTAN2', dot(way, side), dot(way, out.cross(side)))
            streaks = n.add('ShaderNodeTexNoise', noise_dimensions='1D', Scale=5.5, Detail=3, Roughness=0.7)
            n.link(angle, streaks, 'W')
            near = dot(way, out)
            ray = n.math(
                'MULTIPLY', n.range(near, cos(reach), cos(reach * 0.12)), n.range(streaks.outputs[0], 0.46, 0.66)
            )
            ray = n.math(
                'MAXIMUM', n.math('MULTIPLY', ray, 0.75), n.range(near, cos(reach * 0.16), cos(reach * 0.10))
            )
            color = n.mix(color, n.rgb('#f6f2e8'), n.math('MULTIPLY', ray, 0.8))

        height = 0
        for scale, deep in ((5.5, 1.0), (12, 0.55), (26, 0.28)):
            cells = n.add('ShaderNodeTexVoronoi', Scale=scale, Randomness=1)
            n.link(way, cells, 'Vector')
            far = cells.outputs['Distance']
            bowl = n.math('SUBTRACT', n.range(far, 0.16, 0.30), n.range(far, 0.30, 0.44))
            floor = n.range(far, 0.20, 0.30, -0.8, 0)
            some = n.add('ShaderNodeSeparateXYZ')
            n.link(cells.outputs['Color'], some, 0)
            pit = n.math('MULTIPLY', n.math('ADD', bowl, floor), n.range(some.outputs['X'], 0.45, 0.62, 0, deep))
            height = n.math('ADD', pit, height)
        height = n.math('MULTIPLY', height, n.range(sea, 0, 1, 1, 0.25))
        height = n.math('ADD', height, n.math('MULTIPLY', fine.outputs[0], n.range(sea, 0, 1, 0.9, 0.2)))
        bump = n.add('ShaderNodeBump', Strength=0.55, Distance=0.012)
        n.link(height, bump, 'Height')
        n.link(bump.outputs[0], n.shader, 'Normal')
        n.color(color)

    return room.nodes('moonscape', build, '#cfcac0', 0.95)


def carpet(room, w, d):
    """A woven rug by its own x and z: a dark border with a gold line, and rows of diamonds on red."""

    def build(n):
        apart = n.add('ShaderNodeSeparateXYZ')
        n.link(n.where(), apart, 0)
        x, z = apart.outputs['X'], apart.outputs['Z']
        edge = n.math(
            'MINIMUM',
            n.math('SUBTRACT', w / 2, n.math('ABSOLUTE', x)),
            n.math('SUBTRACT', d / 2, n.math('ABSOLUTE', z)),
        )

        def diamonds(size, low, high):
            u = n.math('DIVIDE', n.math('PINGPONG', x, size), size)
            v = n.math('DIVIDE', n.math('PINGPONG', z, size), size)
            return n.range(n.math('ADD', u, v), low, high)

        within = lambda a, b: n.math('MULTIPLY', n.range(edge, a, a + 0.002), n.range(edge, b, b + 0.002, 1, 0))
        color = n.mix(n.rgb('#6e2420'), n.rgb('#8c3a2a'), diamonds(0.125, 0.96, 1.0))
        color = n.mix(color, n.rgb('#c79a55'), n.math('MULTIPLY', diamonds(0.125, 0.34, 0.30), 0.9))
        color = n.mix(color, n.rgb('#1b2a4a'), diamonds(0.125, 0.20, 0.17))
        color = n.mix(color, n.rgb('#1b2a4a'), within(-1, 0.135))
        color = n.mix(color, n.rgb('#c79a55'), n.math('MULTIPLY', within(0.045, 0.115), diamonds(0.035, 0.6, 0.5)))
        color = n.mix(color, n.rgb('#c79a55'), within(0.128, 0.140))
        color = n.mix(color, n.rgb('#c79a55'), within(0.026, 0.034))
        weave = n.add('ShaderNodeTexNoise', Scale=60, Detail=3, Roughness=0.7)
        n.link(n.where(), weave, 'Vector')
        n.color(n.scale(color, n.range(weave.outputs[0], 0.3, 0.7, 0.72, 1.12)))

    return room.nodes(('carpet', w, d), build, '#6e2420', 0.95)


def palette(room):
    return SimpleNamespace(
        walnut=grain(room, 'walnut', '#7a4b2c', '#3b2213', (7, 0.6, 7), fixed=True),
        round=grain(room, 'walnut round', '#7a4b2c', '#402616', (0.6, 9, 0.6), fixed=True),
        dado=grain(room, 'dado', '#6a3f25', '#341d10', (6, 0.6, 6), fixed=True),
        dark=grain(room, 'dark walnut', '#4a2c1a', '#25140b', (7, 0.6, 7), fixed=True),
        plank=grain(room, 'plank', '#83522f', '#432817', (0.6, 7, 7)),
        post=grain(room, 'post', '#83522f', '#432817', (7, 0.6, 7)),
        navy=room.mottled('#2f4d84', '#253f6e', scale=3, amount=0.7, rough=0.5),
        dome=room.mottled('#345080', '#29416c', scale=1.6, amount=0.8, rough=0.7),
        brass=room.metal('#c99a45', 0.28),
        dull=room.metal('#9c7434', 0.42),
        # For small parts that must be seen in the dark, where real brass would only mirror it.
        gilt=room.paint('#c2913f', 0.35, coat=0.5),
        steel=room.metal('#9aa0a8', 0.35),
        iron=room.paint('#23282d', 0.45),
        green=room.paint('#2b6650', 0.32, coat=0.5),
        black=room.paint('#0d0e10', 0.5),
        stone=room.mottled('#77756f', '#5e5c58', scale=9, amount=0.6, rough=0.9),
        paper=room.mottled('#d8c9a6', '#c3b188', scale=7, amount=0.7, rough=0.9),
        chart=room.mottled('#1d3563', '#162a52', scale=6, amount=0.6, rough=0.8),
        leather=room.mottled('#5e231d', '#43170f', scale=14, amount=0.6, rough=0.5, coat=0.1),
        hide=room.mottled('#7b5230', '#5d3b20', scale=12, amount=0.6, rough=0.55),
        wool=room.mottled('#b98a3c', '#a07331', scale=30, amount=0.7, rough=0.95),
        cloth=room.mottled('#33476b', '#263857', scale=26, amount=0.7, rough=0.95),
        ink=room.paint('#e9dfc2', 0.8),
        rope=room.mottled('#a98a5e', '#7d6340', scale=40, amount=0.8, rough=0.95),
        leaf=room.mottled('#3f6b3a', '#294c2a', scale=20, amount=0.8, rough=0.6),
        clay=room.mottled('#a5583a', '#864229', scale=10, amount=0.6, rough=0.85),
        lens=room.nodes('lens', lambda n: None, '#101c38', 0.08),
        flame=shade(room),
        sky=night(room),
        floor=boards(room),
    )


# --- the building ---------------------------------------------------------------------------------------------------


def shell(room, m):
    room.floor([spot(a, R)[::2] for a in range(0, 360, 5)], (0, 0, 0), m.floor, detail=0.85)
    wall = lambda a, y: spot(a, R, y)
    skin(room, wall, spread(JAMB, 360 - JAMB, 88), (0, 0.9, SPRING), m.navy, detail=0.7)
    skin(room, wall, spread(-JAMB, JAMB, 8), (0, SILL), m.dado, toward=(0, 0.5, 0))
    # The dome, as rings about an axis from left to right, so that two of them are the edges of the slit.
    dome = lambda u, v: (R * sin(u), SPRING + R * cos(u) * sin(v), -R * cos(u) * cos(v))
    for side in (-1, 1):
        skin(room, dome, spread(side * JAMB, side * 90, 10), spread(0, 180, 24), m.dome, detail=0.7)
    skin(room, dome, spread(-JAMB, JAMB, 3), spread(OPEN, 180, 10), m.dome, detail=0.7)

    # The two great ribs beside the slit, whose inner sides are its edges, and the frame below them.
    foot = math.sqrt(R * R - SLIT * SLIT)
    for side in (-1, 1):
        a, b = sorted((side * SLIT, side * (SLIT + 0.13)))
        sweep(
            room, [(foot - 0.13, a), (foot + 0.32, a), (foot + 0.32, b), (foot - 0.13, b)], 0, 180, m.walnut, arch=0
        )
        c = side * (SLIT + 0.065)
        sweep(
            room,
            [
                (foot - 0.145, c - 0.018), (foot - 0.125, c - 0.018),
                (foot - 0.125, c + 0.018), (foot - 0.145, c + 0.018),
            ],
            2, 178, m.brass, arch=0,
        )
        # Cut where they go into the wall and the skirting.
        post = room.box(0.13, SPRING - SILL + 0.2, 0.45, (c, SILL - 0.2, -foot - 0.095), m.walnut, bevel=0.008)
        cut(post, y=(0.4, 0.8, 1.2, 1.5), z=(0.13,))
        post = room.box(0.16, SILL - 0.05, 0.20, (c, 0, -foot), m.walnut, bevel=0.008)
        cut(post, y=(0.19, 0.55), z=(-0.005, 0.035))
        base = room.box(0.19, 0.19, 0.24, (c, 0, -foot), m.walnut, bevel=0.010)
        cut(base, x=(-0.079, 0.079), z=(-0.005, 0.035))
    room.box(2 * SLIT + 0.34, 0.07, 0.58, (0, SILL - 0.07, -foot - 0.04), m.plank, bevel=0.012)
    room.box(2 * SLIT + 0.30, 0.035, 0.05, (0, SILL - 0.105, -foot + 0.20), m.plank, bevel=0.006)
    ends = [(foot - 0.1, -SLIT), (foot + 0.3, -SLIT), (foot + 0.3, SLIT), (foot - 0.1, SLIT)]
    sweep(room, ends, OPEN, OPEN + 3, m.walnut, arch=0)

    # The ribs of the dome lean on those two.
    for k in range(2, 23):
        a = 15 * k
        top = math.degrees(math.acos(min(1, (SLIT + 0.1) / (R * abs(sin(a)))))) if abs(sin(a)) > 0.28 else 76
        rib = [(R - 0.085, -0.032), (R + 0.02, -0.032), (R + 0.02, 0.032), (R - 0.085, 0.032)]
        sweep(room, rib, 0, top, m.walnut, arch=a, step=7.5)
    plate = [(R, -0.16), (R - 0.12, -0.16), (R - 0.12, -0.02), (R - 0.05, 0.04), (R, 0.04)]
    sweep(room, [(r, SPRING + y) for r, y in plate], GAP - 2.5, 362.5 - GAP, m.round)


def bays():
    """The middle of each panel of the wall that can be seen, from the slit round to the slit."""
    return [23, *(15 * k + 7.5 for k in range(6, 22) if k not in (11, 12)), 337]


def panelling(room, m):
    start, end = JAMB + 2, 358 - JAMB
    skirting = [(R, 0), (R - 0.05, 0), (R - 0.05, 0.13), (R - 0.03, 0.17), (R, 0.17)]
    chair_rail = [(0, 0.86), (0.04, 0.86), (0.065, 0.90), (0.065, 0.93), (0.03, 0.95), (0, 0.95)]
    skin(room, lambda a, y: spot(a, R - 0.004, y), spread(start, end, 86), (0.1, 0.9), m.dado, detail=0.5)
    for a, b in ((start, SHELVES[0]), (SHELVES[1], 173), (187, end)):
        sweep(room, skirting, a, b, m.round, step=3.75)
        sweep(room, [(R - r, y) for r, y in chair_rail], a, b, m.round, step=3.75)
    for a, b, low in ((start, SHELVES[0], 2.02), (*SHELVES, 2.2), (SHELVES[1], end, 2.02)):
        frieze = [(R, low), (R - 0.03, low), (R - 0.03, DECK - 0.155), (R, DECK - 0.155)]
        sweep(room, frieze, a, b, m.round, step=3.75)
    sweep(room, skirting, -JAMB, JAMB, m.round, step=3.75)
    raised = [(R, 0.25), (R - 0.022, 0.28), (R - 0.022, 0.77), (R, 0.80)]
    for a in bays():
        half = 5.6 if a > 30 and a < 330 else 5.0
        sweep(room, raised, a - half, a + half, m.walnut, step=3.75, smooth=20)
        for y in (1.03, 1.93):
            sweep(
                room, [(R, y), (R - 0.02, y + 0.004), (R - 0.02, y + 0.022), (R, y + 0.026)],
                a - half, a + half, m.round, step=3.75,
            )
        for side in (-1, 1):
            fin(
                room, [(R, 1.03), (R - 0.018, 1.03), (R - 0.018, 1.956), (R, 1.956)],
                a + side * (half - 0.2), 0.026, m.walnut,
            )
    for a in (-9.2, 0, 9.2):
        sweep(room, raised, a - 3.9, a + 3.9, m.walnut, step=3.75, smooth=20)
    bracket = [
        (R, 1.86), (R - 0.09, 1.90), (R - 0.2, 2.06), (R - 0.45, 2.20),
        (EDGE + 0.08, 2.24), (EDGE + 0.08, 2.32), (R, 2.32),
    ]
    for k in range(2, 23):
        a = 15 * k
        if k == 12:
            continue
        if not SHELVES[0] < a < SHELVES[1]:
            fin(room, [(R, 0), (R - 0.065, 0), (R - 0.065, 2.3), (R, 2.3)], a, 0.11, m.walnut)
            fin(room, [(R, 0), (R - 0.08, 0), (R - 0.08, 0.2), (R, 0.2)], a, 0.13, m.walnut)
        fin(room, bracket, a, 0.075, m.walnut)


def gallery(room, m):
    for a, b in lengths(GAP, 360 - GAP):
        # Smaller pieces round the hatch, which covers most of each.
        skin(
            room, lambda a, r: spot(a, r, DECK - 0.16), spread(a, b, 6 if a == 150 else 3),
            (EDGE + 0.05, 3.27, 3.5, R), m.dark, toward=(0, 0, 0), detail=0.5,
        )
    fascia = [
        (EDGE + 0.05, 2.24), (EDGE, 2.26), (EDGE, 2.44), (EDGE - 0.03, 2.46), (EDGE - 0.03, DECK), (EDGE + 0.05, DECK)
    ]
    sweep(room, fascia, GAP, 360 - GAP, m.round)
    rail(room, EDGE - 0.004, 2.35, 0.012, GAP, 360 - GAP, m.brass)
    hand = [(0, 0), (0.08, 0), (0.08, 0.04), (0.06, 0.06), (0.02, 0.06), (0, 0.04)]
    sweep(room, [(EDGE + r, 3.40 + y) for r, y in hand], GAP, 360 - GAP, m.round)
    for y in (DECK + 0.1, 3.28):
        rail(room, EDGE + 0.04, y, 0.011, GAP, 360 - GAP, m.brass)
    for k in range(4, 69):
        if k % 3:
            room.cylinder(
                0.009, 0.70, spot(5 * k, EDGE + 0.04, DECK + 0.1), m.brass, sides=6 if k < 16 or k > 56 else 4
            )
    for a in (GAP + 0.6, *(15 * k for k in range(2, 23)), 359.4 - GAP):
        with room.at(spot(a, EDGE + 0.04, DECK), -a):
            room.box(0.07, 0.94, 0.07, (0, 0, 0), m.walnut)
            room.ball(0.04, (0, 1.01, 0), m.brass, sides=10)


def outside(room, m):
    far, eye = 40, Vector((0, 1.5, 0))
    # The sky is painted by direction, so it can stand on flat sides. A curved one would be cut up on the texture and
    # show its joints, and its bent faces would hide their own middles. Each side reaches a little past the next, and
    # what stands behind the host is a finer piece just in front of the others.
    low, high, past = -2.7, 1.5 + far, far + 0.3
    skin(room, lambda x, y: (x, y, -far), (-16.2, 16.2), (low, 35), m.sky, detail=0.65)
    skin(room, lambda x, y: (x, y, -far - 0.05), (-past, past), (low, high + 0.3), m.sky, detail=0.16)
    for side in (-1, 1):
        skin(room, lambda z, y: (side * far, y, z), (-past, 4), (low, high + 0.3), m.sky, detail=0.1)
    skin(room, lambda x, z: (x, high, z), (-past, past), (-past, 36), m.sky, detail=0.1)

    # What stars there are, by hue and by how strongly they shine.
    pick, kinds = room.random, {}
    for hours, up, magnitude, tint in (*(star for figure in FIGURES.values() for star in figure), *LOOSE):
        way = aloft(hours, up, TONIGHT)
        if way.y > -0.02 and way.z < 0.2:
            kinds.setdefault((tint, 2.0), []).append((way, 0.022 + 0.017 * max(0.0, 4 - magnitude)))
    for i in range(1500):
        # More of them where the visitor looks first.
        wide, high = (13, (-1, 30)) if i < 620 else (75, (0, 130))
        az, el = pick.uniform(-wide, wide), pick.uniform(*high)
        way = Vector((cos(el) * sin(az), sin(el), -cos(el) * cos(az)))
        if abs(way.dot(GALAXY)) > 0.12 and pick.random() < 0.5 or el < 3 and pick.random() < 0.6:
            continue
        size = min(0.045, 0.013 + 0.006 * pick.paretovariate(1.8))
        key = (pick.choice(('blue', 'white', 'white', 'amber')), 0.55 if size < 0.022 else 1.1)
        kinds.setdefault(key, []).append((way, size))
    for (tint, strength), stars in kinds.items():
        places = [(eye + (far - 0.5) * way, size, -way) for way, size in stars]
        dots(room, places, spark(room, TINTS[tint], strength))

    # Two lines of hills, the nearer one darker, and the slope the observatory stands on.
    distant = lambda az: -1.7 + 0.8 * sin(5 * az + 40) + 0.35 * sin(17 * az) + 0.15 * sin(41 * az)
    close = lambda az: -3.4 + 0.7 * sin(4 * az + 200) + 0.3 * sin(13 * az + 70) + 0.12 * sin(37 * az)
    hills(room, 36, distant, mist(room, 'far hills', (0.058, 0.118, 0.215), (0.036, 0.075, 0.150), -1.5, 1.7))
    hills(room, 26, close, mist(room, 'near hills', (0.030, 0.062, 0.115), (0.013, 0.028, 0.058), -1.6, 0.6))
    slope = lambda z: -0.9 + 0.27 * (z + 4)
    skin(
        room, lambda x, z: (x, slope(z), z), (-26, 26), (-27, -8),
        mist(room, 'slope', (0.016, 0.032, 0.060), (0.010, 0.020, 0.036), -7, -1), detail=0.12,
    )
    firs = mist(room, 'firs', (0.014, 0.030, 0.054), (0.006, 0.014, 0.026), 0, 3)
    for az, r, h in (
        (-6.4, 17, 5.0), (-7.5, 19, 6.2), (-8.3, 15, 5.4), (-9.8, 16, 6.4),
        (-11.6, 13, 5.2), (-13.0, 17, 7.0), (-14.8, 15, 6.6),
        (-18, 12, 5.4), (-20, 16, 7.0), (-23, 14, 6.0), (7.4, 18, 4.8),
        (8.4, 20, 6.4), (9.3, 15, 5.5), (10.9, 17, 6.6), (13.5, 13, 5.0),
        (15.0, 17, 7.0), (17, 15, 6.2), (22, 12, 5.6), (25, 16, 7.0), (29, 14, 6.2), (-27, 16, 7.0), (-31, 13, 6.0),
    ):
        with room.at(spot(az, r, slope(-r * cos(az))), -az):
            fir(room, h, firs)
    # A village, asleep but for a few windows.
    windows = [(Vector(spot(az, 23.2, 1.5 + 23.2 * math.tan(math.radians(el)))), r) for az, el, r in (
        (4.6, -3.0, 0.035), (4.95, -3.15, 0.028), (5.2, -2.95, 0.030),
        (5.35, -3.3, 0.035), (5.75, -3.1, 0.026), (6.2, -3.35, 0.032),
        (6.5, -3.0, 0.024), (3.9, -3.35, 0.026), (-5.9, -3.5, 0.03),
        (-6.3, -3.4, 0.026), (12, -3.2, 0.03), (12.6, -3.4, 0.03), (-19, -3.0, 0.03),
    )]
    dots(room, [(at, r, (eye - at).normalized()) for at, r in windows], spark(room, (1.0, 0.62, 0.25), 1.5))


def hills(room, r, top, mat):
    """A line of them, `top` degrees above the eye, in three flat pieces, which are too wide for a tree to hide."""
    for a, b in ((-75, -24), (-24, 24), (24, 75)):
        away = lambda az: r * cos((b - a) / 2) / cos(az - (a + b) / 2)
        crest = [spot(az, away(az), 1.5 + away(az) * math.tan(math.radians(top(az)))) for az in spread(b, a, 30)]
        points = [*crest, spot(a, r, 1.5 - 0.35 * r), spot(b, r, 1.5 - 0.35 * r)]
        room.add(room.mesh(points, [tuple(range(len(points)))]), (0, 0, 0), mat, detail=0.12)


def fir(room, h, mat):
    """A tree against the sky. It is only a shape, because nobody gets near enough to see round it."""
    pick, tiers, sides = room.random, 12, ([], [])
    for k in range(tiers):
        for branches in sides:
            reach = 0.19 * h * (1 - k / tiers) ** 0.8 * pick.uniform(0.7, 1.12)
            y = h * (0.10 + 0.84 * (k + pick.uniform(-0.2, 0.2)) / tiers)
            branches += [
                (reach, y - 0.030 * h), (0.86 * reach, y - 0.006 * h),
                ((0.72 - 0.4 * k / tiers) * reach, y + 0.030 * h),
            ]
    right, left = sides
    outline = [(0.012 * h, 0), *right, (0, h), *((-x, y) for x, y in reversed(left)), (-0.012 * h, 0)]
    mesh = room.mesh([(x, y, 0) for x, y in outline], [tuple(range(len(outline)))])
    if mesh.polygons[0].normal.z < 0:
        mesh.flip_normals()
    room.add(mesh, (0, 0, 0), mat, detail=0.4)


# --- the things -----------------------------------------------------------------------------------------------------


def telescope(room, m):
    """A long refractor on a German mount.

    One of its two axes lies along the Earth's own, so that one slow turn follows a star.
    """
    x, _, z = PIER
    turned = lambda *profile, mat, **how: room.lathe(profile, (0, 0, 0), mat, **how)
    room.lathe([(0.52, 0), (0.52, 0.085), (0.505, 0.10)], PIER, m.stone, sides=40)
    with room.at(PIER):
        turned(
            (0.30, 0.10), (0.30, 0.14), (0.26, 0.155), (0.23, 0.17),
            (0.205, 0.30), (0.165, 0.95), (0.15, 1.33), (0.18, 1.36), (0.18, 1.374), (0.18, 1.399),
            (0.18, 1.41), (0.14, 1.44), (0.115, 1.62), (0.095, 1.72), mat=m.green,
        )
        turned((0.179, 1.373), (0.188, 1.38), (0.188, 1.392), (0.179, 1.40), mat=m.brass)
        turned((0.228, 0.172), (0.240, 0.18), (0.236, 0.195), (0.222, 0.20), mat=m.brass)
        for k in range(8):
            room.cylinder(0.017, 0.022, (0.28 * sin(45 * k), 0.14, 0.28 * cos(45 * k)), m.brass, sides=6)
    with along(room, HUB, POLE):
        turned(
            (0.06, -0.60), (0.092, -0.585), (0.092, -0.53), (0.078, -0.51), (0.078, -0.42),
            (0.078, -0.33), (0.078, -0.25), (0.10, -0.225), (0.10, -0.19), mat=m.green,
        )
        turned((0.03, -0.50), (0.16, -0.50), (0.16, -0.488), (0.03, -0.488), mat=dial(room, 0.15, 48, 4), sides=40)

    # The clock that drives it: a box on the pier with its wheels showing, and a rod up to the worm.
    drive = (x + 0.02, 0.98, z + 0.24)
    with room.at(drive):
        cut(room.box(0.25, 0.30, 0.17, (0, 0, 0), m.green, bevel=0.008), x=(-0.10, 0.10), y=(0.025, 0.275))
        for y in (-0.02, 0.30):
            cut(room.box(0.27, 0.02, 0.19, (0, y, 0), m.brass, bevel=0.004), x=(-0.117, 0.117), z=(-0.077, 0.077))
        room.box(0.20, 0.25, 0.006, (0, 0.025, 0.086), m.black)
        for gx, gy, r, teeth in ((-0.035, 0.17, 0.052, 22), (0.045, 0.125, 0.034, 15), (-0.03, 0.075, 0.026, 12)):
            gear(room, r, teeth, 0.006, (gx, gy, 0.092), m.gilt, tilt=90)
            room.cylinder(0.006, 0.014, (gx, gy, 0.092), m.steel, tilt=90, sides=8)
        room.cylinder(0.034, 0.02, (0.02, 0.318, 0), m.brass, sides=16)
        room.tube([(0.10, 0.318, 0), (0.10, 0.60, -0.06), (0.04, 0.80, -0.10)], 0.008, m.brass, sides=6)
        # The crank that winds it, turned up to where a hand finds it.
        room.tube(
            [(0.125, 0.16, 0.02), (0.165, 0.16, 0.02), (0.165, 0.23, 0.02), (0.20, 0.23, 0.02)],
            0.007, m.steel, sides=6,
        )
        room.cylinder(0.013, 0.05, (0.20, 0.23, 0.02), m.post, roll=-90, sides=8)
    # A lamp on a bent arm, to read the circles and wind the clock by.
    room.tube(
        [
            (x + 0.14, 1.36, z + 0.05), (x + 0.24, 1.40, z + 0.16),
            (HOOD[0], HOOD[1] + 0.12, HOOD[2]), (HOOD[0], HOOD[1] + 0.06, HOOD[2]),
        ],
        0.008, m.brass, bend=0.05, sides=6,
    )
    room.lathe([(0.052, 0), (0.040, 0.035), (0.016, 0.06), (0.010, 0.075)], HOOD, m.brass, sides=20)
    room.cylinder(0.044, 0.004, (HOOD[0], HOOD[1] - 0.003, HOOD[2]), m.flame, sides=18)
    shiny, bright = ghost(room, '#c99a45', 0.3, 1), ghost(room, '#d09c45', 0.3)
    with room.moving((drive[0] + 0.02, drive[1] + 0.338, drive[2]), spin=(0, 2.618, 0), thing='telescope'):
        room.cylinder(0.005, 0.185, (0, 0, 0), shiny, sides=6)
        room.cylinder(0.016, 0.018, (0, 0.17, 0), shiny, sides=10)
        room.cylinder(0.015, 0.02, (0, 0.012, 0), shiny, sides=10)
        for side in (-1, 1):
            room.tube([(0, 0.18, 0), (side * 0.068, 0.10, 0), (0, 0.024, 0)], 0.0045, shiny, sides=5)
            room.ball(0.022, (side * 0.068, 0.10, 0), bright, sides=12)

    with room.moving(HUB, tilt=LATITUDE, spin=(0, -0.001, 0), thing='telescope'):
        # From here on by its place in the room, as it stands before it moves.
        room.frame = Matrix()
        with along(room, HUB, POLE):
            gear(room, 0.20, 48, 0.026, (0, -0.185, 0), m.brass)
            turned((0.07, -0.16), (0.105, -0.15), (0.105, 0.10), (0.085, 0.13), (0.05, 0.14), mat=m.green, sides=24)
            turned((0.05, 0.14), (0.05, 0.155), (0.03, 0.16), mat=m.brass, sides=20)
        with along(room, HUB, ARM):
            turned(
                (0.10, -0.19), (0.085, -0.17), (0.0785, -0.145), (0.072, -0.12), (0.072, 0.14),
                (0.085, 0.16), (0.085, 0.18), mat=m.green, sides=24,
            )
            turned((0.088, 0.182), (0.135, 0.182), (0.135, 0.194), (0.03, 0.194), mat=m.brass, sides=36)
            turned(
                (0.017, 0.19), (0.017, 0.355), (0.017, 0.54), (0.017, 0.56), (0.030, 0.562), (0.030, 0.58),
                mat=m.steel, sides=12,
            )
            turned((0.115, 0.36), (0.125, 0.37), (0.125, 0.44), (0.115, 0.45), mat=m.green, sides=28)
            turned((0.09, 0.465), (0.098, 0.472), (0.098, 0.525), (0.09, 0.532), mat=m.green, sides=28)
        across = SIGHT.cross(ARM)
        block(room, CRADLE + 0.13 * ARM, 0.045 * across, 0.30 * SIGHT, 0.028 * ARM, m.green, bevel=0.006)
        with along(room, CRADLE, SIGHT):
            tube(room, m, turned)


def tube(room, m, turned):
    """The telescope itself, along its own +Y. Its +Z is the side the visitor sees."""
    turned((0.108, -0.95), (0.108, -0.34), (0.108, 0.34), (0.108, 1.02), mat=m.green, sides=36)
    for y in (-0.30, 0.30):
        turned((0.109, y - 0.03), (0.122, y - 0.024), (0.122, y + 0.024), (0.109, y + 0.03), mat=m.brass, sides=36)
        for turn in (100, 190, 280):
            room.cylinder(
                0.010, 0.02, (0.118 * sin(turn), y, 0.118 * cos(turn)), m.steel, tilt=90, turn=turn, sides=6
            )
    turned((0.109, 0.955), (0.118, 0.962), (0.118, 0.985), (0.109, 0.992), mat=m.brass, sides=36)
    # The dew shield, with the lens deep inside it.
    turned(
        (0.110, 1.0), (0.142, 1.02), (0.142, 1.36), (0.151, 1.366),
        (0.151, 1.394), (0.142, 1.40), (0.132, 1.394), (0.130, 1.06),
        mat=m.brass, sides=36,
    )
    room.cylinder(0.129, 0.008, (0, 1.062, 0), m.lens, sides=28)
    # The tail: a cone, the focusing tube with its rack and wheels, and an eyepiece that looks up at the observer.
    turned(
        (0.052, -1.21), (0.056, -1.20), (0.056, -1.12), (0.066, -1.10), (0.100, -1.0),
        (0.117, -0.99), (0.117, -0.95), (0.109, -0.94), mat=m.brass, sides=32,
    )
    turned((0.038, -1.36), (0.038, -1.21), mat=m.brass, sides=20)
    room.box(0.012, 0.13, 0.008, (0, -1.345, 0.040), m.steel)
    room.cylinder(0.007, 0.17, (-0.085, -1.17, 0.060), m.steel, roll=-90, sides=8)
    for side in (-1, 1):
        room.lathe(
            [(0.026, 0), (0.031, 0.004), (0.031, 0.014), (0.026, 0.018)],
            (side * 0.085 - 0.009, -1.17, 0.060), m.brass, roll=-90, sides=18,
        )
    block(room, (0, -1.395, 0), (0.042, 0, 0), (0, 0.040, 0), (0, 0, 0.044), m.dull, bevel=0.008)
    room.lathe(
        [(0.024, 0), (0.024, 0.07), (0.028, 0.075), (0.028, 0.10), (0.022, 0.125), (0.012, 0.126)],
        (0, -1.395, 0.044), m.brass, tilt=90, sides=20,
    )
    room.cylinder(0.021, 0.006, (0, -1.395, 0.168), m.black, tilt=90, sides=16)
    # A ring to steer it by, and the little telescope that finds the way.
    room.ring(0.185, 0.010, (0, -0.93, 0), m.brass, sides=36, thick=6)
    for turn in (20, 140, 260):
        room.tube(
            [(0.115 * sin(turn), -0.97, 0.115 * cos(turn)), (0.185 * sin(turn), -0.93, 0.185 * cos(turn))],
            0.006, m.brass, sides=5,
        )
    fx, fz = 0.19 * sin(-38), 0.19 * cos(-38)
    room.lathe(
        [
            (0.012, -0.98), (0.017, -0.97), (0.017, -0.90), (0.013, -0.88), (0.022, -0.80),
            (0.022, -0.42), (0.030, -0.40), (0.030, -0.28), (0.026, -0.275),
        ],
        (fx, 0, fz), m.brass, sides=18,
    )
    for y in (-0.72, -0.48):
        room.ring(0.029, 0.007, (fx, y, fz), m.dull, sides=16, thick=6)
        room.tube(
            [(0.10 * sin(-38), y, 0.10 * cos(-38)), (0.162 * sin(-38), y, 0.162 * cos(-38))], 0.008, m.dull, sides=6
        )


# Distance from the sun, size, height of the arm, where it starts, radians a second and colour. The speeds keep their
# true proportions: Mercury goes round four times while the Earth goes round once.
WANDERERS = (
    (0.108, 0.013, 1.090, 35, 2.17, '#8d8378'),
    (0.165, 0.022, 1.075, 250, 0.85, '#e3cd9a'),
    (0.240, 0.024, 1.060, 310, 0.52, '#3f77b5'),
    (0.312, 0.017, 1.045, 160, 0.28, '#b5583a'),
)


def orrery(room, m):
    sun = 1.175
    # So close to the lamp in the Sun, the shine of smoother brass is brighter than the texture holds, and turns lemon.
    brass = ghost(room, '#c99a45', 0.55, 1)
    with room.at(ORRERY):
        for k in range(3):
            a = 120 * k + 40
            legs = [(0.02, 0.30), (0.053, 0.29), (0.12, 0.27), (0.21, 0.16), (0.25, 0.05), (0.31, 0.03)]
            room.tube([(r * sin(a), y, r * cos(a)) for r, y in legs], 0.022, m.walnut, bend=0.06, sides=8)
            room.lathe(
                [(0.018, 0), (0.026, 0.012), (0.018, 0.03)], (0.315 * sin(a), 0, 0.315 * cos(a)), m.brass, sides=12
            )
        room.lathe(
            [
                (0.02, 0.20), (0.045, 0.215), (0.058, 0.26), (0.055, 0.32), (0.034, 0.36), (0.028, 0.48),
                (0.036, 0.62), (0.052, 0.67), (0.040, 0.71), (0.060, 0.79), (0.085, 0.85),
            ],
            (0, 0, 0), m.walnut, sides=24,
        )
        room.lathe(
            [
                (0.165, 0.85), (0.18, 0.856), (0.18, 0.876), (0.168, 0.882),
                (0.168, 0.950), (0.185, 0.956), (0.185, 0.972), (0.175, 0.972), (0.03, 0.974),
            ],
            (0, 0, 0), m.brass, sides=40, detail=1.5,
        )
        room.cylinder(0.176, 0.0015, (0, 0.9735, 0), dial(room, 0.14, 36, 3), sides=40, detail=1.5)
        room.lathe(
            [(0.026, 0.973), (0.026, 1.0), (0.014, 1.012), (0.0135, 1.028), (0.011, 1.11)],
            (0, 0, 0), m.brass, sides=16,
        )
        # The outer ring, with the year on it, and the arms that carry it.
        ring = [(0.476, 1.018), (0.514, 1.018), (0.514, 1.031), (0.476, 1.031)]
        sweep(room, ring, 0, 360, dial(room, 0.495, 48, 4), step=7.5, detail=3)
        for k in range(4):
            a = 90 * k + 20
            path = [(0.16, 0.915), (0.24, 0.90), (0.36, 0.935), (0.44, 1.0), (0.493, 1.020)]
            room.tube([(r * sin(a), y, r * cos(a)) for r, y in path], 0.0075, m.brass, bend=0.05, sides=6)
        # The lever that starts it, on the side the host comes to.
        room.box(0.028, 0.02, 0.05, (-0.437, 1.018, 0.29), m.dull, turn=-56)
        room.tube([(-0.437, 1.035, 0.29), (-0.452, 1.085, 0.30)], 0.006, m.steel, sides=6)
        room.ball(0.015, (-0.455, 1.095, 0.302), m.leather, sides=12)

        room.ball(0.062, (0, sun, 0), spark(room, (1.0, 0.66, 0.30), 2.0), sides=28)
        room.ring(0.064, 0.004, (0, sun, 0), m.brass, sides=28, thick=5)
        room.ring(0.064, 0.004, (0, sun, 0), m.brass, sides=28, thick=5, tilt=90)
        room.lamp((0, sun, 0), 7, '#ffb566', 0.06)
        # The two giants stand still: their years are too long to wait for.
        giant = room.nodes('giant', lambda n: stripes(n, 46), '#d2a679', 0.5)
        ringed = room.nodes('ringed', lambda n: stripes(n, 60), '#d9c08c', 0.5)
        for r, a, y, size, mat in ((0.385, 58, 1.030, 0.044, giant), (0.452, 196, 1.018, 0.033, ringed)):
            at = (r * sin(a), sun, r * cos(a))
            room.tube([(0, y, 0), (at[0], y, at[2])], 0.0045, m.brass, sides=5)
            room.cylinder(0.0035, sun - y, (at[0], y, at[2]), m.brass, sides=5)
            room.ball(size, at, mat, sides=22, detail=1.4)
        with along(room, at, (0.35, 1, 0.2)):
            sweep(
                room, [(0.045, -0.001), (0.066, -0.001), (0.066, 0.001), (0.045, 0.001)],
                0, 360, m.wool, step=10, detail=1.4,
            )

    for r, size, y, a, speed, color in WANDERERS:
        with room.moving(ORRERY, turn=a, spin=(0, speed, 0), thing='orrery'):
            room.cylinder(0.0145, 0.011, (0, y - 0.005, 0), brass, sides=14)
            room.tube([(0, y, 0), (0, y, r)], 0.004, brass, sides=5)
            room.cylinder(0.003, sun - y, (0, y, r), brass, sides=5)
            room.ball(size, (0, sun, r), ghost(room, color, 0.5), sides=20, detail=1.4)
            if r == 0.240:
                room.tube([(0, 1.13, r), (0.02, 1.145, r + 0.036), (0.022, sun, r + 0.038)], 0.0022, brass, sides=4)
                room.ball(0.0085, (0.022, sun, r + 0.038), ghost(room, '#d8d4ca', 0.7), sides=12)


def stripes(n, count):
    """The bands of a cloudy planet, by height."""
    apart = n.add('ShaderNodeSeparateXYZ')
    n.link(n.where(), apart, 0)
    wave = n.add('ShaderNodeTexNoise', noise_dimensions='1D', Scale=count, Detail=2, Roughness=0.6)
    n.link(apart.outputs['Y'], wave, 'W')
    n.color(n.blend('#a86d43', '#ead3ab', n.range(wave.outputs[0], 0.36, 0.64)))


def moon(room, m):
    """A globe of the Moon with its near side to the visitor. The orrery's sun lights it, so it shows a phase."""
    (x, y, z), r = MOON, 0.262
    room.ball(r, MOON, moonscape(room), sides=56, turn=35, tilt=4, detail=3.2)
    with room.at((x, 0, z), 35):
        room.lathe(
            [
                (0.02, 0.05), (0.06, 0.055), (0.075, 0.09), (0.05, 0.14), (0.034, 0.18), (0.028, 0.36),
                (0.040, 0.50), (0.055, 0.54), (0.036, 0.58), (0.030, 0.66), (0.05, 0.70), (0.05, 0.725),
            ],
            (0, 0, 0), m.walnut, sides=24,
        )
        for k in range(4):
            a = 90 * k + 45
            foot = [(0.0, 0.10), (0.12, 0.085), (0.22, 0.05), (0.27, 0.022)]
            room.tube([(r * sin(a), h, r * cos(a)) for r, h in foot], 0.021, m.walnut, bend=0.05, sides=8)
            room.ball(0.022, (0.275 * sin(a), 0.022, 0.275 * cos(a)), m.brass, sides=10)
        # Half a hoop from pole to pole, behind it on the dark side.
        hoop = [(-(r + 0.036) * sin(t), y - (r + 0.036) * cos(t), 0) for t in spread(0, 180, 22)]
        room.tube(hoop, 0.010, m.brass, sides=8, turn=28)
        room.cylinder(0.011, 0.06, (0, y - r - 0.05, 0), m.brass, sides=10)
        room.cylinder(0.011, 0.052, (0, y + r - 0.004, 0), m.brass, sides=10)
        room.ball(0.017, (0, y + r + 0.056, 0), m.brass, sides=12)
        room.lathe([(0.05, 0.725), (0.055, 0.73), (0.055, 0.742), (0.02, 0.755)], (0, 0, 0), m.brass, sides=20)


def lantern(room, m):
    """A pierced ball with a lamp in it, on a round table. What it throws on the dome is in `projected`."""
    ball, y = 0.15, 1.04
    with room.at(LANTERN):
        room.lathe(
            [(0.305, 0.70), (0.315, 0.706), (0.315, 0.728), (0.305, 0.735)], (0, 0, 0), m.plank, sides=40, detail=1.2
        )
        room.lathe(
            [(0.05, 0.08), (0.06, 0.12), (0.032, 0.20), (0.028, 0.42), (0.045, 0.56), (0.034, 0.62), (0.08, 0.70)],
            (0, 0, 0), m.walnut, sides=20,
        )
        for k in range(3):
            a = 120 * k + 15
            room.tube(
                [(r * sin(a), h, r * cos(a)) for r, h in ((0.02, 0.17), (0.12, 0.13), (0.20, 0.05), (0.25, 0.02))],
                0.02, m.walnut, bend=0.05, sides=8,
            )
        room.lathe(
            [(0.105, 0.735), (0.11, 0.742), (0.11, 0.758), (0.085, 0.772), (0.03, 0.80), (0.022, 0.86)],
            (0, 0, 0), m.brass, sides=28,
        )
        with room.at((0, y, 0), -62):
            room.tube([(0.182 * cos(t), 0.182 * sin(t), 0) for t in spread(180, 360, 18)], 0.010, m.brass, sides=8)
            for side in (-1, 1):
                room.cylinder(0.016, 0.035, (side * 0.150, 0, 0), m.brass, roll=-90 * side, sides=12)
            # The lever that opens the shutter behind the holes, on the side of the slit and the room's middle.
            room.tube([(-0.070, 0, 0.133), (-0.089, 0.004, 0.170)], 0.006, m.brass, sides=6)
            room.ball(0.015, (-0.094, 0.005, 0.179), m.leather, sides=12)
        room.ring(ball + 0.001, 0.006, (0, y, 0), m.brass, sides=36, thick=6)
        room.lathe(
            [(0.03, 0), (0.026, 0.012), (0.012, 0.02), (0.014, 0.04), (0.004, 0.05)],
            (0, y + ball - 0.003, 0), m.brass, sides=16,
        )
        room.box(0.16, 0.022, 0.11, (0.17, 0.735, 0.13), m.hide, turn=25, bevel=0.004)
        room.box(0.15, 0.003, 0.10, (0.17, 0.757, 0.13), m.paper, turn=25)

        ways = [way for way in around(110) if abs(way.y) >= 0.07 and way.y <= 0.94]
        holes = [(way, room.random.uniform(0.0035, 0.0075)) for way in ways]
        pierced(room, ball, [(way, 1.6 * r) for way, r in holes], (0, y, 0), m)
        # Just over the hole: any higher, and the hole would count as hidden behind it.
        rays = [(Vector((0, y, 0)) + (ball + 0.0002) * way, 1.7 * r, way) for way, r in holes]
    with room.moving(LANTERN, thing='lantern', when='on'):
        dots(room, rays, spark(room, (1.0, 0.86, 0.62), 2.0), large=0)


def around(count):
    """So many ways out from the middle of a ball, evenly spread."""
    ups = [1 - 2 * (i + 0.5) / count for i in range(count)]
    wide = [math.sqrt(1 - up * up) for up in ups]
    return [Vector((w * sin(137.508 * i), up, w * cos(137.508 * i))) for i, (up, w) in enumerate(zip(ups, wide))]


def pierced(room, ball, holes, at, m):
    """A ball with six-sided holes in it, from pairs of the way out to a hole and how wide it is from its middle."""
    corners = []
    for way, wide in holes:
        side = way.orthogonal().normalized()
        over = way.cross(side)
        corners += [(ball * way + wide * (cos(60 * k) * side + sin(60 * k) * over)).normalized() for k in range(6)]
    # Edges along the band about its middle and the knob on top, and points between the holes.
    bands = ((-0.037, 40), (0.037, 40), (0.98, 14))
    edges = [
        Vector((math.sqrt(1 - up * up) * sin(360 * k / n), up, math.sqrt(1 - up * up) * cos(360 * k / n)))
        for up, n in bands for k in range(n)
    ]
    taken = [*((hole, wide + 0.009) for hole, wide in holes), *((edge, 0.010) for edge in edges)]
    between = [way for way in around(420) if all((way - other).length > far / ball for other, far in taken)]
    # The skin round them all runs straight across each hole, and there it is taken off again.
    shape = bmesh.new()
    for way in (*corners, *edges, *between):
        shape.verts.new(ball * way)
    bmesh.ops.convex_hull(shape, input=shape.verts[:])
    over_hole = lambda face: any(
        (face.calc_center_median() / ball - way).length < 0.8 * wide / ball for way, wide in holes
    )
    bmesh.ops.delete(shape, geom=[face for face in shape.faces if over_hole(face)], context='FACES_ONLY')
    skin = bpy.data.meshes.new('ball')
    shape.to_mesh(skin)
    shape.free()
    room.add(room.outward(skin), at, m.dull, smooth=180, detail=2.6)
    faces = [tuple(range(6 * k, 6 * k + 6)) for k in range(len(holes))]
    room.add(room.mesh([ball * way for way in corners], faces), at, spark(room, (0.16, 0.055, 0.014), 0.5), detail=2)


def projected(room):
    """The winter sky that the lantern throws on the dome, the Hunter over the shelves, and stars on the walls."""
    pick, stars = room.random, []
    turned = Matrix.Rotation(math.radians(-62), 3, 'Y')
    middle, r = Vector((0, SPRING, 0)), R - 0.10
    ways = [
        (turned @ aloft(hours, up, 5.6), 0.009 + 0.0035 * max(0.0, 3.8 - magnitude))
        for hours, up, magnitude, _ in (*(star for figure in FIGURES.values() for star in figure), *LOOSE)
    ]
    for _ in range(690):
        a, up = pick.uniform(0, 360), math.degrees(math.asin(pick.uniform(0.03, 0.97)))
        ways.append((Vector((cos(up) * sin(a), sin(up), -cos(up) * cos(a))), pick.choice((0.005, 0.0065, 0.0085))))
    for way, size in ways:
        over = math.degrees(math.atan2(way.y, -way.z))
        # There is nothing for them to fall on in the open slit.
        if way.y > 0.03 and (over > OPEN + 4 or abs(way.x * r) > SLIT + 0.2):
            stars.append((middle + r * way, size, -way))
    # On the walls they lie close, and pass behind the posts. The shelves have enough to look at.
    for _ in range(330):
        a = pick.uniform(SHELVES[1] + 2, 342)
        at = Vector(spot(a, R - 0.012, pick.uniform(0.98, 2.0)))
        stars.append((at, pick.choice((0.005, 0.0065, 0.0085, 0.011)), Vector(spot(a, -1))))
    with room.moving((0, 0, 0), spin=(0, 0.003, 0), thing='lantern', when='on'):
        dots(room, stars, spark(room, (1.0, 0.88, 0.66), 1.7), large=0)


# --- furniture ------------------------------------------------------------------------------------------------------


def knob(room, at, m, r=0.013):
    room.lathe(
        [(0.6 * r, 0), (0.45 * r, 0.6 * r), (r, 1.2 * r), (0.8 * r, 1.9 * r), (0, 2.1 * r)],
        at, m.brass, sides=10, tilt=90,
    )


def shelves(room, m):
    start, end = SHELVES
    pick = room.random
    skin(room, lambda a, y: spot(a, R - 0.012, y), spread(start, end, 18), (0.1, 2.3), m.dark, detail=0.5)
    for k in range(5):
        a = start + 15 * k
        fin(room, [(R, 0), (FRONT, 0), (FRONT, 2.24), (R, 2.24)], a, 0.042, m.walnut)
        fin(
            room, [(FRONT, 0.0), (FRONT - 0.014, 0.0), (FRONT - 0.014, 2.14), (FRONT, 2.14)],
            a, 0.066, m.walnut, bevel=0.003,
        )
    for y in (*BOARDS[1:], 2.14):
        sweep(room, [(R, y), (FRONT + 0.006, y), (FRONT + 0.006, y + 0.026), (R, y + 0.026)], start, end, m.round)
    sweep(
        room, [(R, 0.70), (FRONT - 0.05, 0.70), (FRONT - 0.06, 0.712), (FRONT - 0.05, 0.74), (R, 0.74)],
        start, end, m.round,
    )
    sweep(room, [(R, 0), (FRONT + 0.03, 0), (FRONT + 0.03, 0.13), (R, 0.13)], start, end, m.dark)
    sweep(
        room,
        [
            (FRONT + 0.03, 2.16), (FRONT - 0.02, 2.17),
            (FRONT - 0.05, 2.215), (FRONT - 0.05, 2.24), (FRONT + 0.03, 2.24),
        ],
        start, end, m.round,
    )
    for k in range(8):
        a = start + 7.5 * k + 3.75
        half = 3.32
        edge = FRONT + 0.012
        sweep(
            room, [(edge + 0.02, 0.11), (edge, 0.11), (edge, 0.68), (edge + 0.02, 0.68)],
            a - half, a + half, m.walnut, step=3.5,
        )
        sweep(
            room, [(edge, 0.17), (edge - 0.012, 0.19), (edge - 0.012, 0.60), (edge, 0.62)],
            a - half + 0.75, a + half - 0.75, m.round, step=3.5, smooth=20,
        )
        with room.at(spot(a + (2.9 if k % 2 == 0 else -2.9), edge, 0.40), -a):
            knob(room, (0, 0, 0), m)
        if k % 2:
            # What the two doors close on.
            stile = [(edge + 0.05, 0.12), (edge + 0.02, 0.12), (edge + 0.02, 0.71), (edge + 0.05, 0.71)]
            fin(room, stile, start + 7.5 * k, 0.07, m.dark)

    curios = {
        (0, 1): (3.2, hourglass), (1, 2): (8.4, little_globe), (2, 0): (3.6, chest),
        (3, 1): (6.5, little_globe), (0, 3): (9.6, chest), (2, 3): (6.0, vase),
    }
    tones = ('#6b2f2a', '#2f4a3c', '#27406b', '#8a6a3a', '#5b3a28', '#a88f68', '#3c3a44', '#7a4a35', '#44606b')
    for bay in range(4):
        for shelf, y in enumerate(BOARDS):
            low = start + 15 * bay + 0.75
            free = [(low, low + 13.4)]
            if (bay, shelf) in curios:
                where, draw = curios[bay, shelf]
                with room.at(spot(low + where, 3.70, y + (0.026 if shelf else 0)), -(low + where)):
                    draw(room, m)
                free = [(low, low + where - 1.7), (low + where + 1.7, low + 13.4)]
            for a, b in free:
                books(room, m, a, b, y + (0.026 if shelf else 0), tones)


def books(room, m, a, b, floor, tones):
    """A row of books between two angles. Most rows end early, with the last book leaning on the others."""
    pick = room.random
    wide = lambda metres: math.degrees(metres / 3.70)
    tall = pick.uniform(0.22, 0.27)
    end = b - pick.choice((0, 0, 0.8, 2.6))

    def book(angle, w, h, d, y=0.0, roll=0.0):
        front, corner = d / 2, 0.007
        outline = [
            (-w / 2, -d / 2), (w / 2, -d / 2), (w / 2, front - corner),
            (0.24 * w, front), (-0.24 * w, front), (-w / 2, front - corner),
        ]
        cover = binding(room, pick.choice(tones), pick.random() < 0.4)
        with room.at(spot(angle, 3.72, floor + y), -angle):
            room.slab(outline, h, (0, 0, 0), cover, roll=roll)

    while a < end:
        w = pick.uniform(0.022, 0.05)
        if a + wide(w) > end:
            break
        book(a + wide(w / 2), 0.96 * w, tall * pick.uniform(0.82, 1.06), pick.uniform(0.15, 0.19))
        a += wide(w)
    if b - a > 2.3:
        w, h, lean = 0.03, 0.9 * tall, 11
        book(a + wide(w / 2 * cos(lean) + h * sin(lean)), w, h, 0.17, y=w / 2 * sin(lean), roll=lean)


def hourglass(room, m):
    room.cylinder(0.05, 0.012, (0, 0, 0), m.walnut, sides=20)
    room.cylinder(0.05, 0.012, (0, 0.168, 0), m.walnut, sides=20)
    room.lathe(
        [(0.03, 0.012), (0.038, 0.04), (0.006, 0.09), (0.038, 0.14), (0.03, 0.168)], (0, 0, 0), m.paper, sides=16
    )
    for k in range(3):
        room.cylinder(0.004, 0.156, (0.042 * sin(120 * k), 0.012, 0.042 * cos(120 * k)), m.brass, sides=5)


def little_globe(room, m):
    room.lathe([(0.05, 0), (0.05, 0.012), (0.012, 0.02), (0.01, 0.06)], (0, 0, 0), m.walnut, sides=18)
    room.ball(0.068, (0, 0.14, 0), room.mottled('#a5613c', '#7d4028', scale=14, amount=0.5, rough=0.7), sides=22)
    room.tube([(0.078 * sin(t), 0.14 - 0.078 * cos(t), 0) for t in spread(-20, 200, 14)], 0.004, m.brass, sides=5)


def chest(room, m):
    room.box(0.17, 0.085, 0.12, (0, 0, 0), m.post, bevel=0.004)
    room.box(0.176, 0.03, 0.126, (0, 0.087, 0), m.post, bevel=0.006)
    room.box(0.022, 0.035, 0.006, (0, 0.066, 0.061), m.brass)


def vase(room, m):
    room.lathe(
        [(0.03, 0), (0.05, 0.03), (0.06, 0.08), (0.04, 0.13), (0.02, 0.16), (0.028, 0.18)],
        (0, 0, 0), m.chart, sides=20,
    )


def ladder(room, m):
    """It leans on a brass rail along the shelves, and rolls."""
    a = 37
    rail(room, FRONT - 0.07, 2.075, 0.011, SHELVES[0] + 0.6, SHELVES[1] - 0.6, m.brass, sides=8)
    for k in range(5):
        fin(
            room, [(FRONT, 2.065), (FRONT - 0.07, 2.065), (FRONT - 0.07, 2.085), (FRONT, 2.085)],
            SHELVES[0] + 1.2 + 14.4 * k, 0.014, m.brass,
        )
    low, high = Vector((0, 0.05, -2.72)), Vector((0, 2.16, -(FRONT - 0.09)))
    way = (high - low).normalized()
    with room.at((0, 0, 0), -a):
        for side in (-1, 1):
            block(
                room, (low + high) / 2 + Vector((side * 0.20, 0, 0)), (0.014, 0, 0),
                (high - low) / 2, 0.032 * way.cross(Vector((1, 0, 0))), m.walnut, bevel=0.004,
            )
            room.cylinder(0.042, 0.024, (side * 0.20 + 0.012 + 0.012 * side, 0.042, -2.72), m.dull, roll=90, sides=18)
            room.tube(
                [
                    high + Vector((side * 0.20, -0.02, 0.0)), high + Vector((side * 0.20, 0.02, -0.03)),
                    high + Vector((side * 0.20, -0.06, -0.05)),
                ],
                0.008, m.brass, sides=5,
            )
        for k in range(8):
            at = low + (0.13 + 0.112 * k) * (high - low)
            block(room, at, (0.19, 0, 0), (0, 0.011, 0), (0, 0, 0.038), m.plank, bevel=0.003)


def desk(room, m):
    """The long side with the drawers faces the room. Its own +X runs toward the visitor."""
    top = 0.77
    with room.at(DESK, -65):
        room.box(1.36, 0.032, 0.72, (0, top - 0.032, 0), m.plank, bevel=0.008, detail=1.2)
        room.box(1.30, 0.03, 0.66, (0, top - 0.062, 0), m.plank, bevel=0.006)
        room.box(1.08, 0.002, 0.46, (0, top, 0.02), m.leather, detail=1.2)
        for side in (-1, 1):
            x = side * 0.43
            room.box(0.37, top - 0.062, 0.60, (x, 0, 0), m.post, bevel=0.006)
            room.box(0.39, 0.07, 0.62, (x, 0, 0), m.post, bevel=0.006)
            for y, h in ((0.10, 0.24), (0.36, 0.15), (0.53, 0.15)):
                room.box(0.31, h, 0.014, (x, y, 0.303), m.plank, bevel=0.004)
                room.tube(
                    [
                        (x - 0.045, y + h / 2 + 0.01, 0.311), (x - 0.04, y + h / 2 - 0.006, 0.335),
                        (x + 0.04, y + h / 2 - 0.006, 0.335), (x + 0.045, y + h / 2 + 0.01, 0.311),
                    ],
                    0.0045, m.brass, sides=5,
                )
        room.box(0.50, 0.09, 0.014, (0, top - 0.155, 0.303), m.plank, bevel=0.004)
        knob(room, (0, top - 0.11, 0.31), m)
        room.box(0.52, 0.45, 0.02, (0, top - 0.52, -0.27), m.post)

        # The lamp, whose light is one of the room's lamps.
        with room.at((-0.50, top, -0.20)):
            room.lathe(
                [
                    (0.085, 0), (0.085, 0.012), (0.03, 0.028), (0.014, 0.05),
                    (0.011, 0.20), (0.018, 0.21), (0.011, 0.22), (0.011, 0.40),
                ],
                (0, 0, 0), m.brass, sides=24,
            )
            room.lathe([(0.155, 0.33), (0.085, 0.49)], (0, 0, 0), m.flame, sides=32)
            room.ring(0.156, 0.004, (0, 0.33, 0), m.brass, thick=5)
            room.ring(0.086, 0.004, (0, 0.49, 0), m.brass, sides=24, thick=5)
            room.ball(0.012, (0, 0.505, 0), m.brass, sides=10)
            room.tube([(0.06, 0.34, 0.05), (0.06, 0.26, 0.05)], 0.0015, m.brass, sides=4)
            room.ball(0.006, (0.06, 0.255, 0.05), m.brass, sides=8)
        room.tube(
            [
                (-0.50, top + 0.006, -0.28), (-0.52, top + 0.006, -0.355),
                (-0.52, top - 0.10, -0.38), (-0.53, 0.02, -0.40), (-0.70, 0.008, -0.52),
            ],
            0.004, m.black, bend=0.03, sides=5,
        )

        # The chart being worked on, held flat by a book and a lens, and a page of notes under it.
        chart = starmap(room, 'desk chart', 0.60, 0.46, 0.19, 0.0022, lying=True)
        room.box(0.60, 0.003, 0.46, (-0.02, top + 0.0035, 0.03), chart, turn=7, detail=3)
        room.box(
            0.40, 0.002, 0.30, (0.24, top + 0.0015, -0.10),
            notes(room, 'page', 0.40, 0.30, (0.12, 0.05, 0.062)), turn=-11, detail=2,
        )
        with room.at((0.47, top + 0.002, -0.17), -14):
            for w, d, h, y, mat in (
                (0.24, 0.17, 0.036, 0, '#2f4a3c'), (0.22, 0.16, 0.028, 0.036, '#6b2f2a'),
                (0.19, 0.14, 0.032, 0.064, '#27406b'),
            ):
                room.box(w - 0.008, h - 0.008, d - 0.006, (0.002, y + 0.004, 0), m.paper)
                for lift in (0, h - 0.004):
                    board = room.box(w, 0.004, d, (0, y + lift, 0), room.paint(mat, 0.5))
                    cut(board, x=(0.02 - w / 2, w / 2 - 0.02), z=(0.014 - d / 2, d / 2 - 0.014))
                # The spine goes round the ends of both boards, a hair proud of them.
                room.box(0.005, h + 0.001, d + 0.001, (-w / 2 + 0.0015, y - 0.0005, 0), room.paint(mat, 0.5))
            armillary(room, m, (0, 0.096, 0), 0.075)
        # A mug, pencils, dividers, a lens and an open notebook.
        with room.at((-0.44, top + 0.002, 0.16)):
            room.lathe(
                [(0.036, 0), (0.040, 0.01), (0.040, 0.088), (0.036, 0.09), (0.034, 0.075), (0.0, 0.074)],
                (0, 0, 0), m.clay, sides=22,
            )
            room.tube(
                [(-0.038, 0.072, 0), (-0.068, 0.066, 0), (-0.068, 0.030, 0), (-0.038, 0.022, 0)],
                0.005, m.clay, bend=0.02, sides=6,
            )
        with room.at((-0.27, top, -0.20)):
            room.lathe(
                [(0.034, 0), (0.036, 0.09), (0.032, 0.09), (0.030, 0.02), (0.0, 0.02)], (0, 0, 0), m.dull, sides=18
            )
            for k, (h, color) in enumerate(
                ((0.17, '#b5583a'), (0.16, '#d0a33a'), (0.18, '#2f5a7a'), (0.15, '#1d1d1f'))
            ):
                room.cylinder(
                    0.0036, h, (0.012 * sin(95 * k), 0.022, 0.012 * cos(95 * k)),
                    color, sides=6, tilt=9 * cos(95 * k), roll=-9 * sin(95 * k),
                )
        for lean in (-13, 13):
            room.tube(
                [
                    (0.10, top + 0.010, 0.17),
                    (0.10 + 0.15 * cos(20 + lean), top + 0.008, 0.17 - 0.15 * sin(20 + lean)),
                ],
                0.0035, m.brass, sides=5,
            )
        room.ball(0.008, (0.10, top + 0.011, 0.17), m.brass, sides=10)
        room.ring(0.036, 0.005, (-0.235, top + 0.011, 0.215), m.brass, sides=24, thick=6)
        room.cylinder(0.0345, 0.004, (-0.235, top + 0.009, 0.215), m.lens, sides=20)
        room.tube([(-0.20, top + 0.011, 0.226), (-0.115, top + 0.011, 0.252)], 0.006, m.post, sides=6)
        with room.at((0.40, top + 0.002, 0.17), 12):
            room.box(0.30, 0.004, 0.21, (0, 0, 0), m.leather, bevel=0.002)
            for side, sketch in ((-1, (0.5, 0, 0.01)), (1, (0.015, -0.045, 0.034))):
                page = notes(room, f'notebook {side}', 0.142, 0.20, sketch)
                room.box(0.142, 0.010, 0.20, (side * 0.0725, 0.004, 0), page, detail=2.5)

    # Rolled charts in a basket beside it.
    with room.at((2.52, 0, -0.18)):
        room.lathe(
            [(0.10, 0), (0.115, 0.02), (0.135, 0.34), (0.142, 0.36), (0.130, 0.36), (0.127, 0.30), (0.11, 0.04)],
            (0, 0, 0), m.rope, sides=22,
        )
        for k, (h, mat) in enumerate(
            ((0.72, m.paper), (0.62, m.chart), (0.80, m.paper), (0.66, m.ink), (0.56, m.paper))
        ):
            a = 72 * k
            room.lathe(
                [(0.026, 0), (0.026, 0.30), (0.026, 0.42), (0.026, h), (0.021, h), (0.021, h - 0.05)],
                (0.055 * sin(a), 0.045, 0.055 * cos(a)), mat, sides=14, tilt=6 * cos(a), roll=-6 * sin(a),
            )
            room.lathe(
                [(0.0268, 0.80 * h), (0.0268, 0.80 * h + 0.018)], (0.055 * sin(a), 0.045, 0.055 * cos(a)),
                m.leather, sides=14, tilt=6 * cos(a), roll=-6 * sin(a),
            )


def armillary(room, m, at, r):
    """The rings of the sky about a little Earth, on a foot."""
    x, y, z = at
    room.lathe(
        [(0.55 * r, 0), (0.55 * r, 0.06 * r), (0.12 * r, 0.16 * r), (0.09 * r, 0.5 * r)], at, m.brass, sides=18
    )
    middle = (x, y + 1.5 * r, z)
    room.ball(0.20 * r, middle, room.paint('#3f77b5', 0.5), sides=14)
    for size, turn, tilt in ((1.0, 20, 90), (0.95, 110, 90), (0.97, 0, 0), (0.92, 0, 23.5), (0.9, 0, -30)):
        room.ring(size * r, 0.035 * r, middle, m.brass, turn=turn, tilt=tilt, sides=30, thick=5)


def chair(room, m):
    """The desk chair, pulled out and turned to the room. Its leather is 0.47 up."""
    with room.at(CHAIR, -43):
        outline = [(-0.20, -0.20), (0.20, -0.20), (0.225, 0.10), (0.19, 0.215), (-0.19, 0.215), (-0.225, 0.10)]
        board = room.slab(outline, 0.036, (0, 0.40, 0), m.plank, bevel=0.008)
        cut(board, x=(-0.165, 0.165), z=(-0.16, 0.165))
        room.slab([(0.90 * x, 0.90 * z) for x, z in outline], 0.034, (0, 0.436, 0), m.leather, bevel=0.012)
        for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            foot, top = Vector((sx * 0.215, 0, sz * 0.205)), Vector((sx * 0.165, 0.41, sz * 0.155))
            with along(room, foot, top - foot):
                room.lathe(
                    [(0.014, 0), (0.017, 0.05), (0.024, 0.16), (0.017, 0.20), (0.025, 0.30), (0.018, 0.414)],
                    (0, 0, 0), m.post, sides=12,
                )
        for x in (-0.20, 0.20):
            room.tube([(x, 0.13, 0.19), (x, 0.13, 0.02), (x, 0.13, -0.19)], 0.011, m.post, sides=8)
        room.tube([(-0.20, 0.13, 0), (0.20, 0.13, 0)], 0.011, m.post, sides=8)
        # The back: a bowed rail on posts and spindles, all leaning a little.
        bow = lambda x, y: (
            x * (1 + 0.16 * (y - 0.44)), y, -0.185 - 0.17 * (y - 0.44) - 0.10 * (0.05 - x * x) * (y - 0.44) / 0.5
        )
        for x in (-0.185, 0.185):
            room.tube([bow(x, 0.43), bow(x, 0.66), bow(x, 0.90)], 0.015, m.post, sides=8)
        for x in (-0.11, -0.037, 0.037, 0.11):
            room.tube([bow(x, 0.43), bow(x, 0.86)], 0.008, m.post, sides=6)
        rows = [
            [Vector(bow(x, y)) + Vector((0, 0, z)) for x in spread(-0.225, 0.225, 8)]
            for y, z in ((0.84, 0.012), (0.955, 0.012), (0.955, -0.014), (0.84, -0.014))
        ]
        points = [p for row in rows for p in row]
        faces = [
            (9 * k + i, 9 * k + i + 1, 9 * ((k + 1) % 4) + i + 1, 9 * ((k + 1) % 4) + i)
            for k in range(4)
            for i in range(8)
        ]
        faces += [(0, 9, 18, 27), (8, 35, 26, 17)]
        room.add(room.outward(room.mesh(points, faces)), (0, 0, 0), m.plank, smooth=30, bevel=0.005)


BENCH = (212, 254)


def bench(room, m):
    """A seat built into the wall under the gallery, with a long cushion 0.47 up."""
    start, end = BENCH
    front, back = 3.36, R - 0.02
    sweep(room, [(back, 0), (front + 0.03, 0), (front + 0.03, 0.385), (back, 0.385)], start, end, m.dado, step=3)
    sweep(
        room, [(back, 0.385), (front, 0.385), (front - 0.006, 0.40), (front, 0.415), (back, 0.415)],
        start, end, m.round, step=3,
    )
    count = 5
    for k in range(count):
        a = start + (end - start) * (k + 0.5) / count
        sweep(
            room, [(front + 0.03, 0.07), (front + 0.014, 0.09), (front + 0.014, 0.31), (front + 0.03, 0.33)],
            a - 3.5, a + 3.5, m.walnut, step=3.5, smooth=20,
        )
    for k in range(3):
        a, b = start + 0.1 + 13.9 * k, start + 14.1 + 13.9 * k
        sweep(
            room,
            [
                (back - 0.02, 0.415), (front - 0.009, 0.415), (front - 0.012, 0.43),
                (front - 0.004, 0.458), (front + 0.014, 0.47), (back - 0.02, 0.47),
            ],
            a, b, m.cloth, step=3.4, smooth=60, bevel=0.008,
        )
    for a, turn, mat in ((217, 14, m.wool), (221.6, -8, m.leather), (248.5, -12, m.wool)):
        with room.at(spot(a, 3.70, 0.475), -a + turn):
            pillow(room, 0.40, 0.12, (0, 0.18, 0), mat, tilt=-20)
    # Somebody's blanket.
    with room.at(spot(243, 3.60, 0.472), -243 + 6):
        folded(room, 0.36, 0.25, 0.030, 3, striped(room))


def pillow(room, size, thick, at, mat, **how):
    """Square, plump in the middle and drawn out at its corners. It stands facing +Z."""
    n = 8
    us = spread(-1, 1, n)
    points = []
    for face in (1, -1):
        for v in us:
            for u in us:
                puff = ((1 - u ** 4) * (1 - v ** 4)) ** 0.5
                pull = 1 - 0.07 * (1 - abs(u) ** 2) * abs(v) - 0.07 * (1 - abs(v) ** 2) * abs(u)
                points.append((size / 2 * u * pull, size / 2 * v * pull, face * thick / 2 * puff))
    side = n + 1
    rows = [side * (side * face + row) for face in (0, 1) for row in range(n)]
    faces = [(k, k + 1, k + 1 + side, k + side) for start in rows for k in range(start, start + n)]
    mesh = room.mesh(points, faces)
    room.weld(mesh)
    return room.add(room.outward(mesh), at, mat, smooth=80, **how)


def striped(room):
    """Red wool with two light stripes near one end."""

    def build(n):
        apart = n.add('ShaderNodeSeparateXYZ')
        n.link(n.where(), apart, 0)
        off = [n.math('ABSOLUTE', n.math('SUBTRACT', apart.outputs['X'], x)) for x in (0.105, 0.136)]
        light = n.range(n.math('MINIMUM', *off), 0.0085, 0.0075)
        n.color(n.mix(n.rgb('#742c26'), n.rgb('#cdbb98'), light))

    return room.nodes('striped wool', build, '#742c26', 0.95)


def folded(room, w, d, thick, layers, mat):
    """A blanket folded to and fro, with its folds at the front and the back."""
    path = []
    for k in range(layers):
        side, y = (-1) ** k, (k + 0.5) * thick
        path += [(-side * d / 2, y), (side * d / 2, y)]
        if k < layers - 1:
            path += [(side * (d + thick * sin(t)) / 2, y + thick * (1 - cos(t)) / 2) for t in (45, 90, 135)]
    points, last = [], len(path) - 1
    for i, (z, y) in enumerate(path):
        before, after = path[max(0, i - 1)], path[min(last, i + 1)]
        out = 0.46 * thick * Vector((before[1] - after[1], after[0] - before[0])).normalized()
        points += [(x, y + s * out.y, z + s * out.x) for x in (-w / 2, w / 2) for s in (-1, 1)]
    faces = [(0, 1, 3, 2), tuple(4 * last + k for k in (0, 1, 3, 2))]
    for a, b in ((0, 1), (1, 3), (3, 2), (2, 0)):
        faces += [(4 * i + a, 4 * i + b, 4 * i + 4 + b, 4 * i + 4 + a) for i in range(last)]
    room.add(room.outward(room.mesh(points, faces)), (0, 0, 0), mat, smooth=50, bevel=0.007)


def sconce(room, m, angle):
    """A lamp on the wall, whose light is one of the room's lamps."""
    with on_wall(room, angle, 1.66, 0.065):
        rose = [(0.055, 0), (0.05, 0.012), (0.02, 0.018), (0.006, 0.019)]
        room.lathe(rose, (0, 0, 0), m.brass, tilt=90, sides=20)
        room.tube(
            [(0, 0, 0.01), (0, -0.03, 0.07), (0, 0.0, 0.125), (0, 0.06, 0.125)], 0.007, m.brass, bend=0.03, sides=6
        )
        room.lathe([(0.012, 0.03), (0.04, 0.045), (0.043, 0.055), (0.012, 0.06)], (0, 0, 0.125), m.brass, sides=18)
        room.lathe(
            [(0.036, 0.055), (0.062, 0.10), (0.066, 0.14), (0.052, 0.19), (0.058, 0.215)],
            (0, 0, 0.125), m.flame, sides=20,
        )


def framed(room, m, angle, y, w, h, mat, frame=0.032):
    """A picture on the wall."""
    with on_wall(room, angle, y, 0.022):
        room.box(w, h, 0.01, (0, 0, 0), mat, detail=1.6)
        for side in (-1, 1):
            room.box(frame, h + 2 * frame, 0.026, (side * (w + frame) / 2, -frame, 0.004), m.walnut, bevel=0.004)
            room.box(w, frame, 0.026, (0, (h if side > 0 else -frame), 0.004), m.walnut, bevel=0.004)


def pictures(room, m):
    framed(room, m, 337, 1.18, 0.56, 0.56, starmap(room, 'framed chart', 0.56, 0.56, 0.23, 0.0032))
    framed(room, m, 307.5, 1.36, 0.74, 0.20, phases(room, 0.74, 0.20))
    framed(room, m, 112.5, 1.16, 0.60, 0.66, orbits(room, 0.60, 0.66))
    framed(
        room, m, 232.5, 1.24, 0.30, 0.38,
        notes(room, 'observing notes', 0.30, 0.38, (0, 0.07, 0.085), lying=False), 0.024,
    )
    framed(room, m, 247.5, 1.34, 0.30, 0.30, starmap(room, 'little chart', 0.30, 0.30, 0.12, 0.003), 0.024)
    framed(room, m, 217.5, 1.30, 0.26, 0.32, notes(room, 'a sketch', 0.26, 0.32, (0, 0.04, 0.08), lying=False), 0.024)
    framed(room, m, 142.5, 1.22, 0.62, 0.50, spiral(room, 0.62, 0.50))


def door(room, m):
    """Behind the visitor, with the red lamp that spares their eyes on the way out."""
    with on_wall(room, 180, 0, 0.10):
        room.box(0.90, 2.02, 0.045, (0, 0.012, 0), m.post)
        for side in (-1, 1):
            room.box(0.11, 2.13, 0.13, (side * 0.505, 0, 0.0), m.post, bevel=0.008)
            for y, h in ((0.16, 0.62), (0.92, 0.95)):
                room.box(0.33, h, 0.012, (side * 0.205, y, 0.024), m.post, bevel=0.010)
                room.box(0.27, h - 0.06, 0.010, (side * 0.205, y + 0.03, 0.033), m.post, bevel=0.008)
        room.box(1.20, 0.13, 0.15, (0, 2.04, 0), m.plank, bevel=0.010)
        room.box(1.26, 0.035, 0.18, (0, 2.17, 0), m.plank, bevel=0.008)
        room.box(0.90, 0.11, 0.004, (0, 0.03, 0.024), m.dull)
        room.box(0.045, 0.20, 0.008, (0.38, 0.94, 0.024), m.brass, bevel=0.003)
        room.lathe(
            [(0.012, 0), (0.010, 0.02), (0.028, 0.035), (0.026, 0.055), (0, 0.062)],
            (0.38, 1.06, 0.032), m.brass, tilt=90, sides=18,
        )
        for y in (0.28, 1.02, 1.76):
            room.cylinder(0.011, 0.10, (-0.452, y, 0.028), m.brass, sides=8)
    with on_wall(room, 190.5, 1.80):
        room.box(0.09, 0.15, 0.025, (0, -0.075, 0.012), m.iron, bevel=0.005)
        room.lathe(
            [(0.030, 0), (0.034, 0.02), (0.034, 0.06), (0.020, 0.09), (0, 0.098)],
            (0, 0, 0.024), spark(room, (1.0, 0.055, 0.02), 1.6), tilt=90, sides=18,
        )
        for k in range(4):
            a = 45 * k
            hoop = [
                (0.040 * cos(t) * cos(a), 0.040 * cos(t) * sin(a), 0.024 + 0.105 * sin(t)) for t in spread(0, 180, 8)
            ]
            room.tube(hoop, 0.0028, m.iron, sides=4)
        room.ring(0.041, 0.003, (0, 0, 0.065), m.iron, tilt=90, sides=20, thick=4)
    room.box(0.92, 0.0012, 0.52, (0, 0.0002, 3.32), m.cloth)


def steps_up(room, m):
    """The way up to the gallery: a ladder on the wall, through a hatch."""
    with on_wall(room, 157.5, 0, 0.22):
        for side in (-1, 1):
            room.box(0.035, 2.33, 0.075, (side * 0.23, 0, 0), m.walnut, bevel=0.004)
            for y in (0.4, 1.6):
                room.box(0.03, 0.03, 0.16, (side * 0.23, y, -0.11), m.dull)
        for k in range(8):
            room.box(0.425, 0.026, 0.07, (0, 0.25 + 0.27 * k, 0), m.plank, bevel=0.004)
        room.box(0.60, 0.02, 0.50, (0, 2.306, 0.12), m.black)
        for side in (-1, 1):
            room.box(0.04, 0.035, 0.58, (side * 0.31, 2.292, 0.12), m.walnut)
            room.box(0.62, 0.035, 0.04, (0, 2.292, 0.12 + side * 0.27), m.walnut)


def tall_clock(room, m):
    with on_wall(room, 262.5, 0, 0.17):
        cut(room.box(0.44, 0.10, 0.30, (0, 0, 0), m.post, bevel=0.008), x=(-0.193, 0.193), z=(-0.128, 0.128))
        room.box(0.40, 0.42, 0.27, (0, 0.10, 0), m.post, bevel=0.006)
        room.box(0.30, 0.90, 0.21, (0, 0.52, 0), m.post, bevel=0.006)
        room.box(0.38, 0.42, 0.25, (0, 1.42, 0), m.post, bevel=0.006)
        cut(room.box(0.44, 0.05, 0.30, (0, 1.84, 0), m.post, bevel=0.010), x=(-0.183, 0.183), z=(-0.118, 0.118))
        room.box(0.36, 0.05, 0.25, (0, 1.89, 0), m.post, bevel=0.010)
        for side in (-1, 1):
            room.lathe(
                [(0.008, 0), (0.022, 0.02), (0.022, 0.035), (0.006, 0.05), (0, 0.075)],
                (side * 0.17, 1.89, 0.08), m.brass, sides=12,
            )
        # The pendulum behind its window.
        room.box(0.19, 0.66, 0.004, (0, 0.64, 0.105), m.black)
        room.cylinder(0.004, 0.46, (0.018, 0.80, 0.112), m.brass, sides=5, roll=3)
        room.lathe(
            [(0.05, 0), (0.055, 0.006), (0.04, 0.013), (0, 0.015)], (0.022, 0.80, 0.110), m.brass, tilt=90, sides=22
        )
        for side in (-1, 1):
            room.box(0.016, 0.70, 0.012, (side * 0.103, 0.62, 0.107), m.brass)
            room.box(0.22, 0.016, 0.012, (0, 0.97 + side * 0.35 - 0.008, 0.107), m.brass)
        with room.at((0, 1.63, 0.125)):
            room.sheet(0.30, 0.30, (0, -0.15, 0.004), clock_face(room, 0.15), detail=1.6)
            room.ring(0.152, 0.008, (0, 0, 0.005), m.brass, tilt=90, sides=36, thick=6)
            for a, reach, w in ((265, 0.075, 0.0045), (242, 0.115, 0.003)):
                block(
                    room, (0.45 * reach * sin(a), 0.45 * reach * cos(a), 0.0085), (w * cos(a), -w * sin(a), 0),
                    (0.55 * reach * sin(a), 0.55 * reach * cos(a), 0), (0, 0, 0.0008), m.black,
                )
            room.cylinder(0.008, 0.006, (0, 0, 0.006), m.brass, tilt=90, sides=12)


def cabinet(room, m):
    """Low drawers for charts by the left wall, with instruments on them."""
    with on_wall(room, 288, 0, 0.26):
        cut(room.box(1.0, 0.07, 0.36, (0, 0, 0), m.post, bevel=0.006), x=(-0.473, 0.473), z=(-0.163, 0.163))
        body = room.box(0.96, 0.68, 0.34, (0, 0.07, 0), m.post, bevel=0.006)
        cut(body, x=(-0.44, 0.44), y=[0.03 + 0.125 * k + h for k in range(5) for h in (0, 0.108)])
        room.box(1.04, 0.035, 0.40, (0, 0.75, 0), m.plank, bevel=0.008)
        for k in range(5):
            room.box(0.88, 0.108, 0.012, (0, 0.10 + 0.125 * k, 0.171), m.plank, bevel=0.004)
            for side in (-1, 1):
                knob(room, (side * 0.27, 0.154 + 0.125 * k, 0.177), m)
        armillary(room, m, (0.26, 0.785, 0.0), 0.16)
        with room.at((-0.22, 0.785, 0.02), 20):
            room.box(0.24, 0.05, 0.17, (0, 0, 0), m.post, bevel=0.004)
            # A sextant on its box.
            arc = [(0.10 * sin(t), 0.155 - 0.10 * cos(t), 0) for t in spread(-34, 34, 8)]
            room.tube(arc, 0.006, m.brass, sides=5)
            for t in (-34, 0, 34):
                room.tube([(0, 0.155, 0), (0.10 * sin(t), 0.155 - 0.10 * cos(t), 0)], 0.004, m.brass, sides=5)
            room.cylinder(0.010, 0.07, (0.01, 0.125, 0.02), m.dull, roll=-90, sides=10)
        room.lathe([(0.045, 0), (0.05, 0.10), (0.03, 0.13), (0.03, 0.15)], (-0.42, 0.785, -0.06), m.clay, sides=18)


def hooks(room, m):
    """By the door: a hat, a bag and an umbrella."""
    with on_wall(room, 202.5, 1.62, 0.02):
        room.box(0.70, 0.09, 0.02, (0, -0.045, 0.008), m.plank, bevel=0.005)
        for x in (-0.27, -0.09, 0.09, 0.27):
            room.tube([(x, 0, 0.015), (x, -0.01, 0.07), (x, 0.03, 0.09)], 0.007, m.brass, bend=0.02, sides=6)
            room.ball(0.012, (x, 0.032, 0.091), m.brass, sides=10)
        room.lathe(
            [(0.155, 0), (0.16, 0.006), (0.095, 0.014), (0.088, 0.08), (0.075, 0.105), (0.04, 0.098), (0, 0.10)],
            (-0.27, 0.02, 0.05), m.hide, tilt=78, sides=26,
        )
        room.tube([(0.09, 0.0, 0.08), (0.03, -0.24, 0.06), (0.03, -0.46, 0.06)], 0.007, m.hide, sides=5)
        room.tube([(0.09, 0.0, 0.08), (0.15, -0.24, 0.06), (0.15, -0.46, 0.06)], 0.007, m.hide, sides=5)
        room.box(0.27, 0.21, 0.075, (0.09, -0.64, 0.055), m.hide, bevel=0.016)
        room.box(0.275, 0.12, 0.012, (0.09, -0.545, 0.094), m.hide, bevel=0.005)
        room.box(0.03, 0.035, 0.008, (0.09, -0.56, 0.102), m.brass)
        room.lathe(
            [(0.004, -0.80), (0.022, -0.74), (0.030, -0.30), (0.012, -0.12), (0.008, -0.06)],
            (0.27, 0, 0.06), m.cloth, sides=12,
        )
        room.tube(
            [(0.27, -0.06, 0.06), (0.27, 0.05, 0.06), (0.27, 0.075, 0.08), (0.27, 0.05, 0.105), (0.27, 0.02, 0.105)],
            0.008, m.post, bend=0.02, sides=6,
        )


def shutter_gear(room, m):
    """What opens the slit: a wheel on the wall, its shaft up to the dome, and the rope for the lower shutter."""
    with on_wall(room, 22.6, 1.42):
        room.box(0.17, 0.30, 0.035, (0, -0.15, 0.018), m.iron, bevel=0.006)
        room.box(0.12, 0.13, 0.13, (0, -0.065, 0.09), m.green, bevel=0.010)
        room.cylinder(0.014, 0.10, (0, 0, 0.15), m.steel, tilt=90, sides=12)
        room.ring(0.19, 0.013, (0, 0, 0.22), m.brass, tilt=90, sides=40, thick=8)
        for k in range(6):
            room.tube(
                [(0.02 * sin(60 * k), 0.02 * cos(60 * k), 0.215), (0.185 * sin(60 * k), 0.185 * cos(60 * k), 0.22)],
                0.008, m.brass, sides=6,
            )
        room.lathe([(0.030, 0), (0.030, 0.032), (0.013, 0.037)], (0, 0, 0.20), m.brass, tilt=90, sides=18)
        room.lathe(
            [(0.012, 0), (0.017, 0.03), (0.014, 0.07), (0.016, 0.085), (0, 0.09)],
            (0.185 * sin(150), 0.185 * cos(150), 0.225), m.post, tilt=90, sides=12,
        )
        room.cylinder(0.013, 0.86, (0, 0.06, 0.085), m.steel, sides=10)
        for y in (0.30, 0.62):
            room.box(0.06, 0.03, 0.10, (0, y, 0.05), m.dull, bevel=0.004)
    # The rope runs down the great rib and round a cleat on the post.
    x, foot = SLIT + 0.065, math.sqrt(R * R - SLIT * SLIT)
    down = [(x, SPRING + 0.0 + (foot - 0.17) * sin(t), -(foot - 0.17) * cos(t)) for t in (24, 16, 8, 1)]
    room.tube([*down, (x, 2.2, -foot + 0.168), (x + 0.004, 1.42, -foot + 0.165)], 0.0075, m.rope, sides=6)
    room.box(0.022, 0.05, 0.03, (x, 1.37, -foot + 0.145), m.brass)
    room.tube([(x, 1.33, -foot + 0.166), (x, 1.46, -foot + 0.166)], 0.008, m.brass, sides=6)
    for k in range(4):
        loop = [
            (x + (0.035 + 0.006 * k) * sin(t), 1.24 - 0.015 * k - 0.14 * cos(t), -foot + 0.150 + 0.008 * k)
            for t in range(0, 360, 24)
        ]
        room.tube(loop, 0.007, m.rope, closed=True, sides=5)
    # On the other post, a thermometer.
    room.box(0.055, 0.36, 0.012, (-x, 1.36, -foot + 0.136), m.brass, bevel=0.004)
    room.cylinder(0.005, 0.27, (-x, 1.40, -foot + 0.144), m.ink, sides=6)
    room.ball(0.010, (-x, 1.395, -foot + 0.145), m.leather, sides=10)


def astrolabe(room, m):
    """A brass star finder, hung by its ring in the panel beside the clock."""
    with on_wall(room, 277.5, 1.52, 0.03):
        room.tube([(0, 0.30, -0.012), (0, 0.30, 0.012)], 0.006, m.brass, sides=8)
        room.tube([(0, 0.30, 0.008), (0, 0.225, 0.008)], 0.004, m.brass, sides=6)
        room.ring(0.022, 0.005, (0, 0.200, 0.008), m.brass, tilt=90, sides=18, thick=6)
        room.lathe(
            [(0.165, 0), (0.172, 0.004), (0.172, 0.014), (0.165, 0.018)],
            (0, 0, 0), dial(room, 0.150, 72, 6), tilt=90, sides=44,
        )
        room.cylinder(0.128, 0.004, (0, 0, 0.018), m.dull, tilt=90, sides=40)
        room.ring(0.082, 0.006, (0, -0.032, 0.024), m.brass, tilt=90, sides=32, thick=6)
        for k in range(7):
            a = 51 * k + 15
            room.tube(
                [(0.03 * sin(a), 0.03 * cos(a), 0.025), (0.118 * sin(a + 14), 0.118 * cos(a + 14), 0.025)],
                0.004, m.brass, sides=5,
            )
        block(
            room, (0, 0, 0.032), (0.158 * cos(33), 0.158 * sin(33), 0),
            (-0.010 * sin(33), 0.010 * cos(33), 0), (0, 0, 0.003), m.brass,
        )
        room.lathe([(0.014, 0), (0.014, 0.010), (0.006, 0.018)], (0, 0, 0.034), m.brass, tilt=90, sides=14)


def on_the_gallery(room, m):
    """What has been carried up there and not down again."""
    with room.at(spot(38, 3.36, DECK), -38 + 25):
        trunk(room, m, 0.62, 0.36, 0.34)
        for k, (w, h) in enumerate(((0.26, 0.045), (0.24, 0.035), (0.22, 0.04))):
            room.box(
                w, h, 0.18, (-0.12, 0.345 + 0.042 * k, 0.0),
                room.paint(('#6b2f2a', '#8a6a3a', '#27406b')[k], 0.55), turn=9 * k - 6,
            )
    with room.at(spot(24.5, 3.42, DECK), 10):
        small_telescope(room, m)
    for a, r in ((56, 3.17), (301, 3.17)):
        with room.at(spot(a, r, DECK), 40):
            fern(room, m)
    with room.at(spot(326, 3.34, DECK), 30):
        armillary(room, m, (0, 0, 0), 0.24)
    with room.at(spot(315, 3.45, DECK), 45 - 12):
        trunk(room, m, 0.50, 0.30, 0.32)
    with room.at(spot(69, 3.40, DECK), -60):
        for k in range(4):
            room.box(
                0.34 - 0.03 * k, 0.06, 0.24, (0.01 * k, 0.062 * k, 0),
                room.paint(('#2f4a3c', '#6b2f2a', '#a88f68', '#27406b')[k], 0.55), turn=11 * (k % 2) - 4,
            )
        room.cylinder(0.045, 0.75, (0.30, 0, 0.0), m.paper, sides=14, tilt=6)
        room.cylinder(0.04, 0.62, (0.38, 0, 0.06), m.chart, sides=14, roll=-7)


def trunk(room, m, w, d, h):
    room.box(w, 0.72 * h, d, (0, 0, 0), m.hide, bevel=0.008)
    room.box(w + 0.01, 0.26 * h, d + 0.01, (0, 0.73 * h, 0), m.hide, bevel=0.03)
    for x in (-0.32 * w, 0.32 * w):
        room.box(0.035, h + 0.004, d + 0.018, (x, 0, 0), m.walnut, bevel=0.004)
    room.box(0.05, 0.06, 0.012, (0, 0.66 * h, d / 2 + 0.008), m.brass, bevel=0.003)


def small_telescope(room, m):
    top = Vector((0, 0.78, 0))
    for k in range(3):
        room.tube([top, (0.27 * sin(120 * k), 0, 0.27 * cos(120 * k))], 0.013, m.post, sides=6)
    room.ball(0.035, top, m.brass, sides=12)
    with along(room, top + Vector((0, 0.055, 0)), (0.55, 0.62, 0.56)):
        room.lathe(
            [
                (0.014, -0.42), (0.018, -0.40), (0.018, -0.30), (0.030, -0.27),
                (0.030, 0.40), (0.040, 0.42), (0.040, 0.52), (0.036, 0.52),
            ],
            (0, 0, 0), m.brass, sides=18,
        )


def fern(room, m):
    """In a pot at the edge, with its fronds hanging over the rail's foot."""
    room.lathe(
        [(0.07, 0), (0.10, 0.15), (0.112, 0.155), (0.112, 0.185), (0.095, 0.185), (0.09, 0.16)],
        (0, 0, 0), m.clay, sides=18,
    )
    pick = room.random
    points, faces = [], []
    for k in range(18):
        a, reach, rise = 20 * k + pick.uniform(-8, 8), pick.uniform(0.18, 0.34), pick.uniform(0.10, 0.26)
        out, side = Vector((sin(a), 0, cos(a))), Vector((cos(a), 0, -sin(a)))
        for i, t in enumerate(spread(0, 1, 6)):
            at = Vector((0, 0.16, 0)) + reach * t * out + Vector(
                (0, rise * math.sin(math.pi * 0.72 * t) * 1.2 - 0.16 * t * t, 0)
            )
            w = 0.030 * math.sin(math.pi * (0.12 + 0.88 * t)) + 0.002
            first = len(points)
            points += [at + w * side + Vector((0, -0.4 * w, 0)), at, at - w * side + Vector((0, -0.4 * w, 0))]
            if i:
                faces += [(first - 3, first - 2, first + 1, first), (first - 2, first - 1, first + 2, first + 1)]
    for flip in (False, True):
        mesh = room.mesh(points, faces)
        if flip:
            mesh.flip_normals()
        room.add(mesh, (0, -0.0006 if flip else 0, 0), m.leaf, smooth=60)


def odds(room, m):
    """The things left standing about."""
    room.floor(
        [(x, z) for x, z in ((-0.95, -0.62), (0.95, -0.62), (0.95, 0.62), (-0.95, 0.62))],
        (2.12, 0.0012, -0.86), carpet(room, 1.9, 1.24), turn=-65,
    )
    # A case for the lenses behind the pier, and a tripod against the wall.
    with room.at((-2.42, 0, -2.36), 38):
        room.box(0.52, 0.26, 0.32, (0, 0, 0), m.post, bevel=0.006)
        room.box(0.53, 0.05, 0.33, (0, 0.262, 0), m.post, bevel=0.006)
        for x in (-0.17, 0.17):
            room.box(0.03, 0.045, 0.008, (x, 0.24, 0.163), m.brass)
        room.tube(
            [(-0.275, 0.16, -0.05), (-0.30, 0.12, -0.03), (-0.30, 0.12, 0.03), (-0.275, 0.16, 0.05)],
            0.008, m.rope, bend=0.02, sides=5,
        )
        room.lathe(
            [(0.055, 0), (0.06, 0.01), (0.06, 0.07), (0.045, 0.075), (0.04, 0.05), (0, 0.045)],
            (0.08, 0.312, 0.02), m.brass, sides=24,
        )
        room.cylinder(0.038, 0.004, (-0.12, 0.312, 0.04), m.lens, sides=20)
    # Books by the shelves that have not found their place.
    with room.at((1.05, 0, -3.18), 16):
        for k in range(5):
            room.box(
                0.27 - 0.018 * k, 0.04, 0.20 - 0.008 * k, (0, 0.041 * k, 0),
                room.paint(('#5b3a28', '#27406b', '#6b2f2a', '#2f4a3c', '#8a6a3a')[k], 0.55),
                turn=(7, -5, 11, -2, 15)[k],
            )
    # On the sill.
    with room.at((-0.76, SILL, -3.74), 30):
        room.lathe(
            [(0.05, 0), (0.066, 0.10), (0.074, 0.103), (0.074, 0.122), (0.062, 0.122)], (0, 0, 0), m.clay, sides=18
        )
        for k in range(7):
            a = 51 * k
            room.tube(
                [
                    (0, 0.11, 0), (0.03 * sin(a), 0.20, 0.03 * cos(a)),
                    (0.075 * sin(a), 0.25 + 0.02 * (k % 3), 0.075 * cos(a)),
                ],
                0.006, m.leaf, sides=4, bend=0.03,
            )


def cat(room, m):
    """The observatory's cat sits on the sill with its back to the room and watches the sky too."""
    soft = bpy.data.metaballs.new('cat')
    soft.resolution = 0.016
    for at, size in (
        ((0, 0.075, 0.030), (0.105, 0.085, 0.100)), ((-0.062, 0.050, 0.010), (0.052, 0.062, 0.085)),
        ((0.062, 0.050, 0.010), (0.052, 0.062, 0.085)), ((0, 0.150, 0.000), (0.080, 0.085, 0.074)),
        ((0, 0.215, -0.022), (0.060, 0.060, 0.056)), ((0, 0.285, -0.040), (0.064, 0.056, 0.060)),
        ((0, 0.274, -0.092), (0.028, 0.022, 0.026)), ((-0.030, 0.080, -0.072), (0.022, 0.095, 0.024)),
        ((0.030, 0.080, -0.072), (0.022, 0.095, 0.024)),
    ):
        part = soft.elements.new(type='ELLIPSOID')
        part.co, part.radius = at, 1.0
        # What is drawn is about two thirds of an element's size.
        part.size_x, part.size_y, part.size_z = (1.5 * side for side in size)
    source = bpy.data.objects.new('cat', soft)
    bpy.context.collection.objects.link(source)
    bpy.context.view_layer.update()
    body = bpy.data.meshes.new_from_object(source.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(source)
    fur = room.mottled('#33302f', '#1d1b1c', scale=22, amount=0.8, rough=0.75)
    with room.at((0.76, SILL, -3.86), 24):
        room.add(body, (0, 0, 0), fur, smooth=80)
        for side in (-1, 1):
            room.lathe(
                [(0.024, 0), (0.014, 0.022), (0, 0.040)],
                (side * 0.036, 0.322, -0.042), fur, sides=8, roll=-18 * side, smooth=80,
            )
        room.tube(
            [(0.03, 0.02, 0.10), (0.10, 0.018, 0.125), (0.155, 0.016, 0.09), (0.175, 0.016, 0.03)],
            0.014, fur, bend=0.05, sides=8,
        )


def pendant(room, m):
    """The lamp that lights the host's face hangs from the gallery at the visitor's right."""
    with room.at(spot(131, 3.24, 0)):
        for k in range(5):
            room.ring(0.012, 0.003, (0, 2.30 - 0.021 * k, 0), m.brass, sides=8, thick=4, tilt=90, turn=90 * (k % 2))
        room.lathe(
            [(0.10, 2.10), (0.115, 2.10), (0.125, 2.105), (0.09, 2.15), (0.03, 2.185), (0.02, 2.215), (0, 2.22)],
            (0, 0, 0), m.brass, sides=6, smooth=10,
        )
        room.lathe(
            [(0.085, 1.83), (0.105, 1.845), (0.105, 1.86), (0.09, 1.862)], (0, 0, 0), m.brass, sides=6, smooth=10
        )
        room.lathe([(0.088, 1.86), (0.108, 2.10)], (0, 0, 0), m.flame, sides=6, smooth=10)
        for k in range(6):
            a = 60 * k
            room.tube(
                [(0.092 * sin(a), 1.86, 0.092 * cos(a)), (0.112 * sin(a), 2.105, 0.112 * cos(a))],
                0.006, m.brass, sides=5,
            )


def lights(room):
    def unseen(light, glossy=False):
        light.visible_camera, light.visible_glossy = False, glossy

    # What polished brass throws onto a wall takes far more rays than a bake has, and comes out as stray flecks.
    bpy.context.scene.cycles.caustics_reflective = False

    # The night itself, from the slit: soft, and a beam that finds the floor.
    unseen(room.panel_light((0, 3.1, -3.5), (0, 0.5, 0.9), 120, 1.8, 3.4, '#86aef5'))
    unseen(room.spot((2.6, 10.5, -9.5), (-0.35, 0, -1.2), 12000, 30, '#8fb2ff', 0.22), True)
    unseen(room.panel_light((0, 2.9, 3.0), (0, 1.2, -2), 30, 3.6, 1.8, '#b4b8c4'))
    # The pendant: toward the middle of the room, and all about it.
    room.spot((2.30, 1.98, 1.98), (0, 0.9, -0.2), 330, 95, '#ffbd78', 0.12)
    room.lamp(spot(131, 3.24, 1.97), 42, '#ffb062', 0.09)
    for a in SCONCES:
        # The floor mirrors a bulb once, as the opening view sees it. Behind that view it would lie there like a coin.
        unseen(room.lamp(spot(a, R - 0.19, 1.76), 26, '#ffa850', 0.05), not 100 < a < 260)
    with room.at(DESK, -65):
        room.lamp((-0.50, 1.17, -0.20), 40, '#ffb062', 0.07)
    # A hooded lamp on the pier, for the drive.
    room.spot(HOOD, (PIER[0] + 0.02, 1.12, PIER[2] + 0.34), 9, 80, '#ffb769', 0.02)
    for a in (37, 60, 82):
        unseen(room.panel_light(spot(a, 3.1, 2.2), spot(a, 3.9, 1.2), 11, 0.8, 0.1, '#ffc07a'))
    # The sun of the orrery finds the globe of the Moon.
    unseen(room.spot((0.55, 1.45, -1.45), MOON, 60, 16, '#ffe2b8', 0.02))
    # Hidden lamps on the gallery floor, which draw the foot of the dome and the rail in front of it.
    for a in range(30, 360, 30):
        room.lamp(spot(a, 3.55, DECK + 0.12), 26, '#ffb163', 0.1)
    unseen(room.lamp(spot(190.5, 3.70, 1.80), 4, '#ff2a10', 0.03))


def build(room):
    m = palette(room)
    shell(room, m)
    panelling(room, m)
    gallery(room, m)
    outside(room, m)
    telescope(room, m)
    orrery(room, m)
    moon(room, m)
    lantern(room, m)
    projected(room)
    shelves(room, m)
    ladder(room, m)
    desk(room, m)
    chair(room, m)
    bench(room, m)
    for angle in SCONCES:
        sconce(room, m, angle)
    pictures(room, m)
    door(room, m)
    steps_up(room, m)
    tall_clock(room, m)
    cabinet(room, m)
    hooks(room, m)
    shutter_gear(room, m)
    astrolabe(room, m)
    on_the_gallery(room, m)
    odds(room, m)
    cat(room, m)
    pendant(room, m)
    lights(room)
    room.eye, room.target = (0, 1.52, 2.34), (0, 1.305, 0)
    # Between the shelves and the bench, as far as anybody can go.
    room.inside = (-2.8, -2.8, 2.8, 2.8)
    sharpen(room)
