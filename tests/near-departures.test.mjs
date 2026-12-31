// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { serviceDate } from './service-date.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { departures, directions, departureLabel } from '../scripts/near-departures.js';
import { createTram } from '../scripts/tramvay.js';
import { createMetro } from '../scripts/metro.js';
import { clockMs, DAY } from '../scripts/clock.js';
import { localStations } from '../scripts/izban.js';

const data=name=>JSON.parse(readFileSync(new URL('../data/'+name,import.meta.url)));
const metro=createMetro(data('metro-schedule.json'),data('metro-track.geojson').features);
const trams=createTram(data('tramvay-schedule.json'),data('tramvay-track.geojson').features);
const context={metro,trams,lines:{metro,izban:{stations:localStations()}}};

test('nearby stations offer boardable directions on all five tram lines', async () => {
  const seen=new Set();
  for (const [tram,line] of trams) {
    const stop={mode:'tramvay',code:line.patterns[0].stops[0].station.id};
    for (const option of directions(stop,context)) assert.notEqual(option.to,stop.code);
    const rows=await departures(stop,context,clockMs('09:00'),serviceDate('2026-12-21'));
    if (rows.some(row=>row.tram===tram)) seen.add(tram);
  }
  assert.equal(seen.size,5);
});

test('Metro directions are sorted and exclude elapsed departures', async () => {
  const at=clockMs('15:33');
  const rows=await departures({mode:'metro',code:2},context,at,serviceDate('2026-12-21'));
  assert.equal(rows.length,2);
  assert.ok(rows[0].depart>=at && rows[1].depart>=rows[0].depart);
  assert.deepEqual(rows.map(r=>r.to).sort(),[1,3]);
});

test('İZBAN keeps valid directions during partial failure without replaying today’s rows tomorrow', async t => {
  t.mock.method(globalThis,'fetch',async url=>{
    if (url.endsWith('/14')) throw Error('offline');
    return Response.json([{HareketSaati:'00:05',VarisSaati:'00:10'}]);
  });
  const rows=await departures({mode:'izban',code:15},context,clockMs('23:55'));
  assert.deepEqual(rows,[]);
  const [first]=await departures({mode:'izban',code:15},context,clockMs('00:01'));
  assert.equal(first.depart,300000);
  assert.equal(departureLabel(DAY+300000,clockMs('23:55')),'10 dk');
  assert.equal(departureLabel(DAY+300000,clockMs('21:55')),'Yarın 00:05');
});
