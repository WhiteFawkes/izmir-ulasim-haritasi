# Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
"""Compile ESHOT GTFS into a search index and one timetable per public line."""
import argparse
import csv
import io
import json
from collections import defaultdict
from itertools import groupby
from pathlib import Path
from urllib.request import Request, urlopen
from zipfile import ZipFile

URL = 'https://www.eshot.gov.tr/gtfs/bus-eshot-gtfs.zip'
OUT = Path(__file__).resolve().parents[1] / 'data' / 'eshot'


def seconds(value):
    h, m, s = map(int, value.split(':'))
    if not (0 <= h < 32 and 0 <= m < 60 and 0 <= s < 60):
        raise ValueError(value)
    return h*3600 + m*60 + s


def locate(points, stops):
    """Project stops onto ordered segments, including routes visiting a street twice."""
    segments = []
    for (y, x), (v, u) in zip(points, points[1:]):
        dx, dy = (u-x)*87000, (v-y)*111000
        segments.append((x, y, dx, dy, dx*dx+dy*dy))
    # Keep the lowest cumulative error for each possible stop projection.
    paths = [(-1, 0, [])]
    for lat, lon in stops:
        choices = []
        best, j = None, 0
        for i, (x, y, dx, dy, size) in enumerate(segments):
            ax, ay = (lon-x)*87000, (lat-y)*111000
            t = max(0, min(1, (ax*dx+ay*dy)/size))
            at = round(i+t, 6)
            while j < len(paths) and paths[j][0] < at:
                if best is None or paths[j][1] < best[1]:
                    best = paths[j]
                j += 1
            if best is None:
                continue
            error = (ax-t*dx)**2 + (ay-t*dy)**2
            if error <= 300**2 and (not choices or choices[-1][0] != at):
                choices.append((at, best[1]+error, best[2]+[at]))
        if not choices:
            raise ValueError(f'No ordered path through {lat}, {lon}')
        paths = choices
    return min(paths, key=lambda item: item[1])[2]


def build(archive):
    def table(name):
        file, = [n for n in archive.namelist() if Path(n).name == name+'.txt']
        return csv.DictReader(io.TextIOWrapper(archive.open(file), encoding='utf-8-sig'))

    calendar = list(table('calendar'))
    exceptions = list(table('calendar_dates')) if any(n.endswith('calendar_dates.txt') for n in archive.namelist()) else []
    stops = {int(r['stop_id']): [r['stop_name'].strip(), float(r['stop_lat']), float(r['stop_lon'])]
             for r in table('stops')}
    routes = {r['route_id']: (r['route_short_name'], r['route_long_name'].strip()) for r in table('routes')}
    shapes = defaultdict(list)
    for r in table('shapes'):
        shapes[r['shape_id']].append((int(r['shape_pt_sequence']), float(r['shape_pt_lat']), float(r['shape_pt_lon'])))
    trips = {r['trip_id']: r for r in table('trips')}
    patterns = {}
    # Stream the large stop_times table. Validate each trip before sharing offsets.
    for trip_id, group in groupby(table('stop_times'), lambda r: r['trip_id']):
        trip = trips.pop(trip_id)
        rows = sorted(group, key=lambda r: int(r['stop_sequence']))
        codes = [int(r['stop_id']) for r in rows]
        times = [seconds(r['arrival_time']) for r in rows]
        if len(codes) < 2 or len(set(codes)) != len(codes) or any(a+10 >= b for a, b in zip(times, times[1:])):
            raise ValueError(trip_id)
        if any(seconds(r['departure_time']) != a+10 for r, a in zip(rows, times)):
            raise ValueError(f'Review changed dwell times for {trip_id}')
        offsets = [a-times[0] for a in times]
        key = (trip['route_id'], int(trip['direction_id']), trip['shape_id'])
        pattern = patterns.setdefault(key, dict(codes=codes, offsets=offsets, starts=defaultdict(list)))
        if codes != pattern['codes'] or offsets != pattern['offsets']:
            raise ValueError(f'Review changed trip pattern {key}')
        pattern['starts'][trip['service_id']].append(times[0])
    if trips:
        raise ValueError('Missing stop times')
    lines = {}
    search = []
    for (route, direction, shape), pattern in sorted(patterns.items()):
        number, title = routes[route]
        if not number.isdecimal():
            raise ValueError(number)
        line = lines.setdefault(number, dict(number=number, title=title, stops={}, patterns=[]))
        points = []
        for _, lat, lon in sorted(shapes[shape]):
            point = [round(lat, 6), round(lon, 6)]
            if not points or points[-1] != point:
                points.append(point)
        codes = pattern['codes']
        line['stops'].update({c: stops[c] for c in codes})
        for starts in pattern['starts'].values():
            starts.sort()
        try:
            cuts = locate(points, [stops[c][1:] for c in codes])
        except ValueError as error:
            if number != '768':
                raise ValueError((number, direction, shape)) from error
            # The published 768 stop order doubles back outside the route.
            # Keep the full geometry but never interpolate through those stops.
            print(number, direction, error)
            cuts = None
        line['patterns'].append(dict(**pattern, direction=direction, points=points, cuts=cuts))
    if len(lines) != len(routes) or not lines:
        raise ValueError('Review missing or duplicate line numbers')
    for number in sorted(lines, key=int):
        line = lines[number]
        search.append([number, line['title'], list(line['stops'])])
    names = {c: stops[c][0] for line in lines.values() for c in line['stops']}
    lines['locations'] = [[c, round(stops[c][1], 6), round(stops[c][2], 6)] for c in sorted(names)]
    lines['index'] = dict(calendar=calendar, exceptions=exceptions, lines=search, names=names)
    return lines


def write_journeys(lines):
    # The planner fetches detailed geometry only for the chosen itinerary.
    patterns = [dict(number=number, index=i, codes=p['codes'], offsets=p['offsets'], starts=p['starts'])
                for number, _, _ in lines['index']['lines']
                for i, p in enumerate(lines[number]['patterns'])]
    (OUT.parent / 'journeys.json').write_text(json.dumps(patterns, separators=(',', ':'))+'\n',
                                               encoding='utf8', newline='\n')


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--archive', type=Path)
    args = parser.parse_args()
    source = args.archive
    if not source:
        with urlopen(Request(URL, headers={'User-Agent': 'IzmirUlasimHaritasi/1.0'}), timeout=90) as response:
            source = io.BytesIO(response.read())
    with ZipFile(source) as archive:
        lines = build(archive)
    OUT.mkdir(exist_ok=True)
    write_journeys(lines)
    for name, data in lines.items():
        (OUT / (name+'.json')).write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':'))+'\n',
                                         encoding='utf8', newline='\n')
    print(f"Built {len(lines)-2} lines with {len(lines['index']['names'])} stops")


if __name__ == '__main__':
    main()
