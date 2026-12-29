# Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
"""Validate the municipal ESHOT bulletin before publishing a small, data-only snapshot."""
import csv
import io
import json
import re
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path
from urllib.request import urlopen

SOURCE = 'https://openfiles.izmir.bel.tr/211488/docs/eshot-otobus-hat-duyurulari.csv'
IZMIR = timezone(timedelta(hours=3))
FIELDS = ['HAT_NO', 'BASLIK', 'BASLAMA_TARIHI', 'BITIS_TARIHI']


def timestamp(value):
    return int(datetime.strptime(value, '%Y-%m-%d %H:%M:%S').replace(tzinfo=IZMIR).timestamp() * 1000)


def snapshot(raw, modified):
    rows = csv.DictReader(io.StringIO(raw.decode('utf-8-sig')), delimiter=';', strict=True)
    if rows.fieldnames != FIELDS:
        raise ValueError('Unexpected bulletin columns')
    unique = set()
    for row in rows:
        if None in row or not all(row.values()):
            raise ValueError(f'Incomplete row {rows.line_num}')
        line, title, begin, end = (row[field].strip() for field in FIELDS)
        title = ' '.join(title.split())
        start, finish = timestamp(begin), timestamp(end)
        if not re.fullmatch('[0-9]{1,4}', line) or not 0 < len(title) <= 1000 or finish <= start:
            raise ValueError(f'Invalid bulletin row {rows.line_num}')
        unique.add((line, title, start, finish))
    if not unique:
        raise ValueError('Empty bulletin, retaining previous snapshot')
    return {'source': SOURCE, 'updated': int(modified.timestamp() * 1000), 'items': sorted(unique)}


if __name__ == '__main__':
    with urlopen(SOURCE, timeout=30) as response:
        modified = parsedate_to_datetime(response.headers['Last-Modified'])
        if modified > datetime.now(timezone.utc) + timedelta(minutes=5):
            raise ValueError('Source timestamp is in the future')
        raw = response.read(2_000_001)
    if len(raw) > 2_000_000:
        raise ValueError('Bulletin exceeds size limit')
    data = snapshot(raw, modified)
    Path('notices.json').write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf8')
    print(f"{len(data['items'])} unique notices, source modified {modified.isoformat()}")
