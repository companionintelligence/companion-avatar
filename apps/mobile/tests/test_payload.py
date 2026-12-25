import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from check_payload import sources, verify


class PayloadTests(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.parent = Path(tmp.name)
        self.dist = self.parent / "dist"
        self.dist.mkdir()
        (self.dist / "index.html").write_bytes(b"index")
        (self.dist / "app.js").write_bytes(b"mobile")
        self.files = sources(self.dist)

    def pack(self, suffix=".apk", *, app=b"mobile", extra=None, notice=b"notice"):
        root = {".ipa": "Payload/App.app/public/", ".apk": "assets/public/",
                ".aab": "base/assets/public/"}[suffix]
        licenses = root if suffix == ".ipa" else root[:-7]
        path = self.parent / ("candidate" + suffix)
        with ZipFile(path, "w") as z:
            z.writestr(root + "index.html", b"index")
            z.writestr(licenses + "licenses/LICENSE.txt", b"license")
            if notice is not None:
                z.writestr(licenses + "licenses/THIRD-PARTY-NOTICES.txt", notice)
            if app is not None:
                z.writestr(root + "app.js", app)
            if extra:
                z.writestr(root + extra, b"unexpected")
            else:
                z.writestr(root + "cordova.js", b"")
        return path

    def test_all_layouts(self):
        for suffix in (".ipa", ".apk", ".aab"):
            self.assertEqual(verify(self.pack(suffix), self.files), 2)

    def test_changed_same_size_or_missing(self):
        for data in (b"staled", b"desktop", None):
            with self.assertRaises(ValueError):
                verify(self.pack(app=data), self.files)

    def test_unexpected_files(self):
        for name in ("config.json", "cordova.js", "old.js", "../other.js"):
            with self.assertRaises(ValueError):
                verify(self.pack(extra=name), self.files)

    def test_missing_or_empty_notices(self):
        for value in (b"", None):
            with self.assertRaises(ValueError):
                verify(self.pack(notice=value), self.files)

    def test_wrong_build_input(self):
        (self.dist / "config.json").write_bytes(b"{}")
        with self.assertRaises(ValueError):
            sources(self.dist)


if __name__ == "__main__":
    unittest.main()
