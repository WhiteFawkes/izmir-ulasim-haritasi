# Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
"""Build the local pedestrian network with Python 3.10+, NumPy and Shapely 2."""
import argparse
import gzip
import hashlib
import json
import struct
import subprocess
from collections import defaultdict
from pathlib import Path

import numpy as np
import shapely as geo

from walking_pbf import extract

ROOT = Path(__file__).resolve().parents[1]
# Local plane in centimetres, shared with walking-engine.js.
BASE = [270000000, 385000000]
SCALE = [.8716, 1.11195]
TILE = 500000
PUBLIC = {'yes', 'designated', 'permissive', 'official'}
DENIED = {'no','private','customers','delivery','agricultural','forestry','military','use_sidepath','permit'}
WALK = {'primary','secondary','tertiary','residential','unclassified','road','living_street',
        'service','track','pedestrian','footway','steps','path','corridor'}
FORWARD, BACKWARD, SLOW, STAIRS, CROSSING, GRADE = 1, 2, 4, 8, 16, 32


def restricted(tags):
    return (tags.get('foot', tags.get('access')) in DENIED or 'foot:conditional' in tags or
            ('access:conditional' in tags and tags.get('foot') not in PUBLIC))


def blocked(tags):
    if restricted(tags):
        return True
    if tags.get('foot') in PUBLIC:
        return False
    return tags.get('locked') == 'yes' or tags.get('barrier') in {
        'wall','fence','block','retaining_wall','hedge','city_wall','jersey_barrier'}


def profile(tags):
    kind = tags['highway'].removesuffix('_link')
    if kind in {'construction','proposed','motorway','abandoned','raceway'} or restricted(tags):
        return 0
    if tags.get('area') == 'yes' or tags.get('motorroad') == 'yes':
        return 0
    if tags.get('foot') not in PUBLIC:
        if kind not in WALK or tags.get('sidewalk') == 'separate' or tags.get('sidewalk:both') == 'separate':
            return 0
    # Vehicle oneway tags do not imply pedestrian direction restrictions.
    direction = tags.get('oneway:foot')
    flags = FORWARD | BACKWARD
    if direction in ('yes','1','true') or tags.get('foot:backward') in DENIED:
        flags &= ~BACKWARD
    if direction in ('-1','reverse') or tags.get('foot:forward') in DENIED:
        flags &= ~FORWARD
    if not flags:
        return 0
    if kind == 'steps':
        flags |= STAIRS
    if kind in ('track','path') or tags.get('surface') in ('sand','mud','gravel'):
        flags |= SLOW
    if tags.get('footway') == 'crossing':
        flags |= CROSSING
    if any(tags.get(k,'no') not in ('no','0') for k in ('bridge','tunnel','layer')):
        flags |= GRADE
    return flags


def network(source):
    entrances = []
    nodes, ways, rings, barriers, crossings = extract(source, blocked, entrances)
    area = geo.build_area(geo.MultiLineString(rings)).buffer(120000)
    if not area.is_valid or area.is_empty:
        raise ValueError('Invalid province boundary')
    geo.prepare(area)
    ids, coords, edges = {}, [], []
    for refs, tags in ways:
        flags = profile(tags)
        if not flags or not geo.intersects_xy(area,*nodes[refs[len(refs)//2]]):
            continue
        for a,b in zip(refs,refs[1:]):
            if a == b or a in barriers or b in barriers or a not in nodes or b not in nodes:
                continue
            for key in (a,b):
                if key not in ids:
                    ids[key] = len(coords)
                    coords.append(nodes[key])
            extra = CROSSING if a in crossings or b in crossings else 0
            edges.append((ids[a],ids[b],flags | extra))
    xy = np.rint((np.asarray(coords)-BASE)*SCALE).astype('i4')
    return xy, np.asarray(edges,dtype='i4'), [ids[n] for n in entrances if n in ids]


def attach(xy, edges, stops):
    # Project onto segments, splitting each one in order so that multiple
    # platforms on the same segment can be reached without endpoint detours.
    points = (np.array([[lon,lat] for _,lat,lon in stops])*1e7-BASE)*SCALE
    lines = geo.linestrings(xy[edges[:,:2]])
    tree = geo.STRtree(lines)
    geometries = geo.points(points)
    pairs = tree.query(geometries,predicate='dwithin',distance=4000)
    distances = geo.distance(geometries[pairs[0]],lines[pairs[1]])
    best = {}
    for (i,j), d in zip(pairs.T,distances):
        if edges[j,2] & GRADE and d > 600:
            continue
        if i not in best or (d,j) < best[i]:
            best[i] = (d,j)
    pending, links, extra = defaultdict(list), {}, []
    for i,(d,j) in best.items():
        t = geo.line_locate_point(lines[j],geometries[i],normalized=True)
        if np.isfinite(t):
            pending[j].append((t,stops[i][0],round(float(d))))
    keep = np.ones(len(edges),bool)
    splits = []
    for j, matches in pending.items():
        a,b,flags = map(int,edges[j])
        keep[j] = False
        prev = a
        pos = xy[a]
        for t,code,gap in sorted(matches):
            point = np.rint(xy[a]+(xy[b]-xy[a])*t).astype('i4')
            if not np.array_equal(pos,point):
                if np.array_equal(point,xy[b]):
                    node = b
                else:
                    node = len(xy)+len(extra)
                    extra.append(point)
                splits.append((prev,node,flags))
                prev,pos = node,point
            links[code] = [prev,gap]
        if prev != b:
            splits.append((prev,b,flags))
    return (np.vstack((xy,extra)) if extra else xy,
            np.vstack((edges[keep],splits)) if splits else edges, links)


def station_access(xy, edges, entrances):
    points = json.loads(subprocess.check_output(['node',str(ROOT/'tools/station_points.mjs')]))
    rail = {key: (np.array([p['lon'],p['lat']])*1e7-BASE)*SCALE
            for key,p in points.items() if key.startswith(('metro/','izban/'))}
    gates = defaultdict(list)
    for node in entrances:
        # Only use original walkable entrance nodes near an unambiguous station.
        nearest, second = sorted((np.linalg.norm(xy[node]-pos),key) for key,pos in rail.items())[:2]
        if nearest[0] <= 15000 and second[0]-nearest[0] >= 2500:
            gates[nearest[1]].append([node,0])
    fallback = [(key,p['lat'],p['lon']) for key,p in points.items() if key not in gates]
    xy, edges, links = attach(xy,edges,fallback)
    access = {key:dict(entrance=True,links=nodes) for key,nodes in gates.items()}
    access.update({key:dict(entrance=False,links=[link]) for key,link in links.items()})
    print(len(gates),'stations with entrances. Unmatched:',sorted(points.keys()-access.keys()))
    return xy,edges,access


def save(out, xy, edges, links, access):
    # Each record is seven little-endian int32 values. Repeat seam segments
    # in each touched tile, keeping the same node IDs across tiles.
    tiles = defaultdict(bytearray)
    data = struct.Struct('<7i')
    coords = xy.tolist()
    for a,b,flags in edges.tolist():
        x,y = coords[a]
        u,v = coords[b]
        record = data.pack(a,x,y,b,u,v,flags)
        for col in range(min(x,u)//TILE,max(x,u)//TILE+1):
            for row in range(min(y,v)//TILE,max(y,v)//TILE+1):
                tiles[f'{col}_{row}'].extend(record)
    out.mkdir(parents=True,exist_ok=True)
    files = {}
    for key, raw in sorted(tiles.items()):
        blob = gzip.compress(raw,compresslevel=6,mtime=0)
        suffix = hashlib.sha256(blob).hexdigest()[:12]
        files[key] = f'{key}.{suffix}.bin'
        (out/files[key]).write_bytes(blob)
    manifest = dict(version=1,size=TILE,tiles=files,stops=links,access=access)
    (out/'index.json').write_text(json.dumps(manifest,separators=(',',':'),sort_keys=True)+'\n',encoding='utf8')
    print(len(xy),'nodes,',len(edges),'segments,',len(tiles),'tiles,',len(links),'matched stops')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source',type=Path,help='OSM France aegean.osm.pbf')
    parser.add_argument('--output',type=Path,default=ROOT/'data/walking')
    args = parser.parse_args()
    records = json.loads((ROOT/'data/eshot/locations.json').read_text(encoding='utf8'))
    xy, edges, entrances = network(args.source)
    xy, edges, links = attach(xy,edges,records)
    xy, edges, access = station_access(xy,edges,entrances)
    save(args.output,xy,edges,links,access)
