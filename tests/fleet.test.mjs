// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createBus } from '../scripts/eshot.js';
import { fleetTracks, decodeFleet, readFleet, pacedRequests } from '../scripts/fleet.js';

const source=JSON.parse(readFileSync(new URL('../tools/gtfs-sources.json',import.meta.url))).eshot;

const data = name => JSON.parse(readFileSync(new URL('../data/eshot/'+name+'.json',import.meta.url)));
const index = data('index');
const tracks = number => fleetTracks(createBus(data(number),index));
const reply = (...rows) => ({HataVarMi:false,HatOtobusKonumlari:rows});
const sample = {OtobusId:3153,Yon:0,KoorX:'38,39713333',KoorY:'27,07044167'};
const paths = tracks(202);

test('Every ESHOT pattern supports fleet positions independently of timetable cuts', () => {
  let count = 0;
  for (const [number] of index.lines) {
    const routes = tracks(number);
    for (const {direction,track} of routes) {
      const p = track.coordinates[Math.floor(track.coordinates.length/2)];
      const rows = decodeFleet(reply({OtobusId:1,Yon:1-direction,KoorX:p.lat,KoorY:p.lon}),routes);
      assert.equal(rows.get(1).path.direction,direction,number);
      count++;
    }
  }
  assert.equal(index.lines.length,source.routes);
  // 483 has identical stops, timings and geometry in both source directions.
  assert.deepEqual(data(483).patterns[0].points,data(483).patterns[1].points);
  const patterns=JSON.parse(readFileSync(new URL('../data/journeys.json',import.meta.url)));
  assert.equal(count,patterns.length-1);
});

test('202 inbound fixes follow the airport to city track even with Yon 0', () => {
  const first = decodeFleet(reply(sample),paths);
  const second = decodeFleet(reply({...sample,KoorX:'38,39865667',KoorY:'27,07781333'}),paths,first);
  const bus = second.get(3153);
  assert.equal(bus.path.direction,1);
  assert.equal(bus.lat,38.39865667);
  assert.ok(bus.distance > first.get(bus.id).distance);
});

test('Mixed directions, duplicate reports, conflicting identities and unusable data', () => {
  const other = {...sample,OtobusId:1,Yon:1,KoorX:paths[0].track.coordinates[0].lat,KoorY:paths[0].track.coordinates[0].lon};
  const vehicles = decodeFleet(reply(sample,sample,other,{...sample,OtobusId:0}),paths);
  assert.equal(vehicles.size,2);
  assert.notEqual(vehicles.get(1).path,vehicles.get(3153).path);
  assert.equal(decodeFleet(reply(),paths).size,0);
  for (const response of [null,{}, {HataVarMi:true,HatOtobusKonumlari:[]},
    reply({...sample,KoorX:'bad'}),reply({...sample,KoorY:'28,05'}),
    reply(sample,{...other,OtobusId:3153})]) assert.throws(() => decodeFleet(response,paths));
});

test('Fleet lookup uses one line query and aborts queued work during rate limiting', async () => {
  const controller = new AbortController();
  let calls = 0;
  const request = pacedRequests(async url => {
    calls++;
    assert.ok(url.endsWith('/hatotobuskonumlari/202'));
    return new Response(null,{status:429,headers:{'Retry-After':'45'}});
  });
  const lookup = () => readFleet(202,paths,new Map(),controller.signal,request);
  await assert.rejects(lookup(),/unavailable/);
  const pending = lookup();
  controller.abort();
  await assert.rejects(pending,{name:'AbortError'});
  assert.equal(calls,1);
});
