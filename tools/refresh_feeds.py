# Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
"""Inspect a GTFS feed and rebuild a disposable candidate outside the checkout."""
import argparse
import csv
import hashlib
import io
import json
import os
import shutil
import subprocess
import sys
from datetime import datetime
from pathlib import Path
from urllib.request import Request, urlopen
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from tools import update_eshot, update_metro, update_tramvay

SOURCES = {'eshot': update_eshot.URL, 'metro': update_metro.URL, 'tramvay': update_tramvay.GTFS}
LOCK = ROOT / 'tools/gtfs-sources.json'
MAX_ARCHIVE = 64 << 20


def read(path):
    return json.loads(path.read_text(encoding='utf8'))


def download(url, target, limit=MAX_ARCHIVE):
    request = Request(url, headers={'User-Agent': 'IzmirUlasimHaritasi/1.0'})
    with urlopen(request, timeout=90) as response, target.open('xb') as out:
        expected = response.headers.get('Content-Length')
        while chunk := response.read(1 << 20):
            if out.tell() + len(chunk) > limit:
                raise ValueError('Download exceeds size limit')
            out.write(chunk)
        if expected and out.tell() != int(expected):
            raise ValueError('Incomplete download')


def validate(archive):
    files = {}
    if len(archive.infolist()) > 100 or sum(f.file_size for f in archive.infolist()) > 512 << 20:
        raise ValueError('Unexpected archive size')
    for f in archive.infolist():
        if f.is_dir():
            continue
        name = Path(f.filename).name
        if name in files or '..' in f.filename or '\\' in f.filename or f.filename.startswith('/'):
            raise ValueError('Unsafe or duplicate GTFS file')
        files[name] = f
    if archive.testzip():
        raise ValueError('GTFS checksum mismatch')

    def rows(name):
        with archive.open(files[name+'.txt']) as raw:
            yield from csv.DictReader(io.TextIOWrapper(raw, encoding='utf-8-sig'))

    def date(value):
        if len(value) != 8:
            raise ValueError('Invalid GTFS date')
        return datetime.strptime(value, '%Y%m%d')

    calendar = list(rows('calendar'))
    exceptions = list(rows('calendar_dates')) if 'calendar_dates.txt' in files else []
    services, changes = set(), set()
    for r in calendar:
        key = r['service_id']
        if not key or key in services or date(r['start_date']) > date(r['end_date']):
            raise ValueError('Invalid service calendar')
        for day in 'monday tuesday wednesday thursday friday saturday sunday'.split():
            if r[day] not in ('0', '1'):
                raise ValueError('Invalid weekday')
        services.add(key)
    for r in exceptions:
        key = (r['service_id'], date(r['date']))
        if key in changes or not key[0] or r['exception_type'] not in ('1', '2'):
            raise ValueError('Invalid service exception')
        changes.add(key)
        if r['exception_type'] == '1':
            services.add(key[0])

    stops, routes, trips = {}, {}, set()
    for r in rows('stops'):
        code = r['stop_id']
        lat, lon = float(r['stop_lat']), float(r['stop_lon'])
        if not code or code in stops or not r['stop_name'].strip() or not (37 < lat < 40 and 25 < lon < 30):
            raise ValueError('Invalid or duplicate stop: '+code)
        stops[code] = [round(lat, 6), round(lon, 6)]
    for r in rows('routes'):
        code = r['route_id']
        if not code or code in routes:
            raise ValueError('Invalid or duplicate route')
        routes[code] = (r['route_short_name'] or code, r['route_long_name'].strip())
    for r in rows('trips'):
        key = r['trip_id']
        if not key or key in trips or r['service_id'] not in services or r['route_id'] not in routes:
            raise ValueError('Unlinked or duplicate trip: '+key)
        trips.add(key)
    if not calendar or not trips or not stops:
        raise ValueError('Empty feed')
    timed = set()
    for r in rows('stop_times'):
        if r['stop_id'] not in stops or r['trip_id'] not in trips:
            raise ValueError('Unknown stop or trip in stop_times')
        timed.add(r['trip_id'])
    if timed != trips:
        raise ValueError('Missing stop times')
    return calendar, exceptions, stops, routes, len(trips)


def changes(before, after):
    return {'added': sorted(after.keys()-before.keys()), 'removed': sorted(before.keys()-after.keys()),
            'changed': sorted(k for k in before.keys() & after.keys() if before[k] != after[k])}


def inspect(provider, archive):
    with ZipFile(archive) as source:
        calendar, exceptions, stops, routes, trips = validate(source)
    data = ROOT / 'data'
    old = read(data / ('eshot/index.json' if provider == 'eshot' else provider+'-schedule.json'))
    old_stops = {key: None for key in old['names']}
    new_stops = dict.fromkeys(stops)
    if provider == 'eshot':
        old_stops = {str(k): [lat, lon] for k, lat, lon in read(data/'eshot/locations.json')}
        new_stops = stops
        before = {n: title for n, title, _ in old['lines']}
        after = dict(routes.values())
    else:
        before = dict.fromkeys(['M1'] if provider == 'metro' else [d['line'] for d in old['directions']])
        after = dict.fromkeys(name for name, title in routes.values())
    return dict(provider=provider, sha256=hashlib.sha256(archive.read_bytes()).hexdigest(),
                trips=trips, stops=len(stops), routes=len(routes),
                lines=changes(before, after), platforms=changes(old_stops, new_stops),
                calendar={'before': old['calendar'], 'after': calendar},
                exceptions={'before': old.get('exceptions', []), 'after': exceptions})


def check(provider, output, local):
    output.mkdir(parents=True, exist_ok=False)
    target = output/'feed.zip'
    if local:
        if local.stat().st_size > MAX_ARCHIVE:
            raise ValueError('Oversized archive')
        shutil.copyfile(local, target)
    else:
        download(SOURCES[provider], target)
    try:
        report = inspect(provider, target)
    except Exception as error:
        (output/'invalid.json').write_text(json.dumps({'provider': provider, 'error': str(error)}), encoding='utf8')
        raise
    report['previous'] = read(LOCK)[provider]
    report['changed'] = report['previous']['sha256'] != report['sha256']
    (output/'changes.json').write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding='utf8')
    print(provider, report['sha256'], 'changed' if report['changed'] else 'unchanged')
    if os.getenv('GITHUB_OUTPUT'):
        with open(os.environ['GITHUB_OUTPUT'], 'a', encoding='utf8') as stream:
            print('changed='+str(report['changed']).lower(), file=stream)
            print('digest='+report['sha256'], file=stream)
    if os.getenv('GITHUB_STEP_SUMMARY'):
        with open(os.environ['GITHUB_STEP_SUMMARY'], 'a', encoding='utf8') as stream:
            print(f"### {provider} · {'changed' if report['changed'] else 'unchanged'}", file=stream)
            print(f"{report['routes']} routes, {report['stops']} stops, {report['trips']} trips", file=stream)
            for key in ['lines', 'platforms']:
                print('- '+key+' · '+', '.join(f'{len(v)} {k}' for k, v in report[key].items()), file=stream)
            for key in ['calendar', 'exceptions']:
                diff = report[key]
                print(f"- {key} · {len(diff['before'])} → {len(diff['after'])} rows, "
                      f"changed = {diff['before'] != diff['after']}", file=stream)


def compile_feed(provider, archive):
    """Only run in the disposable copy made by stage()."""
    data = ROOT/'data'
    with ZipFile(archive) as source:
        if provider == 'eshot':
            lines = update_eshot.build(source)
            update_eshot.save(lines)
            for old in (data/'eshot').glob('*.json'):
                if old.stem.isdecimal() and old.stem not in lines:
                    old.unlink()
        elif provider == 'metro':
            feed = update_metro.build(source)
            (data/'metro-schedule.json').write_text(
                json.dumps(feed, ensure_ascii=False, separators=(',', ':')), encoding='utf8')
        else:
            update_tramvay.save(update_tramvay.updated(source))


def stage(output, pbf=None):
    report = read(output/'changes.json')
    provider = report['provider']
    archive = output/'feed.zip'
    if provider not in SOURCES or hashlib.sha256(archive.read_bytes()).hexdigest() != report['sha256']:
        raise ValueError('Candidate archive changed after inspection')
    candidate = output/'candidate'
    shutil.copytree(ROOT, candidate, ignore=shutil.ignore_patterns('.git', '__pycache__', 'node_modules'))

    def run(*command):
        subprocess.run(command, cwd=candidate, check=True)

    python = sys.executable
    run(python, '-B', '-c', 'from pathlib import Path; from tools.refresh_feeds import compile_feed; '
        'import sys; compile_feed(sys.argv[1], Path(sys.argv[2]))', provider, str(archive))
    if provider == 'eshot':
        locations = 'data/eshot/locations.json'
        if read(candidate/locations) != read(ROOT/locations):
            if not pbf:
                pbf = output/'aegean.osm.pbf'
                download('https://download.openstreetmap.fr/extracts/europe/turkey/aegean.osm.pbf', pbf, 2 << 30)
            # Only replace generated tiles inside the disposable candidate.
            (candidate/'data/walking').rename(output/'previous-walking')
            run(python, '-B', 'tools/update_walking.py', str(pbf.resolve()))
        run(python, '-B', 'tools/pack_map.py')
    run('node', 'tools/raptor/footpaths.mjs')
    run('node', 'tools/check_candidate.mjs', provider, str(ROOT))
    lock = read(LOCK)
    lock[provider] = {key: report[key] for key in ('sha256', 'routes', 'stops', 'trips')}
    (candidate/'tools/gtfs-sources.json').write_text(json.dumps(lock, indent=2)+'\n', encoding='utf8', newline='\n')
    run('node', 'tools/build_pwa.mjs')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('provider', choices=SOURCES)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--archive', type=Path)
    parser.add_argument('--pbf', type=Path)
    parser.add_argument('--stage', action='store_true')
    args = parser.parse_args()
    folder = args.output.resolve()
    if folder.is_relative_to(ROOT):
        parser.error('Choose a new directory outside the repository')
    if args.stage:
        if read(folder/'changes.json')['provider'] != args.provider:
            parser.error('Run inspection for the same provider first')
        stage(folder, args.pbf)
    else:
        check(args.provider, folder, args.archive)
