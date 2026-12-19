// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { arrivals, fetchArrivals } from '../scripts/stop-board.js';

const row = (line,id,left) => ({HatNumarasi:line, OtobusId:id, KalanDurakSayisi:left});

test('All physical stops have coordinates, including opposite platforms', () => {
  const data = name => JSON.parse(readFileSync(new URL('../data/eshot/'+name+'.json',import.meta.url)));
  const names = data('index').names;
  const locations = data('locations');
  assert.equal(new Set(locations.map(([code]) => code)).size,Object.keys(names).length);
  for (const [code,lat,lon] of locations) {
    assert.ok(names[code]);
    assert.ok(lat > 37 && lat < 40 && lon > 26 && lon < 29);
  }
  assert.equal(names[21055],names[21056]);
});

test('List every vehicle ordered by stop count, without filtering by the selected line or GPS', () => {
  const rows = [row(446,11,8),row(810,12,1),row(446,13,0),row(346,14,2),row(446,11,8)];
  assert.deepEqual(arrivals(rows).map(x=>[x.line,x.left]),[['446',0],['810',1],['346',2],['446',8]]);
  assert.equal(arrivals([row(446,null,3),row(446,null,3)]).length,2);
  assert.equal(arrivals(Array.from({length:25},(_,i)=>row(446,i+1,i))).length,25);
});

test('Malformed responses and outages are distinct from an empty stop', async () => {
  assert.deepEqual(arrivals([]),[]);
  assert.throws(()=>arrivals({}));
  assert.throws(()=>arrivals([null,row(5,1,-1),row(5,2,null)]));
  await assert.rejects(fetchArrivals(21056,null,async()=>({ok:false})));
});

test('Request uses only the physical stop code and forwards cancellation', async () => {
  const {signal} = new AbortController();
  await fetchArrivals(21055,signal,async (url,options) => {
    assert.equal(url,'https://openapi.izmir.bel.tr/api/iztek/duragayaklasanotobusler/21055');
    assert.equal(options.signal,signal);
    return {ok:true,json:async()=>[]};
  });
});
