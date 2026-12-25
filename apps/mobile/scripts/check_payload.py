"""Compare a Capacitor package with the exact mobile web artifact without extracting it."""
import argparse
import hashlib
from pathlib import Path
from zipfile import ZipFile

ROOTS = {".ipa": "Payload/App.app/public/", ".apk": "assets/public/", ".aab": "base/assets/public/"}
STUBS = {"cordova.js", "cordova_plugins.js"}
NOTICES = ("LICENSE.txt", "THIRD-PARTY-NOTICES.txt")


def digest(stream):
    result = hashlib.sha256()
    for chunk in iter(lambda: stream.read(1024 * 1024), b""):
        result.update(chunk)
    return result.digest()


def sources(dist):
    files = {}
    for path in dist.rglob("*"):
        if path.is_symlink():
            raise ValueError("Refusing a link in the build output")
        if path.is_file():
            with path.open("rb") as stream:
                files[path.relative_to(dist).as_posix()] = (path.stat().st_size, digest(stream))
    if not files.get("index.html", (0,))[0] or "config.json" in files or STUBS.intersection(files):
        raise ValueError("Expected an unpaired mobile web build")
    return files


def verify(package, files):
    root = ROOTS[package.suffix]
    legal_root = root if package.suffix == ".ipa" else root.removesuffix("public/")
    legal = {legal_root + "licenses/" + name for name in NOTICES}
    seen = set()
    matched = set()
    with ZipFile(package) as archive:
        for item in archive.infolist():
            name = item.filename
            if item.is_dir():
                continue
            if name in seen or "\\" in name or any(x in {"", "..", "."} for x in name.split("/")):
                raise ValueError("Ambiguous archive entry")
            seen.add(name)
            if name in legal:
                if not item.file_size:
                    raise ValueError("Empty license or third-party notice")
                continue
            if not name.startswith(root):
                continue
            rel = name[len(root):]
            if rel in STUBS and item.file_size == 0:
                continue
            if rel not in files:
                raise ValueError("Unexpected file in packaged web content")
            size, expected = files[rel]
            if item.file_size != size:
                raise ValueError("Web file size differs from build")
            with archive.open(item) as stream:
                if digest(stream) != expected:
                    raise ValueError("Web content differs from build")
            matched.add(rel)
    if not legal.issubset(seen):
        raise ValueError("Missing license or third-party notice")
    if matched != files.keys():
        raise ValueError("Missing packaged web content")
    return len(matched)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("dist", type=Path)
    parser.add_argument("packages", type=Path, nargs="+")
    args = parser.parse_args()
    manifest = sources(args.dist)
    for package in args.packages:
        count = verify(package, manifest)
        print(f"PASS {package.name}, {count} web files match, license and third-party notice present")
