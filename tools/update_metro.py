# Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
"""Build the local M1 timetable from the official GTFS feed."""
import csv
import io
import json
import urllib.request
import zipfile
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
URL = 'https://www.izmirmetro.com.tr/gtfs/rail-metro-gtfs.zip'


def fetch(url):
    request = urllib.request.Request(url, headers={'User-Agent': 'IzmirUlasimHaritasi/1.0'})
    with urllib.request.urlopen(request, timeout=30) as response:
        return response.read()


def seconds(value):
    hours, minutes, secs = map(int, value.split(':'))
    return hours * 3600 + minutes * 60 + secs


def build(archive):

    def read(name):
        return list(csv.DictReader(io.TextIOWrapper(archive.open(name + '.txt'), encoding='utf-8-sig')))

    times = defaultdict(list)
    for row in read('stop_times'):
        times[row['trip_id']].append(row)
    patterns = []
    trips = []
    for trip in read('trips'):
        rows = sorted(times[trip['trip_id']], key=lambda r: int(r['stop_sequence']))
        start = seconds(rows[0]['departure_time'])
        pattern = [[int(r['stop_id']), seconds(r['arrival_time']) - start,
                    seconds(r['departure_time']) - start] for r in rows]
        if any(a[2] >= b[1] for a, b in zip(pattern, pattern[1:])):
            raise ValueError(trip['trip_id'])
        if pattern not in patterns:
            patterns.append(pattern)
        trips.append([trip['service_id'], patterns.index(pattern), start])
    names = {r['stop_id']: r['stop_name'] for r in read('stops')}
    if len(names) != 24 or not trips:
        raise ValueError('Review station changes before updating the M1 track.')
    frequency = json.loads(fetch('https://openapi.izmir.bel.tr/api/metro/sefersaatleri'))
    if not frequency:
        raise ValueError('No frequency data')
    return dict(source=URL, names=names, patterns=patterns, trips=trips,
                calendar=read('calendar'), exceptions=read('calendar_dates') if 'calendar_dates.txt' in archive.namelist() else [],
                frequency=frequency)


if __name__ == '__main__':
    with zipfile.ZipFile(io.BytesIO(fetch(URL))) as archive:
        data = build(archive)
    print(len(data['trips']), 'trips,', len(data['patterns']), 'patterns')
    (ROOT / 'data' / 'metro-schedule.json').write_text(
        json.dumps(data, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
