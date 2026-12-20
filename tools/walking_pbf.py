# Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
"""Stream the regional OSM France PBF (dense nodes, zlib, 100 nanodegrees)."""
import struct
import zlib
from itertools import accumulate


def numbers(data):
    value = shift = 0
    for byte in data:
        value |= (byte & 127) << shift
        if byte < 128:
            yield value
            value = shift = 0
        else:
            shift += 7


def fields(data):
    """Decode the two protobuf wire types used by the selected OSM messages."""
    pos = 0
    while pos < len(data):
        pair = []
        for _ in range(2):
            number = shift = 0
            while True:
                byte = data[pos]
                pos += 1
                number |= (byte & 127) << shift
                if byte < 128:
                    break
                shift += 7
            pair.append(number)
        key, value = pair
        if key & 7 == 2:
            end = pos + value
            value = data[pos:end]
            pos = end
        elif key & 7:
            raise ValueError('Unsupported protobuf field')
        yield key >> 3, value


def deltas(data):
    return accumulate((n >> 1) ^ -(n & 1) for n in numbers(data))


def groups(path):
    with path.open('rb') as source:
        while length := source.read(4):
            header = dict(fields(source.read(struct.unpack('>I', length)[0])))
            blob = source.read(header[3])
            if header[1] != b'OSMData':
                continue
            block = list(fields(zlib.decompress(dict(fields(blob))[3])))
            meta = dict(block)
            if meta.get(17, 100) != 100 or meta.get(19) or meta.get(20):
                raise ValueError('Unexpected OSM coordinate encoding')
            strings = [s.decode() for _, s in fields(meta[1])]
            for tag, group in block:
                if tag == 2:
                    yield strings, group


def extract(path, node_filter, entrances):
    # Keep original node identities. Equal coordinates on different levels
    # (e.g. a bridge over a street) must never create an intersection.
    nodes, boundaries, ways, blocked, crossings = {}, {}, [], set(), set()
    for strings, group in groups(path):
        for kind, raw in fields(group):
            row = dict(fields(raw))
            if kind == 2:
                ids = list(deltas(row[1]))
                for node, y, x in zip(ids, deltas(row[8]), deltas(row[9])):
                    if 259000000 < x < 287000000 and 376000000 < y < 396000000:
                        nodes[node] = (x, y)
                if not {'barrier','foot','access','crossing','railway'}.isdisjoint(strings):
                    items = iter(numbers(row.get(10, b'')))
                    for node in ids:
                        tags = {}
                        for key in items:
                            if not key:
                                break
                            tags[strings[key]] = strings[next(items)]
                        if node_filter(tags):
                            blocked.add(node)
                        elif tags.get('railway') in ('subway_entrance','train_station_entrance') and tags.get('entrance') != 'exit':
                            entrances.append(node)
                        if tags.get('highway') == 'crossing' or tags.get('railway') in ('crossing','level_crossing'):
                            crossings.add(node)
            elif kind == 3:
                if 'highway' not in strings and 'boundary' not in strings:
                    continue
                tags = {strings[k]: strings[v] for k, v in
                        zip(numbers(row.get(2,b'')), numbers(row.get(3,b'')))}
                if 'highway' not in tags and 'boundary' not in tags:
                    continue
                ids = list(deltas(row[8]))
                if len(ids) < 2 or ids[len(ids)//2] not in nodes:
                    continue
                if 'boundary' in tags:
                    boundaries[row[1]] = [nodes[n] for n in ids if n in nodes]
                if 'highway' in tags:
                    ways.append((ids,tags))
            elif kind == 4 and row[1] == 223167:
                rings = [boundaries[k] for k, t in zip(deltas(row[9]), numbers(row[10])) if t == 1]
                return nodes, ways, rings, blocked, crossings
            elif kind == 1:
                raise ValueError('Dense nodes required')
    raise ValueError('Missing İzmir province relation 223167')
