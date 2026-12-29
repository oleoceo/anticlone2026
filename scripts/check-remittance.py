"""Verify the private handoff envelope. Signature and release checks remain separate."""

import hashlib
import os
import re
import stat
import sys
import tarfile
import zlib

MAX_ARCHIVE = 8 * 1024 * 1024
MAX_INFLATED = 10 * 1024 * 1024
PACKAGE = "services-local.tar.gz"
README = "LEIA-ME.md"
MANIFEST = "SHA256SUMS"
FILES = {PACKAGE, README, MANIFEST, "PARA-HERMES.md"}
BLOCK = tarfile.BLOCKSIZE


def digest(data):
    return hashlib.sha256(data).hexdigest()


def require(condition):
    if not condition:
        raise ValueError()


def read_envelope(path, size, expected):
    # Never follow an archive symlink or block opening a pipe.
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, "rb") as source:
        info = os.fstat(fd)
        require(stat.S_ISREG(info.st_mode) and info.st_size == size)
        data = source.read(size + 1)
    require(len(data) == size and digest(data) == expected)
    stream = zlib.decompressobj(wbits=16 + zlib.MAX_WBITS)
    raw = stream.decompress(data, MAX_INFLATED + 1)
    require(len(raw) <= MAX_INFLATED and stream.eof and not stream.unused_data)
    return raw


def members(raw):
    # Read individual headers to exclude hidden GNU/PAX metadata, sparse files
    # and additional archives after the first end marker. Never extract paths.
    require(len(raw) % BLOCK == 0)
    contents = {}
    offset = 0
    for _ in FILES:
        header = raw[offset:offset + BLOCK]
        entry = tarfile.TarInfo.frombuf(header, "ascii", "strict")
        require(entry.type in (tarfile.REGTYPE, tarfile.AREGTYPE))
        require(not entry.linkname and entry.name in FILES and entry.name not in contents)
        require(header[:100] == entry.name.encode().ljust(100, b"\0"))
        require(0 < entry.size <= (MAX_ARCHIVE if entry.name == PACKAGE else 65536))
        start = offset + BLOCK
        end = start + entry.size
        offset = end + (-entry.size % BLOCK)
        require(offset <= len(raw) and not any(raw[end:offset]))
        contents[entry.name] = raw[start:end]
    require(len(raw) >= offset + 2 * BLOCK and not any(raw[offset:]))
    return contents


def verify(path, size, expected, inner_size, inner_digest):
    files = members(read_envelope(path, size, expected))
    require(len(files[PACKAGE]) == inner_size and digest(files[PACKAGE]) == inner_digest)
    # Compare fixed records instead of interpreting paths from the manifest.
    records = [f"{digest(files[name])}  {name}\n".encode() for name in (PACKAGE, README)]
    require(files[MANIFEST] in (b"".join(records), b"".join(reversed(records))))


def main(args):
    if (len(args) != 5
            or not all(re.fullmatch("[1-9][0-9]{0,6}", s) and int(s) <= MAX_ARCHIVE
                       for s in args[1::2])
            or not all(re.fullmatch("[0-9a-f]{64}", s) for s in args[2::2])):
        print("Uso: ARQUIVO TAMANHO_EXTERNO SHA256_EXTERNO TAMANHO_INTERNO SHA256_INTERNO",
              file=sys.stderr)
        return 2
    try:
        verify(args[0], int(args[1]), args[2], int(args[3]), args[4])
    except (OSError, ValueError, tarfile.TarError, zlib.error):
        print("Remessa inválida.", file=sys.stderr)
        return 1
    print("OK")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
