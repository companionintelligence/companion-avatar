"""Convert local LAM head bundles to .splat and a sparse facial motion track."""
import argparse
import hashlib
import io
import json
import math
import re
import struct
import zipfile
import zlib
from pathlib import Path

MAX_COUNT = 50_000
MAX_FILE = 32 * 1024 * 1024
FIELDS = "x y z nx ny nz f_dc_0 f_dc_1 f_dc_2 opacity scale_0 scale_1 scale_2 rot_0 rot_1 rot_2 rot_3"
CHANNELS = (
    ("jawOpen",),
    ("eyeBlinkLeft", "eyeBlinkRight"),
    ("mouthSmileLeft", "mouthSmileRight"),
)
# The first three channels are the original file contract. A matched gaze
# uses less outward travel because these rigs' outward targets move twice as far.
DETAIL = (
    ("mouthPressLeft", "mouthPressRight"),
    ("mouthFunnel",),
    ("mouthPucker",),
    ("mouthStretchLeft", "mouthStretchRight"),
    ("mouthRollLower",),
    ("eyeLookOutLeft", "eyeLookInRight"),
    ("eyeLookInLeft", "eyeLookOutRight"),
    ("eyeLookUpLeft", "eyeLookUpRight"),
    ("eyeLookDownLeft", "eyeLookDownRight"),
)
SPLAT = struct.Struct("<6f8B")
VECTOR = struct.Struct("<3f")


def check(condition, message):
    if not condition:
        raise ValueError(message)


def entry(values, index):
    check(type(index) is int and 0 <= index < len(values), "Invalid glTF index")
    return values[index]


def glb_vectors(blob, count, legacy):
    """Only the single-mesh, local GLB subset used by the head bundles."""
    magic, version, total, length, kind = struct.unpack_from("<4sIII4s", blob)
    check((magic, version, total, kind) == (b"glTF", 2, len(blob), b"JSON"), "Invalid skin GLB")
    check(0 < length <= min(len(blob) - 28, 2**20), "Invalid JSON chunk")
    model = json.loads(blob[20:20 + length])
    size, kind = struct.unpack_from("<I4s", blob, 20 + length)
    data = memoryview(blob)[28 + length:]
    check(kind == b"BIN\0" and len(data) == size, "Invalid BIN chunk")
    buffer, = model["buffers"]
    check("uri" not in buffer and size - 3 <= buffer["byteLength"] <= size, "Expected embedded buffer")
    mesh, = model["meshes"]
    prim, = mesh["primitives"]
    names = mesh["extras"]["targetNames"]
    check(len(names) == len(prim["targets"]) == len(set(names)), "Invalid morph target names")

    def read(ref, n, fmt):
        view = entry(model["bufferViews"], ref["bufferView"])
        check(view["buffer"] == 0 and "byteStride" not in view, "Expected packed view")
        start, length = view.get("byteOffset", 0), view["byteLength"]
        offset, used = ref.get("byteOffset", 0), n * fmt.size
        check(0 <= start and start + length <= buffer["byteLength"] and
              0 <= offset <= length - used, "Invalid buffer view")
        return fmt.iter_unpack(data[start + offset:start + offset + used])

    def vectors(index):
        accessor = entry(model["accessors"], index)
        check(accessor["type"] == "VEC3" and accessor["componentType"] == 5126 and
              accessor["count"] == count, "Expected one float vector per splat")
        result = (list(read(accessor, count, VECTOR)) if "bufferView" in accessor
                  else [(0., 0., 0.)] * count)
        if "sparse" in accessor:
            sparse = accessor["sparse"]
            indices, n = sparse["indices"], sparse["count"]
            check(0 < n <= count, "Invalid sparse count")
            fmt = struct.Struct({5121: "<B", 5123: "<H", 5125: "<I"}[indices["componentType"]])
            prev = -1
            for (i,), vector in zip(read(indices, n, fmt), read(sparse["values"], n, VECTOR)):
                check(prev < i < count, "Invalid sparse index")
                result[i], prev = vector, i
        check(all(abs(v) < 10 for row in result for v in row), "Invalid head vector")
        return result

    targets = dict(zip(names, prim["targets"]))
    face = bytearray()
    full = not legacy and all(name in targets for pair in DETAIL for name in pair)
    for channel in CHANNELS + (DETAIL if full else ()):
        shapes = []
        for name in channel:
            rows = vectors(targets[name]["POSITION"])
            if name.startswith("eyeLookOut"):
                rows = [tuple(axis * 0.52 for axis in row) for row in rows]
            shapes.append(rows)
        for rows in zip(*shapes):
            face.extend(VECTOR.pack(*map(sum, zip(*rows))))
    return vectors(prim["attributes"]["POSITION"]), bytes(face)


def offsets(ply):
    end = ply.find(b"end_header\n", 0, 4096)
    check(end >= 0, "Invalid PLY header")
    header = ply[:end].decode("ascii").splitlines()
    check(header[:2] == ["ply", "format binary_little_endian 1.0"] and len(header) > 2 and
          re.fullmatch(r"element vertex [0-9]{1,6}", header[2]) and
          header[3:] == ["property float " + field for field in FIELDS.split()],
          "Expected LAM offset.ply")
    count = int(header[2].split()[-1])
    rows = memoryview(ply)[end + len(b"end_header\n"):]
    check(0 < count <= MAX_COUNT and len(rows) == count * 68, "Invalid PLY length")
    return count, struct.iter_unpack("<17f", rows)


def hide_irises(face, ranges, count):
    """Bake iris occlusion into blink XYZ instead of introducing a fourth channel."""
    check(isinstance(ranges, dict), "Expected iris range map")
    covered = bytearray(count)
    # Ranges are inclusive, in original splat order. Overlaps count only once.
    remaining = 4 * count
    for side in ("left", "right"):
        for suffix in ("", "_north", "_south"):
            for first, last in ranges.get(side + "_iris" + suffix, ()):
                check(0 <= first <= last < count and last - first < remaining, "Invalid iris range")
                remaining -= last - first + 1
                covered[first:last + 1] = bytes([1]) * (last - first + 1)
    result = bytearray(face)
    for i, iris in enumerate(covered):
        if iris:
            offset = (count + i) * VECTOR.size
            x, y, z = VECTOR.unpack_from(face, offset)
            VECTOR.pack_into(result, offset, x, y - 0.004, z - 0.016)
    return bytes(result)


def sparse_face(face, count):
    """Keep the original 3-channel payload for older or limited rigs."""
    span = count * VECTOR.size
    if len(face) == 3 * span:
        return face
    output = bytearray(struct.pack("<4sI", b"CF2\xff", count))
    for offset in range(0, len(face), span):
        block = memoryview(face)[offset:offset + span]
        start = len(output)
        output.extend(bytes(4))
        n = 0
        for i, row in enumerate(VECTOR.iter_unpack(block)):
            if any(row):
                output.extend(struct.pack("<H3f", i, *row))
                n += 1
        struct.pack_into("<I", output, start, n)
    return bytes(output)


def convert(bundle, legacy=False):
    """Read the two required members in memory. Never unpack paths or execute bundle code."""
    check(len(bundle) <= MAX_FILE, "Archive too large")
    with zipfile.ZipFile(io.BytesIO(bundle)) as archive:
        names = archive.namelist()
        check(len(names) <= 32 and len(set(names)) == len(names), "Invalid archive entries")
        path, = [n for n in names if re.fullmatch(r"[A-Za-z0-9_-]+/offset\.ply", n)]
        root = path.rsplit("/", 1)[0]

        def read(name):
            info = archive.getinfo(root + "/" + name)
            check(0 < info.file_size <= MAX_FILE and
                  info.compress_type in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED) and
                  not info.flag_bits & 1, "Unsupported or oversized ZIP member")
            return archive.read(info)

        count, rows = offsets(read("offset.ply"))
        positions, face = glb_vectors(read("skin.glb"), count, legacy)
        if root + "/iris_occlusion.json" in names:
            iris = read("iris_occlusion.json")
            check(len(iris) <= 2**20, "Oversized iris metadata")
            face = hide_irises(face, json.loads(iris), count)

    check(all(abs(d) <= 0.25 for (d,) in struct.iter_unpack("<f", face)), "Invalid face movement")
    splat = bytearray()
    for pos, row in zip(positions, rows):
        check(all(math.isfinite(v) for v in row), "Nonfinite Gaussian")
        check(all(abs(v) <= 1 for v in row[:3]) and all(0 <= v <= 1 for v in row[6:9])
              and abs(row[9]) <= 80 and all(-80 <= v <= 0 for v in row[10:13]), "Invalid LAM values")
        # LAM stores RGB directly, not the SH coefficients of a conventional Gaussian scene PLY.
        xyz = [a + b for a, b in zip(pos, row[:3])]
        scale = [math.exp(v) for v in row[10:13]]
        rgba = [round(255 * v) for v in (*row[6:9], 1 / (1 + math.exp(-row[9])))]
        norm = math.hypot(*row[13:])
        check(norm > 1e-8, "Zero quaternion")
        quat = [min(255, round(128 + v / norm * 128)) for v in row[13:]]
        splat.extend(SPLAT.pack(*xyz, *scale, *rgba, *quat))
    return bytes(splat), sparse_face(face, count)


def write_pair(source, out, legacy=False):
    name = source.stem.lower()
    check(re.fullmatch("[a-z0-9_-]{1,64}", name), "Use a simple archive name")
    with source.open("rb") as archive:
        bundle = archive.read(MAX_FILE + 1)
    splat, face = convert(bundle, legacy)
    out.mkdir(parents=True, exist_ok=True)
    written = []
    try:
        for suffix, data in ((".splat", splat), (".face", face)):
            target = out / (name + suffix)
            with target.open("xb") as f:
                written.append(target)
                f.write(data)
    except OSError:
        for target in written:
            target.unlink(missing_ok=True)
        raise
    return dict(name=name, count=len(splat) // SPLAT.size, sha256=hashlib.sha256(bundle).hexdigest())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", required=True, type=Path, help="Local destination for new pairs")
    parser.add_argument("archives", nargs="+", type=Path)
    parser.add_argument("--legacy", action="store_true", help="Export the original three-channel format")
    args = parser.parse_args()
    for archive_path in args.archives:
        try:
            print(json.dumps(write_pair(archive_path, args.out, args.legacy)))
        except (OSError, ValueError, KeyError, IndexError, TypeError, RuntimeError, struct.error,
                zlib.error, zipfile.BadZipFile) as exc:
            parser.error(f"{archive_path.name}: {exc}")
