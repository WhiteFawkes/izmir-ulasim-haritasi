// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { coveredTrips } from '../scripts/reliability.js';
import { clockMs, DAY, today, nowMs } from '../scripts/clock.js';
import { dailySchedule, localStations, timetable } from '../scripts/izban.js';
import { getTrack, interpolate } from '../scripts/track.js';
import { createMetro } from '../scripts/metro.js';

const data = name => JSON.parse(readFileSync(new URL('../data/' + name, import.meta.url)));
const metroTrack = data('metro-track.geojson').features;
const feed = data('metro-schedule.json');
const metro = createMetro(feed, metroTrack);

for (const [line, stations, segments] of [
  ['İZBAN', localStations(), data('izban-track.geojson').features],
  ['Metro', metro.stations, metroTrack]
]) {
  test(line + ' connects all stations in both directions', () => {
    const forward = getTrack(stations, segments);
    const reverse = getTrack([...stations].reverse(), segments);
    assert.ok(forward.total > 0);
    assert.ok(Math.abs(forward.total - reverse.total) < 1);
    assert.deepEqual(interpolate(forward, 0), interpolate(reverse, 1));
  });
}

test('İZBAN retains the previous day’s trip across midnight', () => {
  const start = clockMs('23:39');
  const duration = DAY - start + clockMs('00:21');
  const [previous, current] = dailySchedule([{start, duration}]);
  assert.equal(previous.arrive, clockMs('00:21'));
  assert.equal(current.depart, start);
});

test('Metro lists only trips serving the destination after boarding', () => {
  const date = feed.calendar[0].start_date.replace(/(....)(..)(..)/, '$1-$2-$3');
  const trips = metro.departures(metro.stations[0], metro.stations.at(-1), date);
  assert.ok(trips.length);
  assert.ok(trips.every(t => t.depart < t.arrive && t.stops.at(-1).id === metro.stations.at(-1).id));
});

test('Regional roads and water extend beyond the city center', () => {
  const layers = data('izmir-map.geojson').features;
  for (const kind of ['minor', 'road', 'water']) {
    const geometry = layers.find(f => f.properties.kind === kind).geometry;
    const points = geometry.coordinates.flat(geometry.type === 'MultiPolygon' ? 2 : 1);
    assert.ok(points.some(([x]) => x > 27.9), kind);
    assert.ok(points.some(([, y]) => y < 37.7), kind);
  }
});

test('İZBAN discards reversed daytime arrivals but keeps overnight journeys', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json([
    {HareketSaati:'15:40', VarisSaati:'15:05'},
    {HareketSaati:'23:39', VarisSaati:'00:21'}
  ]));
  const rows = await timetable({id:1},{id:15},true);
  assert.equal(rows.length,1);
  assert.equal(rows[0].duration,42*60000);
});

test('all modes roll over at midnight in İzmir, regardless of host timezone',()=>{
  const before=new Date('2026-12-31T20:59:59Z'), after=new Date('2026-12-31T21:00:00Z');
  assert.equal(today(before),'2026-12-31');
  assert.equal(nowMs(before),DAY-1000);
  assert.equal(today(after),'2027-01-01');
  assert.equal(nowMs(after),0);
});

test('a missing GTFS service day keeps overnight trips but excludes future departures',()=>{
  const trips=[{depart:-60000,arrive:-1000},{depart:-1000,arrive:60000},
    {depart:5000,arrive:90000},{depart:DAY,arrive:DAY+60000}];
  assert.deepEqual(coveredTrips(trips,false),trips.slice(1,3));
  assert.equal(coveredTrips(trips,true),trips);
});
