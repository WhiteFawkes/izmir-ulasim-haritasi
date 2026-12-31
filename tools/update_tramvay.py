# Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
"""Build the tram timetable from Tram İzmir GTFS and municipal headways."""
import csv
import io
import json
import math
import statistics
from collections import defaultdict
from pathlib import Path
from urllib.request import Request, urlopen
from zipfile import ZipFile

DATA = Path(__file__).resolve().parents[1] / "data"
GTFS = "https://www.tramizmir.com/gtfs/rail-tramizmir-gtfs.zip"
API = "https://openapi.izmir.bel.tr/api/tramvay/"
SERVICES = ["WEEKDAY", "SATURDAY", "SUNDAY"]


def seconds(value):
    h, m, s = map(int, value.split(":"))
    if not (0 <= h < 30 and 0 <= m < 60 and 0 <= s < 60):
        raise ValueError(value)
    return h * 3600 + m * 60 + s


def headways(rows, tariff):
    starts = []
    last = 0
    for row in sorted(rows, key=lambda r: r["Sira"]):
        if row["TarifeId"] != tariff:
            continue
        a, b = (seconds(row[key]) for key in ("BaslangicSaati", "BitisSaati"))
        if a < 4 * 3600:
            a += 86400
        if b < 4 * 3600:
            b += 86400
        step = round(row["Aralik"] * 60)
        if not last <= a < b or not 60 <= step <= 7200:
            raise ValueError(row)
        starts.extend(range(a, b, step))
        last = b
    return starts


def length(feature):
    points = feature["geometry"]["coordinates"]
    return sum(math.hypot((x-u)*87000, (y-v)*111000)
               for (x, y), (u, v) in zip(points, points[1:]))


def build(archive, api):
    def table(name):
        return list(csv.DictReader(io.StringIO(archive.read(name + ".txt").decode("utf-8-sig"))))

    calendar = table("calendar")
    exceptions = table("calendar_dates") if "calendar_dates.txt" in archive.namelist() else []
    if {r["service_id"] for r in calendar} != set(SERVICES) or any(
            e["service_id"] not in SERVICES for e in exceptions):
        raise ValueError("Review changed service calendar")
    routes = {r["route_id"]: r for r in table("routes")}
    times = defaultdict(list)
    for row in table("stop_times"):
        times[row["trip_id"]].append((int(row["stop_sequence"]), int(row["stop_id"]),
                                      seconds(row["departure_time"])))
    trips = defaultdict(list)
    for trip in table("trips"):
        trips[int(trip["trip_id"].split("_")[0])].append(trip)
    tracks = json.loads((DATA / "tramvay-track.geojson").read_text(encoding="utf8"))["features"]
    names, directions = {}, []
    for i in range(1, 9):
        stations = api[f"istasyonlar/{i}"]
        names.update({s["IstasyonId"]: s["Adi"].strip() for s in stations})
        ids = [s["IstasyonId"] for s in stations]
        ring = i in (5, 6)
        if ring:
            ids.append(ids[0])
        edges = [(a, b) for a, b in zip(ids, ids[1:])]
        lengths = {(p["fromId"], p["toId"]): length(f) for f in tracks
                   if (p := f["properties"])["direction"] == i}
        if list(lengths) != edges:
            raise ValueError(f"Update track geometry for direction {i}")
        route_id, = {t["route_id"] for t in trips[i]}
        starts = {service: [] for service in SERVICES}
        durations = defaultdict(list)
        for trip in trips[i]:
            rows = sorted(times[trip["trip_id"]])
            seq = [row[1] for row in rows]
            if not ring and seq != ids or ring and set(seq) != set(ids):
                raise ValueError(trip)
            starts[trip["service_id"]].append(rows[0][2])
            for (_, a, t), (_, b, u) in zip(rows, rows[1:]):
                # The two Çiğli GTFS sequences run opposite to the stop API.
                edge = (a, b) if (a, b) in lengths else (b, a)
                if edge not in lengths or not 0 < u-t < 900:
                    raise ValueError(trip)
                durations[edge].append(u-t)
        legs = {e: round(statistics.median(v)) for e, v in durations.items()}
        speed = statistics.median(lengths[e]/v for e, v in legs.items())
        offsets = [0]
        for edge in edges:
            if edge not in legs and set(edge) != {40, 53}:
                raise ValueError(edge)
            offsets.append(offsets[-1] + legs.get(edge, round(lengths[edge]/speed)))
        estimated = []
        for tariff, service in enumerate(SERVICES, 1):
            published = headways(api[f"seferler/{i}"], tariff)
            actual = sorted(starts[service])
            if not actual or len(actual) != len(set(actual)):
                raise ValueError((i, service))
            if published and (published != actual or ring):
                estimated.append(service)
                actual = published
            elif ring:
                raise ValueError("Missing Flamingo headways")
            starts[service] = actual
        directions.append(dict(id=i, line=route_id, color="#" + routes[route_id]["route_color"],
                               ids=ids, offsets=offsets, starts=starts, estimated=estimated))
    return dict(calendar=calendar, names=names, directions=directions, **({"exceptions": exceptions} if exceptions else {}))


def save(feed):
    path = DATA / "tramvay-schedule.json"
    path.write_text(json.dumps(feed, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf8")


def fetch(url):
    request = Request(url, headers={"User-Agent": "IzmirUlasimHaritasi/1.0"})
    with urlopen(request, timeout=45) as response:
        return response.read()


def updated(archive):
    api = {}
    for resource in ("istasyonlar", "seferler"):
        for direction in range(1, 9):
            key = f"{resource}/{direction}"
            api[key] = json.loads(fetch(API + key))
    return build(archive, api)


if __name__ == "__main__":
    with ZipFile(io.BytesIO(fetch(GTFS))) as archive:
        save(updated(archive))
