# Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
"""Pack large static layers. Keep JSON as a fallback for older browsers."""
import gzip
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / 'data'


def road_bytes(groups):
    """Store five road classes as lossless delta pairs in the original tile grid."""
    output = bytearray(b'RD1')

    def unsigned(n):
        while n >= 128:
            output.append((n & 127) | 128)
            n >>= 7
        output.append(n)

    for lines in groups:
        unsigned(len(lines))
        for line in lines:
            unsigned(len(line) // 2)
            for i, coord in enumerate(line):
                delta = coord - (line[i-2] if i >= 2 else 0)
                unsigned(2 * delta if delta >= 0 else -2 * delta - 1)
    return output


def pack():
    output = ROOT / 'packed'
    output.mkdir(exist_ok=True)
    files = [ROOT / 'izmir-map.geojson', ROOT / 'eshot/index.json',
             ROOT / 'eshot/locations.json', ROOT / 'walking/index.json', *sorted((ROOT / 'roads').glob('*.json'))]
    names = []
    for source in files:
        raw = source.read_bytes().replace(b'\r\n', b'\n')
        if len(raw) < 100_000:
            continue
        names.append(source.relative_to(ROOT).as_posix())
        name = source.stem
        if source.parent.name == 'roads':
            raw = road_bytes(json.loads(raw))
        elif source.parent != ROOT:
            name = source.parent.name + '-' + name
        target = output / (name + '.bin')
        # Different zlib versions should not rewrite unrelated map tiles.
        if not target.exists() or gzip.decompress(target.read_bytes()) != raw:
            target.write_bytes(gzip.compress(raw, compresslevel=6, mtime=0))
    (output / 'index.json').write_text(json.dumps(names, separators=(',', ':')) + '\n', encoding='utf8')


if __name__ == '__main__':
    pack()

