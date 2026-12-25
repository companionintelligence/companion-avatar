"""Builds a room for the avatar to walk in: modelled by script in Blender, lit by Cycles, and baked to one texture.

Every place here is in the app's own metres. +Y is up, the character starts at the origin and faces the visitor, who
stands at +Z, and the room lies toward -Z. `turn` is degrees about the upright axis, counter-clockwise from above, and
a thing at turn 0 faces +Z.

A room file has one function, `build(room)`. See build.py for how to run it.
"""

import math
import random

import bpy
from mathutils import Matrix, Vector

# Blender's +Z is up. This turns the app's axes into Blender's.
AXES = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))


def place(at, turn=0, tilt=0, roll=0):
    """Where a thing goes: `tilt` tips it back about its left-right axis and `roll` leans it to the side."""
    return (
        Matrix.Translation(at)
        @ Matrix.Rotation(math.radians(turn), 4, 'Y')
        @ Matrix.Rotation(math.radians(tilt), 4, 'X')
        @ Matrix.Rotation(math.radians(roll), 4, 'Z')
    )


def linear(color):
    """A CSS colour, '#c96f3a', or three linear numbers."""
    if not isinstance(color, str):
        return (*color[:3], 1)
    channels = [int(color.lstrip('#')[i : i + 2], 16) / 255 for i in (0, 2, 4)]
    return (*(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in channels), 1)


class Room:
    def __init__(self, seed=7):
        self.random = random.Random(seed)
        self.parts = []
        self.panes = []
        # What moves, or comes and goes, as a piece of its own. Part 0 is the room itself.
        self.movers = []
        self.mover = 0
        self.frame = Matrix.Identity(4)
        self.materials = {}
        # Where the visitor's camera is when the scene opens: what shines in the bake shines as seen from here.
        self.eye, self.target = (0, 1.55, 2.4), (0, 1.2, 0)
        # Where anyone's eyes can be, as (left, back, right, front) in x and z. What cannot be seen from in there is
        # left out of the file, and what is near it gets the finer part of the texture.
        self.inside = (-3, -3, 3, 3)

    # --- where things go -------------------------------------------------------------------------------------------

    def at(self, at, turn=0):
        """`with room.at((x, y, z), turn):` places everything inside it relative to that spot."""
        room = self

        class Spot:
            def __enter__(self):
                self.outer = room.frame
                room.frame = room.frame @ place(at, turn)

            def __exit__(self, *_):
                room.frame = self.outer

        return Spot()

    def moving(self, at, turn=0, tilt=0, spin=None, thing=None, when=None):
        """`with room.moving(...):` makes one piece of everything inside it, placed relative to that spot.

        spin   radians a second about the spot's own x, y and z.
        thing  the id of the scene's thing it belongs to. It then turns only while that thing is in use.
        when   'on' or 'off': it is there only while the thing is in use, or only while it is not.

        Each piece is one more thing to draw, so a room has a few at most.
        """
        room = self

        class Spot:
            def __enter__(self):
                self.outer = room.frame, room.mover
                room.frame = room.frame @ place(at, turn, tilt)
                extras = {'spin': spin and list(spin), 'thing': thing, 'when': when}
                room.movers.append((AXES @ room.frame, {k: v for k, v in extras.items() if v}))
                room.mover = len(room.movers)

            def __exit__(self, *_):
                room.frame, room.mover = self.outer

        return Spot()

    def add(self, mesh, at, mat, turn=0, tilt=0, roll=0, smooth=None, bevel=0, detail=1, name='part'):
        """Puts a mesh, whose points are in the app's axes, into the room. Every shape below ends here."""
        thing = bpy.data.objects.new(name, mesh)
        bpy.context.collection.objects.link(thing)
        thing.matrix_world = AXES @ self.frame @ place(at, turn, tilt, roll)
        thing.data.materials.append(mat if isinstance(mat, bpy.types.Material) else self.paint(mat))
        if bevel:
            edges = thing.modifiers.new('bevel', 'BEVEL')
            edges.width = bevel
            edges.segments = 1
            edges.limit_method = 'ANGLE'
        if smooth is not None:
            for face in mesh.polygons:
                face.use_smooth = True
            mesh.set_sharp_from_angle(angle=math.radians(smooth))
        thing['detail'] = detail
        thing['mover'] = self.mover
        self.parts.append(thing)
        return thing

    # --- shapes ----------------------------------------------------------------------------------------------------

    def box(self, w, h, d, at, mat, **how):
        """`at` is the middle of its underside, so a box stands on what is under it."""
        x, z = w / 2, d / 2
        points = [(sx * x, y, sz * z) for y in (0, h) for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        faces = [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)]
        return self.add(self.mesh(points, faces), at, mat, **how)

    def slab(self, outline, h, at, mat, **how):
        """An outline of (x, z) points, given counter-clockwise from above, `h` thick."""
        n = len(outline)
        points = [(x, y, z) for y in (0, h) for x, z in outline]
        faces = [tuple(range(n - 1, -1, -1)), tuple(range(n, 2 * n))]
        faces += [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
        mesh = self.mesh(points, faces)
        mesh.validate()
        return self.add(self.outward(mesh), at, mat, **how)

    def lathe(self, profile, at, mat, sides=32, smooth=40, **how):
        """A round thing from its outline: (radius, height) pairs from the bottom up. Pots, bowls, lamps, bottles."""
        rings = [
            [(r * math.sin(a), y, r * math.cos(a)) for a in (2 * math.pi * i / sides for i in range(sides))]
            for r, y in profile
        ]
        points = [point for ring in rings for point in ring]
        faces = [
            (k * sides + i, k * sides + (i + 1) % sides, (k + 1) * sides + (i + 1) % sides, (k + 1) * sides + i)
            for k in range(len(profile) - 1)
            for i in range(sides)
        ]
        if profile[0][0] > 1e-5:
            faces.append(tuple(range(sides - 1, -1, -1)))
        if profile[-1][0] > 1e-5:
            faces.append(tuple(range((len(profile) - 1) * sides, len(profile) * sides)))
        mesh = self.mesh(points, faces)
        self.weld(mesh)
        return self.add(mesh, at, mat, smooth=smooth, **how)

    def cylinder(self, r, h, at, mat, top=None, sides=32, **how):
        """Upright, standing on `at`. `top` is another radius for its upper end. Lay it down with `tilt` or `roll`."""
        return self.lathe([(r, 0), (r if top is None else top, h)], at, mat, sides=sides, **how)

    def ball(self, r, at, mat, sides=24, squash=1, **how):
        """`at` is its middle."""
        steps = max(4, sides // 2)
        profile = [
            (r * math.sin(math.pi * i / steps), -r * squash * math.cos(math.pi * i / steps)) for i in range(steps + 1)
        ]
        return self.lathe(profile, at, mat, sides=sides, **how)

    def tube(self, points, r, mat, at=(0, 0, 0), closed=False, sides=8, bend=0, **how):
        """A pipe, wire, handle or frame through a list of points. `bend` rounds its corners by that many metres."""
        path = [Vector(p) for p in points]
        if bend:
            path = self.rounded(path, bend, closed)
        n = len(path)
        rings, normal = [], None
        for i, here in enumerate(path):
            before = path[i - 1] if i or closed else here
            after = path[(i + 1) % n] if i < n - 1 or closed else here
            along = (after - before).normalized()
            if normal is None:
                normal = along.orthogonal().normalized()
            normal = (normal - along * normal.dot(along)).normalized()
            side = along.cross(normal)
            rings.append(
                [
                    here + r * (math.cos(a) * normal + math.sin(a) * side)
                    for a in (2 * math.pi * k / sides for k in range(sides))
                ]
            )
        points3 = [p for ring in rings for p in ring]
        count = n if closed else n - 1
        faces = [
            (
                i * sides + k,
                i * sides + (k + 1) % sides,
                ((i + 1) % n) * sides + (k + 1) % sides,
                ((i + 1) % n) * sides + k,
            )
            for i in range(count)
            for k in range(sides)
        ]
        if not closed:
            faces += [tuple(range(sides - 1, -1, -1)), tuple(range((n - 1) * sides, n * sides))]
        return self.add(self.outward(self.mesh(points3, faces)), at, mat, smooth=50, **how)

    def ring(self, R, r, at, mat, sides=32, thick=8, **how):
        """A torus lying flat. Stand it up with `tilt=90`. Tyres, rims, handles."""
        return self.tube(
            [(R * math.sin(2 * math.pi * i / sides), 0, R * math.cos(2 * math.pi * i / sides)) for i in range(sides)],
            r,
            mat,
            at=at,
            closed=True,
            sides=thick,
            **how,
        )

    def sheet(self, w, h, at, mat, **how):
        """One upright side facing +Z, `at` the middle of its lower edge. Pictures, posters, screens."""
        points = [(-w / 2, 0, 0), (w / 2, 0, 0), (w / 2, h, 0), (-w / 2, h, 0)]
        return self.add(self.mesh(points, [(0, 1, 2, 3)]), at, mat, **how)

    def floor(self, outline, at, mat, up=True, **how):
        """One flat side facing up, or down for a ceiling, from (x, z) points in either order."""
        mesh = self.mesh([(x, 0, z) for x, z in outline], [tuple(range(len(outline)))])
        if (mesh.polygons[0].normal.y > 0) != up:
            mesh.flip_normals()
        return self.add(mesh, at, mat, **how)

    def wall(self, start, end, h, mat, holes=(), thick=0.12, y=0, **how):
        """A wall from one (x, z) to another, seen from its left as you walk along it.

        `holes` are (along, up, width, height) from the start of the wall: windows and doors, with their reveals.
        """
        (x0, z0), (x1, z1) = start, end
        length = math.hypot(x1 - x0, z1 - z0)
        turn = math.degrees(math.atan2(-(z1 - z0), x1 - x0))
        us = sorted({0, length, *(u for a, _, w, _ in holes for u in (a, a + w))})
        vs = sorted({0, h, *(v for _, b, _, t in holes for v in (b, b + t))})
        inside = lambda u, v: any(a < u < a + w and b < v < b + t for a, b, w, t in holes)
        points, faces = [], []

        def quad(*corners):
            faces.append(tuple(range(len(points), len(points) + 4)))
            points.extend(corners)

        for u0, u1 in zip(us, us[1:]):
            for v0, v1 in zip(vs, vs[1:]):
                if not inside((u0 + u1) / 2, (v0 + v1) / 2):
                    quad((u0, v0, 0), (u1, v0, 0), (u1, v1, 0), (u0, v1, 0))
        for a, b, w, t in holes:
            quad((a, b, -thick), (a, b + t, -thick), (a, b + t, 0), (a, b, 0))
            quad((a + w, b, 0), (a + w, b + t, 0), (a + w, b + t, -thick), (a + w, b, -thick))
            quad((a, b + t, -thick), (a + w, b + t, -thick), (a + w, b + t, 0), (a, b + t, 0))
            if b > 0:
                quad((a, b, 0), (a + w, b, 0), (a + w, b, -thick), (a, b, -thick))
        mesh = self.mesh(points, faces)
        self.weld(mesh)
        return self.add(mesh, (x0, y, z0), mat, turn=turn, **how)

    def letters(self, text, size, at, mat, depth=0.004, align='CENTER', **how):
        """Raised lettering facing +Z. `size` is the height of a capital, near enough."""
        curve = bpy.data.curves.new('letters', 'FONT')
        curve.body = text
        curve.size = size * 1.38
        curve.align_x = align
        curve.extrude = depth / 2
        curve.resolution_u = 2
        source = bpy.data.objects.new('letters', curve)
        bpy.context.collection.objects.link(source)
        mesh = bpy.data.meshes.new_from_object(source.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        bpy.data.objects.remove(source)
        return self.add(mesh, at, mat, **how)

    def pane(self, w, h, at, color='#dfeef2', opacity=0.12, **how):
        """Glass: a sheet the visitor sees through. All the glass in a room is one more draw, so use it sparingly."""
        thing = self.sheet(w, h, at, self.paint(color), **how)
        thing['opacity'] = opacity
        self.parts.remove(thing)
        self.panes.append(thing)
        return thing

    # --- light -----------------------------------------------------------------------------------------------------

    def lamp(self, at, watts, color='#ffd9a8', size=0.1):
        """A bulb, for the bake only. Give the shade a `glow` so that it looks lit."""
        light = bpy.data.lights.new('lamp', 'POINT')
        light.energy, light.color, light.shadow_soft_size = watts, linear(color)[:3], size
        return self.light(light, at)

    def panel_light(self, at, toward, watts, w=1.0, h=1.0, color='#ffffff'):
        """A soft light the size of a window or a ceiling panel."""
        light = bpy.data.lights.new('panel', 'AREA')
        light.shape, light.size, light.size_y = 'RECTANGLE', w, h
        light.energy, light.color = watts, linear(color)[:3]
        return self.light(light, at, toward)

    def spot(self, at, toward, watts, angle=50, color='#fff0dc', size=0.05):
        light = bpy.data.lights.new('spot', 'SPOT')
        light.spot_size, light.spot_blend = math.radians(angle), 0.6
        light.energy, light.color, light.shadow_soft_size = watts, linear(color)[:3], size
        return self.light(light, at, toward)

    def sun(self, toward, strength=3, color='#fff1d6', soft=0.02):
        light = bpy.data.lights.new('sun', 'SUN')
        light.energy, light.color, light.angle = strength, linear(color)[:3], soft
        return self.light(light, (0, 0, 0), toward)

    def light(self, light, at, toward=None):
        thing = bpy.data.objects.new(light.name, light)
        bpy.context.collection.objects.link(thing)
        spot = AXES @ self.frame
        here = spot @ Vector(at)
        thing.location = here
        if toward is not None:
            aim = spot @ Vector(toward) - here
            thing.rotation_euler = aim.to_track_quat('-Z', 'Y').to_euler()
        light.cycles.max_bounces = 1024
        return thing

    def sky(self, color='#9db8d6', strength=0.4):
        """Light from all round, which comes in at the windows and fills what the lamps miss."""
        world = bpy.context.scene.world or bpy.data.worlds.new('sky')
        bpy.context.scene.world = world
        world.use_nodes = True
        back = world.node_tree.nodes['Background']
        back.inputs['Color'].default_value = linear(color)
        back.inputs['Strength'].default_value = strength

    # --- surfaces --------------------------------------------------------------------------------------------------

    def surface(self, key, color, rough, metal=0, build=None, coat=0):
        if key in self.materials:
            return self.materials[key]
        mat = bpy.data.materials.new(str(key))
        mat.use_nodes = True
        shader = mat.node_tree.nodes['Principled BSDF']
        shader.inputs['Base Color'].default_value = linear(color)
        shader.inputs['Roughness'].default_value = rough
        shader.inputs['Metallic'].default_value = metal
        shader.inputs['Coat Weight'].default_value = coat
        if build:
            build(Nodes(mat.node_tree, shader))
        self.materials[key] = mat
        return mat

    def paint(self, color, rough=0.6, coat=0):
        return self.surface(('paint', color, rough, coat), color, rough, coat=coat)

    def metal(self, color='#c9ccd0', rough=0.3):
        return self.surface(('metal', color, rough), color, rough, metal=1)

    def glow(self, color, strength=2):
        """Something lit: a bulb, a screen, a sign. It also lights the bake around it."""

        def build(n):
            n.shader.inputs['Emission Color'].default_value = linear(color)
            n.shader.inputs['Emission Strength'].default_value = strength

        return self.surface(('glow', color, strength), '#000000', 0.5, build=build)

    def mottled(self, color, other, scale=6, amount=0.5, rough=0.7, coat=0):
        """Two colours in soft patches, so that a big plain surface is not one flat colour: plaster, stone, leather."""

        def build(n):
            noise = n.add('ShaderNodeTexNoise', Scale=scale, Detail=5, Roughness=0.6)
            n.link(n.where('Object'), noise, 'Vector')
            n.color(n.blend(color, other, n.range(noise.outputs[0], 0.5 - amount / 2, 0.5 + amount / 2)))

        return self.surface(('mottled', color, other, scale, amount, rough), color, rough, build=build, coat=coat)

    def wood(self, light, dark, along='x', plank=0.0, scale=1.0, rough=0.45, coat=0):
        """Grain along one of the part's own axes. `plank` is the width of boards, laid side by side, in metres."""

        def build(n):
            stretch = {'x': (0.6, 7, 7), 'y': (7, 0.6, 7), 'z': (7, 7, 0.6)}[along]
            place3 = n.where('Object')
            tint = None
            if plank:
                across = {'x': 'Z', 'y': 'X', 'z': 'X'}[along]
                apart = n.add('ShaderNodeSeparateXYZ')
                n.link(place3, apart, 0)
                board = n.math('FLOOR', n.math('DIVIDE', apart.outputs[across], plank))
                shade = n.add('ShaderNodeTexWhiteNoise', noise_dimensions='1D')
                n.link(board, shade, 'W')
                tint = shade.outputs['Value']
                jitter = n.add('ShaderNodeVectorMath', operation='ADD')
                n.link(place3, jitter, 0)
                n.link(shade.outputs['Color'], jitter, 1)
                spread = n.add('ShaderNodeVectorMath', operation='SCALE')
                n.link(jitter.outputs[0], spread, 0)
                spread.inputs['Scale'].default_value = 1
                place3 = spread.outputs[0]
                gap = n.math('PINGPONG', apart.outputs[across], plank / 2)
                seam = n.range(gap, 0, 0.0025)
            grain = n.add('ShaderNodeTexNoise', Scale=2.2 * scale, Detail=6, Roughness=0.65, Distortion=0.6)
            scaled = n.add('ShaderNodeVectorMath', operation='MULTIPLY')
            n.link(place3, scaled, 0)
            scaled.inputs[1].default_value = stretch
            n.link(scaled.outputs[0], grain, 'Vector')
            mixed = n.blend(dark, light, n.range(grain.outputs[0], 0.33, 0.67))
            if tint is not None:
                mixed = n.scale(mixed, n.range(tint, 0, 1, 0.78, 1.1))
                mixed = n.scale(mixed, n.range(seam, 0, 1, 0.45, 1))
            n.color(mixed)

        return self.surface(('wood', light, dark, along, plank, scale, rough), light, rough, build=build, coat=coat)

    def tiles(self, color, grout, w=0.15, h=0.15, gap=0.004, face='xy', shift=0.0, vary=0.08, rough=0.25):
        """Tiles or bricks over the part's own axes. `shift` staggers each row by that share of a tile."""

        def build(n):
            apart = n.add('ShaderNodeSeparateXYZ')
            n.link(n.where('Object'), apart, 0)
            u, v = (apart.outputs[axis.upper()] for axis in face)
            row = n.math('FLOOR', n.math('DIVIDE', v, h))
            u = n.math('ADD', u, n.math('MULTIPLY', n.math('PINGPONG', row, 1), shift * w))
            column = n.math('FLOOR', n.math('DIVIDE', u, w))
            joint = n.math(
                'MINIMUM',
                n.range(n.math('PINGPONG', u, w / 2), gap / 2, gap / 2 + 0.0015),
                n.range(n.math('PINGPONG', v, h / 2), gap / 2, gap / 2 + 0.0015),
            )
            each = n.add('ShaderNodeTexWhiteNoise', noise_dimensions='2D')
            pair = n.add('ShaderNodeCombineXYZ')
            n.link(column, pair, 0)
            n.link(row, pair, 1)
            n.link(pair.outputs[0], each, 'Vector')
            tile = n.scale(n.rgb(color), n.range(each.outputs['Value'], 0, 1, 1 - vary, 1 + vary))
            n.color(n.mix(n.rgb(grout), tile, joint))
            n.link(n.range(joint, 0, 1, 0.9, rough), n.shader, 'Roughness')

        return self.surface(('tiles', color, grout, w, h, gap, face, shift), color, rough, build=build)

    def nodes(self, key, build, color='#808080', rough=0.6):
        """A surface of your own. `build` is given a Nodes helper."""
        return self.surface(('own', key), color, rough, build=build)

    # --- the meshes behind them ------------------------------------------------------------------------------------

    @staticmethod
    def mesh(points, faces):
        mesh = bpy.data.meshes.new('part')
        mesh.from_pydata([tuple(p) for p in points], [], faces)
        mesh.update()
        return mesh

    @staticmethod
    def weld(mesh):
        import bmesh

        b = bmesh.new()
        b.from_mesh(mesh)
        bmesh.ops.remove_doubles(b, verts=b.verts, dist=1e-6)
        b.to_mesh(mesh)
        b.free()

    @staticmethod
    def outward(mesh):
        import bmesh

        b = bmesh.new()
        b.from_mesh(mesh)
        bmesh.ops.recalc_face_normals(b, faces=b.faces)
        # Blender can turn a soft, closed shape such as a pillow inside out, and nobody could see it then.
        if all(len(edge.link_faces) == 2 for edge in b.edges) and b.calc_volume(signed=True) < 0:
            bmesh.ops.reverse_faces(b, faces=b.faces)
        b.to_mesh(mesh)
        b.free()
        return mesh

    @staticmethod
    def rounded(path, bend, closed, steps=5):
        n, out = len(path), []
        for i, here in enumerate(path):
            if not closed and i in (0, n - 1):
                out.append(here)
                continue
            before, after = path[i - 1], path[(i + 1) % n]
            reach = min(bend, (before - here).length / 2.01, (after - here).length / 2.01)
            a = here + (before - here).normalized() * reach
            b = here + (after - here).normalized() * reach
            for k in range(steps + 1):
                t = k / steps
                out.append((1 - t) ** 2 * a + 2 * t * (1 - t) * here + t * t * b)
        return out


class Nodes:
    """Small words for Blender's shader nodes."""

    def __init__(self, tree, shader):
        self.tree, self.shader = tree, shader

    def add(self, kind, **settings):
        node = self.tree.nodes.new(kind)
        for key, value in settings.items():
            if key in node.inputs:
                node.inputs[key].default_value = value
            else:
                setattr(node, key, value)
        return node

    def link(self, source, node, socket):
        source = getattr(source, 'outputs', [source])[0] if not isinstance(source, bpy.types.NodeSocket) else source
        self.tree.links.new(source, node.inputs[socket])

    def where(self, space='Object'):
        """The point being shaded: 'Object' in the part's own metres, 'Generated' from 0 to 1 across it."""
        # Not Blender's own coordinates: the parts are baked as one mesh, where those would be the room's.
        node = self.add('ShaderNodeAttribute', attribute_name={'Object': 'place', 'Generated': 'span'}[space])
        return node.outputs['Vector']

    def math(self, operation, a, b=0):
        node = self.add('ShaderNodeMath', operation=operation)
        for i, value in enumerate((a, b)):
            if isinstance(value, (int, float)):
                node.inputs[i].default_value = value
            else:
                self.link(value, node, i)
        return node.outputs[0]

    def range(self, value, a, b, low=0.0, high=1.0):
        """`value` from a..b to low..high, held at the ends."""
        node = self.add('ShaderNodeMapRange', clamp=True)
        self.link(value, node, 0)
        for i, number in enumerate((a, b, low, high)):
            node.inputs[i + 1].default_value = number
        return node.outputs[0]

    def rgb(self, color):
        node = self.add('ShaderNodeRGB')
        node.outputs[0].default_value = linear(color)
        return node.outputs[0]

    def mix(self, a, b, amount):
        node = self.add('ShaderNodeMix', data_type='RGBA')
        self.link(amount, node, 0)
        self.link(a, node, 6)
        self.link(b, node, 7)
        return node.outputs[2]

    def blend(self, a, b, amount):
        return self.mix(self.rgb(a), self.rgb(b), amount)

    def scale(self, color, amount):
        node = self.add('ShaderNodeVectorMath', operation='SCALE')
        self.link(color, node, 0)
        self.link(amount, node, 'Scale')
        return node.outputs[0]

    def color(self, value):
        self.link(value, self.shader, 'Base Color')
