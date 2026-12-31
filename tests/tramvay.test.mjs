// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { serviceDate } from './service-date.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createTram, planTram } from '../scripts/tramvay.js';
import { position } from '../scripts/rail.js';
import { getTrack } from '../scripts/track.js';

const data = name => JSON.parse(readFileSync(new URL('../data/tramvay-' + name, import.meta.url)));
const feed = data('schedule.json');
const {features} = data('track.geojson');
const lines = createTram(feed, features);
const plan = (key, from, to, day = serviceDate('2026-12-21')) => planTram(lines.get(key), from, to, day);

test('Five lines cover eight patterns with continuous tracks and valid service times', () => {
  assert.equal(lines.size, 5);
  assert.equal(feed.directions.length, 8);
  for (const line of lines.values()) {
    for (const {stops, starts} of line.patterns) {
      for (let i = 1; i < stops.length; i++) {
        const previous = stops[i-1];
        assert.ok(previous.track.total > 0);
        assert.ok(previous.arrival < stops[i].arrival);
        const end = previous.track.coordinates.at(-1);
        assert.equal(end.lat, stops[i].station.lat);
        assert.equal(end.lon, stops[i].station.lon);
      }
      for (const times of Object.values(starts)) {
        assert.ok(times.length);
        assert.ok(times.every((t, i) => t >= 0 && t < 108000 && (!i || times[i-1] < t)));
      }
    }
  }
});

test('Every supported stop pair follows the correct rails and has increasing times', () => {
  for (const [key, line] of lines) {
    for (const a of line.stations) for (const b of line.stations) {
      const journey = plan(key, a.id, b.id);
      if (!journey) {
        assert.ok(a === b || (key === 'KONAK' && [2,22,23].some(id => id === a.id || id === b.id)));
        continue;
      }
      assert.ok(getTrack(journey.route, journey.segments));
      assert.ok(journey.trips.length);
      assert.ok(journey.trips.every((t, i, trips) => t.start <= t.depart && t.depart < t.arrive &&
        (!i || trips[i-1].depart < t.depart)));
    }
  }
});

test('Automatic platform selection and one-way Konak branches', () => {
  assert.equal(plan('KONAK', 14, 1).platform, 'Kara');
  assert.equal(plan('KONAK', 14, 21).platform, 'Deniz');
  assert.equal(plan('KARSIYAKA', 28, 40).route[0].id, 29);
  assert.equal(plan('KARSIYAKA', 28, 24).route[0].id, 28);
  assert.equal(plan('KONAK', 22, 2), null);
  assert.deepEqual(plan('KONAK', 1, 3).route.map(s => s.id), [1,2,3]);
  assert.deepEqual(plan('KONAK', 3, 1).route.map(s => s.id), [3,22,23,1]);
});

test('Çiğli loops follow the municipal direction and require an available onward service', () => {
  assert.equal(plan('CIGLI_IC', 40, 45).route[1].id, 53);
  assert.equal(plan('CIGLI_DIS', 40, 45).route[1].id, 41);
  assert.equal(plan('CIGLI_IC', 40, 47), null);
  const via = plan('CIGLI_DIS', 53, 41);
  assert.deepEqual(via.route.map(s => s.id), [53,40,41]);
  assert.ok(via.change);
  const toHub = plan('CIGLI_DIS', 53, 40).trips;
  assert.ok(via.trips.length < toHub.length);
  const trip = via.trips[0];
  const hub = toHub.find(t => t.start === trip.start);
  assert.ok(trip.arrive > hub.arrive);
  assert.equal(position(trip, hub.arrive), null);
});

test('Previous service day survives midnight, expired feeds do not produce trips', () => {
  const {trips} = plan('TURUNCU', 36, 38);
  assert.ok(trips.some(t => t.start > 0 && t.start < 1800000));
  assert.equal(plan('TURUNCU', 36, 38, '2030-01-01').trips.length, 0);
  const trip = plan('KONAK', 14, 1).trips.find(t => t.start === 21600000);
  assert.equal(position(trip, trip.start - 1), null);
  assert.ok(position(trip, trip.depart - 1));
  assert.equal(position(trip, trip.arrive), null);
});

test('Published 7.5 minute intervals are preserved and malformed offsets rejected', () => {
  const {trips} = plan('KONAK', 21, 1);
  assert.ok(trips.some(t => t.start === 22050000 && t.estimated));
  const bad = structuredClone(feed);
  bad.directions[0].offsets[1] = -1;
  assert.throws(() => createTram(bad, features), /Invalid tram pattern/);
});
