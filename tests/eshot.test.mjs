// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { serviceDate } from './service-date.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createBus, planBus, busSearch, reportedBuses, busReports } from '../scripts/eshot.js';
import { position } from '../scripts/rail.js';
import { getTrack } from '../scripts/track.js';

const source=JSON.parse(readFileSync(new URL('../tools/gtfs-sources.json',import.meta.url))).eshot;

const data = name => JSON.parse(readFileSync(new URL('../data/eshot/'+name+'.json',import.meta.url)));
const index = data('index');
const day = serviceDate('2026-12-21');
const line = createBus(data(446),index);
const plan = planBus(line,21056,20027,day);
const at = 9*3600000;
const sample = {OtobusId:11844,HatNumarasi:446,KoorX:'38,517935',KoorY:'27,06508833',
  KalanDurakSayisi:14,EngelliMi:true,BisikletAparatliMi:false};

test('All indexed bus files cover their indexed stops, schedules and directional paths', () => {
  assert.equal(index.lines.length,source.routes);
  const ids = new Set();
  for (const [number,title,codes] of index.lines) {
    const raw = data(number);
    assert.equal(raw.number,number);
    assert.equal(raw.title,title);
    for (const id of codes) {
      assert.equal(raw.stops[id][0],index.names[id]);
      ids.add(id);
    }
    const bus = createBus(raw,index);
    assert.ok(bus.patterns.length);
    for (const p of bus.patterns) {
      const keys = p.stops.map(s => s.key);
      assert.equal(new Set(keys).size,keys.length);
      const trip = planBus(bus,keys[0],keys.at(-1),day);
      assert.equal(trip.pattern,p,number);
      assert.ok(trip.trips.length,number);
      assert.ok(trip.trips.every((t,i,a) => t.start <= t.depart && t.depart < t.arrive &&
        (!i || t.depart > a[i-1].depart)),number);
      if (!p.cuts) {
        assert.equal(number,'768');
        assert.equal(trip.trips[0].stops,null);
        continue;
      }
      assert.ok(getTrack(trip.route,trip.segments)?.total > 0);
      assert.equal(p.segments.length,p.codes.length-1);
      for (const [i,s] of p.stops.entries()) {
        if (!i) continue;
        assert.ok(p.cuts[i] > p.cuts[i-1]);
        assert.ok(s.arrival > p.stops[i-1].departure);
        assert.ok(p.stops[i-1].track.total > 0);
      }
    }
  }
  assert.equal(ids.size,Object.keys(index.names).length);
});

test('Search handles Turkish letters, exact public line numbers and stop codes', () => {
  const search = busSearch(index);
  assert.equal(search('446')[0].number,'446');
  assert.equal(search('ilkevler').find(r => r.number === '446').code,21056);
  assert.equal(search('21055').find(r => r.number === '446').code,21055);
  assert.ok(search('bostanli').some(r => r.number === '446'));
  assert.deepEqual(search('not-a-real-stop'),[]);
});

test('Opposite platforms resolve to the requested physical stop and single routes stay directional', () => {
  assert.equal(plan.route[0].id,21056);
  assert.equal(planBus(line,20027,21056,day).route.at(-1).id,21055);
  assert.equal(planBus(line,21056,21056,day),null);
  const single = createBus(data(49),index);
  assert.equal(planBus(single,...single.selection.map(Number).reverse(),day),null);
  const loop = createBus(data(483),index);
  assert.equal(loop.patterns.length,1);
  const raw = data(483);
  for (const [service,starts] of Object.entries(loop.patterns[0].starts)) {
    const combined = raw.patterns.flatMap(p => p.starts[service] ?? []);
    assert.deepEqual(starts,[...new Set(combined)].sort((a,b) => a-b));
  }
});

test('Old service days, future trips and positions stay bounded', () => {
  assert.equal(planBus(line,21056,20027,'2030-01-01').trips.length,0);
  const trip = plan.trips.find(t => t.start > 0);
  assert.equal(position(trip,trip.start-1),null);
  assert.ok(position(trip,trip.depart-1000));
  assert.equal(position(trip,trip.arrive),null);
  const route = planBus(line,20027,21056,day);
  assert.ok(route.trips.some(t => t.start < 0 && t.arrive > 0));
});

test('Approach estimates use a valid coordinate and reject malformed or conflicting reports', () => {
  const read = rows => reportedBuses(plan,rows,plan.board,at);
  const valid = read([sample,sample]);
  assert.equal(valid.length,1);
  assert.equal(valid[0].point.lat,38.517935);
  assert.equal(valid[0].accessible,true);
  assert.equal(valid[0].left,14);
  assert.ok(valid[0].depart > at && valid[0].arrive > valid[0].depart);
  for (const change of [{KoorX:'0'}, {KoorY:'27,5'}, {OtobusId:null}, {HatNumarasi:5},
    {KalanDurakSayisi:0}, {KalanDurakSayisi:90}, {KoorX:'invalid'}]) {
    assert.deepEqual(read([{...sample,...change}]),[]);
  }
  assert.deepEqual(read([sample,{...sample,KoorX:'38,517594',KoorY:'27,064492'}]),[]);
});

test('Boarding and destination lookups handle partial outages without duplicating vehicles', async () => {
  const request = async url => {
    if (url.endsWith('/446/21056')) return {ok:true,json:async () => [sample]};
    throw Error('Network unavailable');
  };
  const result = await busReports(plan,null,()=>at,request);
  assert.equal(result.upcoming.length,1);
  assert.equal(result.passed.length,0);
  const outage = await busReports(plan,null,()=>at,async () => ({ok:false}));
  assert.equal(outage.failed,true);
  assert.deepEqual(outage.upcoming,[]);
  assert.ok(plan.trips.length);
});
