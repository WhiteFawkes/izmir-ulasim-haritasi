# Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
"""Build local street tiles from OSM GeoJSON sequences and an İzmir boundary (Shapely 2)."""
import argparse
import json
import math
from collections import Counter, defaultdict
from pathlib import Path

import shapely as geo

OUTPUT = Path(__file__).resolve().parents[1] / 'data' / 'roads'
ZOOM = 12
EXTENT = 32768
CLASSES = [
    'motorway trunk primary secondary',
    'tertiary unclassified road busway bus_guideway',
    'residential living_street pedestrian',
    'service track',
    'footway path steps cycleway bridleway corridor',
]
LEVEL = {key: i for i, group in enumerate(CLASSES) for key in group.split()}


def features(source):
    for line in source:
        f = json.loads(line.lstrip('\x1e'))
        tags = f['properties']
        if tags.get('area') != 'yes' and f['geometry']['type'] == 'LineString':
            yield tags.get('highway', ''), f['geometry']['coordinates']


def project(lon, lat):
    size = EXTENT * 2 ** ZOOM
    return (round((lon + 180) / 360 * size),
            round((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) * size / 2))


def add_line(tiles, level, line):
    projected = geo.LineString([project(*p) for p in line.coords])
    x0, y0, x1, y1 = [int(v) // EXTENT for v in projected.bounds]
    for x in range(x0, x1+1):
        for y in range(y0, y1+1):
            left, top = x*EXTENT, y*EXTENT
            # One unit of overlap keeps lines on tile edges visible.
            piece = projected if x0 == x1 and y0 == y1 else geo.clip_by_rect(
                projected, left-1, top-1, left+EXTENT+1, top+EXTENT+1)
            for part in geo.get_parts(piece):
                if part.is_empty or part.length == 0:
                    continue
                coords = []
                for px, py in part.coords:
                    coords.extend((round(px)-left, round(py)-top))
                tiles[f'{x}-{y}'][level].append(coords)


def build(boundary, roads, output):
    # A small buffer avoids abrupt gaps along roads shared with other provinces.
    area = boundary.buffer(.012)
    geo.prepare(area)
    tiles = defaultdict(lambda: [[] for _ in CLASSES])
    counts = Counter()
    for kind, coords in roads:
        level = LEVEL.get(kind.removesuffix('_link'))
        if level is None or len(coords) < 2:
            continue
        line = geo.LineString(coords)
        if not area.intersects(line):
            continue
        if not area.contains(line):
            line = area.intersection(line)
        for part in geo.get_parts(line):
            if part.geom_type == 'LineString':
                add_line(tiles, level, part)
        counts[kind] += 1
    if not tiles:
        raise ValueError('No roads in boundary')
    output.mkdir(parents=True, exist_ok=True)
    def write(name, data):
        (output / (name+'.json')).write_text(json.dumps(data, separators=(',', ':'))+'\n', encoding='utf8')
    for key, tile in tiles.items():
        write(key, tile)
    write('index', dict(zoom=ZOOM, extent=EXTENT, tiles=sorted(tiles), ways=counts))
    print(len(tiles), 'tiles,', sum(counts.values()), 'OSM ways', counts)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('boundary', type=Path, help='GeoJSON Polygon or MultiPolygon geometry')
    parser.add_argument('roads', type=Path, help='GeoJSON sequence with highway properties')
    args = parser.parse_args()
    with args.roads.open(encoding='utf8') as stream:
        build(geo.from_geojson(args.boundary.read_text(encoding='utf8')), features(stream), OUTPUT)
