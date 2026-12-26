"""Synthetic bundles keep the tests offline and free of portrait data."""
import io
import json
import math
from pathlib import Path
import struct
import tempfile
import unittest
import zipfile

from convert import DETAIL, FIELDS, SPLAT, VECTOR, convert, write_pair


def fixture(*, first_x=0.125, sparse_index=1, count=2, iris=None, root="Example", change=None):
    # Reversed display order tests that the corresponding skin and Gaussian rows stay aligned.
    rows = [[first_x, 0, 0], [0, 0.5, 0]]
    header = "ply\nformat binary_little_endian 1.0\nelement vertex 2\n"
    header += "".join(f"property float {name}\n" for name in FIELDS.split()) + "end_header\n"
    ply = header.encode() + b"".join(
        struct.pack("<17f", *xyz, 0, 0, 0, 0, 0.5, 1, 0, math.log(0.25), -1, -1, 2, 0, 0, 0)
        for xyz in rows
    )
    binary = (VECTOR.pack(1, 2, 3) + VECTOR.pack(4, 5, 6) + struct.pack("<I", sparse_index)
              + VECTOR.pack(0, 0.0625, 0) + VECTOR.pack(0, 0, 0.125) + VECTOR.pack(0, 0, 0))
    names = ["mouthSmileRight", "eyeBlinkLeft", "jawOpen", "mouthSmileLeft", "eyeBlinkRight"]
    vector = dict(componentType=5126, type="VEC3", count=count)
    accessors = [
        dict(vector, bufferView=0),
        dict(vector, sparse=dict(count=1, indices=dict(bufferView=1, componentType=5125),
                                 values=dict(bufferView=2))),
        dict(vector, bufferView=3),
    ]
    primitive = dict(attributes={"POSITION": 0},
                     targets=[{"POSITION": i} for i in (1, 1, 2, 2, 1)])
    model = dict(buffers=[dict(byteLength=len(binary))], accessors=accessors,
                 bufferViews=[dict(buffer=0, byteOffset=i, byteLength=n)
                              for i, n in ((0, 24), (24, 4), (28, 12), (40, 24))],
                 meshes=[dict(extras=dict(targetNames=names), primitives=[primitive])])
    if change:
        change(model)
    metadata = json.dumps(model).encode()
    metadata += b" " * (-len(metadata) % 4)
    glb = (struct.pack("<4sIII4s", b"glTF", 2, len(metadata) + len(binary) + 28, len(metadata), b"JSON")
           + metadata + struct.pack("<I4s", len(binary), b"BIN\0") + binary)
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr(root + "/skin.glb", glb)
        z.writestr(root + "/offset.ply", ply)
        z.writestr(root + "/vertex_order.json", "[1,0]")
        if iris is not None:
            z.writestr(root + "/iris_occlusion.json", json.dumps(iris))
    return out.getvalue()


class ConvertTest(unittest.TestCase):
    def test_skin_and_offset_add_in_place_with_raw_srgb_and_scalar_first_rotation(self):
        cloud, _ = convert(fixture())
        a, b = SPLAT.iter_unpack(cloud)
        self.assertEqual(a[:4], (1.125, 2, 3, 0.25))
        self.assertEqual(a[6:10], (0, 128, 255, 128))
        self.assertEqual(a[10:], (255, 128, 128, 128))
        self.assertEqual(b[:3], (4, 5.5, 6))

    def test_channel_blocks_dense_and_sparse(self):
        _, face = convert(fixture())
        self.assertEqual(list(VECTOR.iter_unpack(face)), [
            (0, 0, 0.125), (0, 0, 0),  # jaw
            (0, 0, 0), (0, 0.125, 0),    # blink
            (0, 0, 0.125), (0, 0.0625, 0),  # smile
        ])

    def test_full_rig_preserves_row_ids_in_sparse_motion_and_supports_legacy(self):
        def extra_shapes(model):
            mesh = model["meshes"][0]
            for channel in DETAIL:
                for name in channel:
                    mesh["extras"]["targetNames"].append(name)
                    mesh["primitives"][0]["targets"].append({"POSITION": 1})

        full = fixture(change=extra_shapes)
        cloud, face = convert(full)
        self.assertEqual(convert(full, legacy=True), convert(fixture()))
        self.assertEqual(convert(full, legacy=True)[0], cloud)
        self.assertEqual(struct.unpack_from("<4sI", face), (b"CF2\xff", 2))
        offset = 8
        for channel in range(12):
            n, = struct.unpack_from("<I", face, offset)
            self.assertEqual(n, 2 if channel == 2 else 1)
            offset += 4
            i, x, y, z = struct.unpack_from("<H3f", face, offset)
            self.assertEqual(i, 0 if channel in (0, 2) else 1)
            if channel in (8, 9):
                self.assertAlmostEqual(y, 0.0625 * 1.52)
            offset += n * 14
        self.assertEqual(offset, len(face))

    def test_iris_ranges_are_inclusive_and_overlap_only_once(self):
        _, face = convert(fixture(iris={"left_iris": [[0, 1]], "left_iris_north": [[1, 1]]}))
        vectors = list(VECTOR.iter_unpack(face))
        self.assertAlmostEqual(vectors[2][2], -0.016)
        self.assertAlmostEqual(vectors[3][2], -0.016)
        self.assertAlmostEqual(vectors[3][1], 0.121)
        self.assertEqual(vectors[5], (0, 0.0625, 0))

    def test_invalid_members_or_misaligned_rows_fail(self):
        for kw in (dict(sparse_index=2), dict(first_x=math.nan), dict(root="../escape"), dict(count=1),
                   dict(iris={"left_iris": [[0, 2]]}),
                   dict(change=lambda m: m["buffers"][0].update(uri="unsafe.bin")),
                   dict(change=lambda m: m["bufferViews"][0].update(byteOffset=-1))):
            with self.subTest(kw=kw), self.assertRaises(ValueError):
                convert(fixture(**kw))

    def test_write_pair_rejects_collisions_without_partial_output(self):
        with tempfile.TemporaryDirectory() as work:
            path = Path(work)
            archive = path / "Tara.zip"
            archive.write_bytes(fixture())
            sidecar = path / "tara.face"
            sidecar.write_bytes(b"existing")
            with self.assertRaises(FileExistsError):
                write_pair(archive, path)
            self.assertEqual(sidecar.read_bytes(), b"existing")
            self.assertFalse((path / "tara.splat").exists())
            sidecar.unlink()
            result = write_pair(archive, path)
            self.assertEqual(result["count"], 2)
            self.assertEqual(result["name"], "tara")
            self.assertEqual((path / "tara.splat").stat().st_size, 64)
            self.assertEqual(sidecar.stat().st_size, 72)


if __name__ == "__main__":
    unittest.main()
