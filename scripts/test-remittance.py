"""Synthetic CLI tests. No release, secret, service or external tar command needed."""

import gzip
import hashlib
import io
from pathlib import Path
import subprocess
import sys
import tarfile
import tempfile
import unittest

CHECK = Path(__file__).with_name("check-remittance.py")
PACKAGE = "services-local.tar.gz"
INNER = b"synthetic opaque package"
README = b"synthetic readme"


def digest(data):
    return hashlib.sha256(data).hexdigest()


def archive(extra=None, name="PARA-HERMES.md", kind=tarfile.REGTYPE,
            manifest=None, readme=README, document=b"synthetic handoff"):
    if manifest is None:
        manifest = (f"{digest(INNER)}  {PACKAGE}\n"
                    f"{digest(readme)}  LEIA-ME.md\n").encode()
    items = [(name, document, kind), ("LEIA-ME.md", readme, tarfile.REGTYPE),
             ("SHA256SUMS", manifest, tarfile.REGTYPE), (PACKAGE, INNER, tarfile.REGTYPE)]
    if extra:
        items.append((extra, b"extra", tarfile.REGTYPE))
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w", format=tarfile.GNU_FORMAT) as tar:
        for path, data, item_type in items:
            item = tarfile.TarInfo(path)
            item.type = item_type
            item.size = len(data)
            if item_type in (tarfile.SYMTYPE, tarfile.LNKTYPE):
                item.linkname = "LEIA-ME.md"
            tar.addfile(item, io.BytesIO(data))
    return gzip.compress(buf.getvalue())


class Remittance(unittest.TestCase):
    def check(self, data, status=1, index=None, value=None, symlink=False):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "archive"
            path.write_bytes(data)
            if symlink:
                link = path.with_name("link")
                link.symlink_to(path)
                path = link
            args = [str(len(data)), digest(data), str(len(INNER)), digest(INNER)]
            if index is not None:
                args[index] = value
            before = set(Path(folder).iterdir())
            result = subprocess.run([sys.executable, "-I", CHECK, path, *args],
                                    cwd=folder, capture_output=True, timeout=5)
            self.assertEqual(result.returncode, status, result.stderr)
            self.assertEqual(result.stdout, b"OK\n" if not status else b"")
            if status == 1:
                self.assertEqual(result.stderr, "Remessa inválida.\n".encode())
            if not status:
                self.assertEqual(result.stderr, b"")
            self.assertEqual(set(Path(folder).iterdir()), before)

    def test_valid(self):
        self.check(archive(), 0)
        self.check(archive(manifest=(f"{digest(README)}  LEIA-ME.md\n"
                                    f"{digest(INNER)}  {PACKAGE}\n").encode()), 0)

    def test_references(self):
        data = archive()
        for i in range(4):
            with self.subTest(index=i):
                self.check(data, index=i, value="0" * 64 if i % 2 else "1")
                self.check(data, 2, i, "A" * 64 if i % 2 else "8388609")
        self.check(data, symlink=True)

    def test_layout(self):
        for name in ("../PARA-HERMES.md", "/PARA-HERMES.md", "LEIA-ME.md", "./PARA-HERMES.md"):
            with self.subTest(name=name):
                self.check(archive(name=name))
        for kind in (tarfile.SYMTYPE, tarfile.LNKTYPE, tarfile.DIRTYPE, tarfile.FIFOTYPE):
            with self.subTest(kind=kind):
                self.check(archive(kind=kind))
        self.check(archive(extra="extra"))
        self.check(archive(extra=PACKAGE))
        self.check(archive(document=b""))
        self.check(archive(document=b"a" * 65537))

    def test_manifest(self):
        package = f"{digest(INNER)}  {PACKAGE}\n".encode()
        for tail in (b"", package, f"{digest(README)}  ../LEIA-ME.md\n".encode(),
                     f"{digest(b'changed')}  LEIA-ME.md\n".encode()):
            with self.subTest(tail=tail):
                self.check(archive(manifest=package + tail))

    def test_corrupt_or_oversized(self):
        data = archive()
        raw = gzip.decompress(data)
        for malformed in (data[:-1], data + data, data + b"junk", gzip.compress(raw + raw),
                          gzip.compress(raw[:512]), gzip.compress(raw.ljust(10 * 1024 * 1024 + 512, b"\0")),
                          gzip.compress(bytes(10240)), b"bad"):
            with self.subTest(size=len(malformed)):
                self.check(malformed)


if __name__ == "__main__":
    unittest.main()
