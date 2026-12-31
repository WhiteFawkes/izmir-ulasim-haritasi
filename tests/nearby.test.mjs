// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setImmediate as flush } from 'node:timers/promises';
import { stopIndex, busLocations } from '../scripts/locations.js';
import { arrivalQueue } from '../scripts/arrival-queue.js';

const source=JSON.parse(readFileSync(new URL('../tools/gtfs-sources.json',import.meta.url))).eshot;

const locations = JSON.parse(readFileSync(new URL('../data/eshot/locations.json',import.meta.url)));
const nearbyStops = (rows,origin,radius) => stopIndex('eshot',busLocations(rows)).nearby(origin,radius);
const origin = {lat:38.515,lng:27.0534};

test('Nearby search keeps both İlkevler platforms and orders all radii by distance', () => {
  assert.equal(locations.length,source.stops);
  let previous = [];
  for (const radius of [250,500,1000]) {
    const stops = nearbyStops(locations,origin,radius);
    assert.deepEqual(stops.slice(0,2).map(s => s.code),[21056,21055]);
    assert.equal(stops[0].distance,0);
    assert.equal(Math.round(stops[1].distance),14);
    assert.ok(stops.length > previous.length);
    assert.deepEqual(stops.slice(0,previous.length),previous);
    assert.ok(stops.every((s,i) => s.distance <= radius && (!i || stops[i-1].distance <= s.distance)));
    previous = stops;
  }
  assert.deepEqual(nearbyStops(locations,{lat:0,lng:0},1000),[]);
});

test('Search includes the boundary, keeps coincident platforms and excludes outlying stops', () => {
  const points = [[2,38.515,27.0534],[1,38.515,27.0534],[3,38.515,27.06],[4,39,27]];
  assert.deepEqual(nearbyStops(points,origin,0).map(s => s.code),[1,2]);
  assert.equal(nearbyStops(points,origin,500).length,2);
  assert.equal(nearbyStops(points,origin,1000).length,3);
});

test('Stop requests are sequential, prioritize a new selection and send only stop codes', async t => {
  const requests = [], shown = [];
  const queue = arrivalQueue((url,{signal}) => new Promise(resolve => {
    requests.push({url,signal,resolve});
  }),(code,entry) => shown.push([code,entry.rows]));
  t.after(() => queue.stop(true));
  queue.watch([21056,21055,21053]);
  queue.watch([21062,21056,21055,21053]);
  assert.equal(requests.length,1);
  assert.equal(requests[0].url,'https://openapi.izmir.bel.tr/api/iztek/duragayaklasanotobusler/21056');
  requests[0].resolve(Response.json([]));
  await flush();
  assert.ok(requests[1].url.endsWith('/21062'));
  requests[1].resolve(new Response(null,{status:429}));
  await flush();
  assert.deepEqual(shown,[[21056,[]],[21062,null]]);
  queue.stop();
  assert.equal(requests[2].signal.aborted,true);
  requests[2].resolve(Response.json([]));
  await flush();
  assert.equal(shown.length,2);
  queue.watch([21056]);
  assert.equal(requests.length,3);
  assert.deepEqual(shown.at(-1),[21056,[]]);
});

test('Successful lookups refresh after 30 seconds and closing clears cached stops', async t => {
  t.mock.timers.enable({apis:['Date','setTimeout'],now:1000});
  let calls = 0;
  const queue = arrivalQueue(async () => {
    calls++;
    return Response.json([]);
  },()=>{});
  t.after(() => queue.stop(true));
  queue.watch([1]);
  await flush();
  t.mock.timers.tick(29999);
  assert.equal(calls,1);
  t.mock.timers.tick(1);
  await flush();
  assert.equal(calls,2);
  queue.stop(true);
  queue.watch([1]);
  assert.equal(calls,3);
});

test('leaving a stop cancels its outstanding lookup and ignores a late response', async t=>{
  const pending=[], shown=[];
  const queue=arrivalQueue((url,{signal})=>new Promise(resolve=>pending.push({signal,resolve})),
    code=>shown.push(code));
  t.after(()=>queue.stop(true));
  queue.watch([1]);
  queue.watch([2]);
  assert.equal(pending[0].signal.aborted,true);
  for (const request of pending) request.resolve(Response.json([]));
  await flush();
  assert.deepEqual(shown,[2]);
});
