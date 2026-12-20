# Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
"""Pack large static layers. Keep JSON as a fallback for older browsers."""
import gzip
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / 'data'


def pack():
    output = ROOT / 'packed'
    output.mkdir(exist_ok=True)
    files = [ROOT / 'izmir-map.geojson', *sorted((ROOT / 'roads').glob('*.json'))]
    names = []
    for source in files:
        raw = source.read_bytes().replace(b'\r\n', b'\n')
        if len(raw) < 100_000:
            continue
        names.append(source.relative_to(ROOT).as_posix())
        (output / (source.stem + '.bin')).write_bytes(gzip.compress(raw, compresslevel=6, mtime=0))
    (output / 'index.json').write_text(json.dumps(names, separators=(',', ':')) + '\n', encoding='utf8')


if __name__ == '__main__':
    pack()

