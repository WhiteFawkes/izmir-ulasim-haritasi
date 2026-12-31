// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { serviceDate } from './service-date.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { currentRoute, readRoutes, routeKey, resolveRoute, nextDeparture } from '../scripts/favorite-routes.js';
import { createBus, planBus } from '../scripts/eshot.js';
import { createTram, planTram } from '../scripts/tramvay.js';
import { createMetro } from '../scripts/metro.js';
import { localStations } from '../scripts/izban.js';
import { piers } from '../scripts/izdeniz.js';
import { clockMs } from '../scripts/clock.js';

const source=JSON.parse(readFileSync(new URL('../tools/gtfs-sources.json',import.meta.url))).eshot;

const data=name=>JSON.parse(readFileSync(new URL('../data/'+name,import.meta.url)));
const date=serviceDate('2026-12-21'), at=clockMs('09:00');
const metro=createMetro(data('metro-schedule.json'),data('metro-track.geojson').features);
const trams=createTram(data('tramvay-schedule.json'),data('tramvay-track.geojson').features);
const lines={metro,izban:{title:'İZBAN',stations:localStations()},izdeniz:{title:'İZDENİZ',stations:piers()}};
const ctx={metro,trams,lines};
const route=currentRoute({mode:'izban',lines,from:lines.izban.stations[0],to:lines.izban.stations[1]});
const restore=items=>readRoutes(JSON.stringify(items));

test('invalid records are ignored and reverse journeys stay separate',()=>{
  assert.deepEqual(readRoutes('{'),[]);
  assert.deepEqual(readRoutes('{}'),[]);
  const reverse={...route,from:route.to,to:route.from};
  const saved=restore([route,reverse,null,{...route,alias:' Work ',lat:1},
    {...route,mode:'eshot',line:'../private'},{...route,to:route.from},{...route,from:'1'}]);
  assert.deepEqual(saved,[{...route,alias:'Work'},reverse]);
  assert.equal(resolveRoute({...route,to:999},ctx,date),null);
  assert.equal(currentRoute({mode:'izban',lines,from:{id:1},to:{id:1}}),null);
});

test('all indexed bus lines restore physical platforms and logical selections in both available directions',()=>{
  const index=data('eshot/index.json');
  assert.equal(index.lines.length,source.routes);
  let merged=0;
  for (const [number] of index.lines) {
    const line=createBus(data('eshot/'+number+'.json'),index);
    for (const {stops} of line.patterns) {
      const board=stops.findIndex((s,i)=>s.key!==s.id && i<stops.length-1);
      if (board>=0) merged++;
      const from=stops[Math.max(board,0)].key, to=stops.at(-1).key;
      const busPlan=planBus(line,from,to,date);
      const [item]=restore([currentRoute({mode:'eshot',from:{id:from},to:{id:to},busPlan})]);
      assert.equal(item.from,busPlan.pattern.stops[busPlan.board].id);
      assert.equal(item.to,busPlan.pattern.stops[busPlan.exit].id);
      const result=resolveRoute(item,{lines:{eshot:line}},date);
      assert.deepEqual(result.selection,[String(from),String(to)],number);
      assert.equal(resolveRoute({...item,line:'99999'},{lines:{eshot:line}},date),null);
    }
  }
  assert.ok(merged>0);
});

test('bus countdown uses the boarding stop instead of the bus terminal',async()=>{
  const eshot=createBus(data('eshot/446.json'),data('eshot/index.json'));
  const context={lines:{eshot}};
  const stops=eshot.patterns[0].stops;
  const item={mode:'eshot',line:'446',from:stops[3].id,to:stops.at(-1).id};
  const result=resolveRoute(item,context,date);
  const next=result.trips.find(t=>t.depart>=at);
  assert.ok(next.depart>next.start);
  assert.equal(await nextDeparture(item,result,context,date,at),next.depart);
});

test('all five tram keys survive storage and determine the correct line',async()=>{
  assert.equal(trams.size,5);
  for (const [tram,line] of trams) {
    const [from,to]=line.patterns[0].stops.map(s=>s.station);
    const tramPlan=planTram(line,from.id,to.id,date);
    const [item]=restore([currentRoute({mode:'tramvay',tram,tramPlan,from,to,lines:{tramvay:line}})]);
    assert.notEqual(routeKey(item),routeKey({...item,line:'OTHER'}));
    const resolved=resolveRoute(item,ctx,date);
    assert.equal(resolved.line,line);
    assert.equal(await nextDeparture(item,resolved,ctx,date,at),tramPlan.trips.find(t=>t.depart>=at)?.depart);
  }
});

test('Metro checks the selected destination and rejects an expired calendar',async()=>{
  const item={mode:'metro',from:2,to:1};
  const result=resolveRoute(item,ctx,date);
  const next=metro.departures({id:2},{id:1},date).find(t=>t.depart>=at);
  assert.equal(await nextDeparture(item,result,ctx,date,at),next.depart);
  await assert.rejects(nextDeparture(item,result,ctx,'2099-12-21',at),/geçerli tarife/);
});

test('İZBAN favorites never repeat undated departures on the next day',async t=>{
  t.mock.method(globalThis,'fetch',async url=>{
    assert.ok(url.endsWith('/1/2'));
    return Response.json([{HareketSaati:'00:05',VarisSaati:'00:08'}]);
  });
  assert.equal(await nextDeparture(route,resolveRoute(route,ctx,date),ctx,date,at),undefined);
});

test('ferry favorites skip cancellations and departures for other piers',async t=>{
  const item={mode:'izdeniz',from:3,to:5};
  const sailing=(time,name)=>({KalkisSaati:time,VarisYerleri:[{iskeleAdi:name}]});
  t.mock.method(globalThis,'fetch',async ()=>Response.json({seferler:[
    sailing('09:05','Konak'),sailing('09:10','Alsancak'),
    {...sailing('09:10','Alsancak'),IptalMi:true},sailing('09:20','Alsancak')
  ]}));
  assert.equal(await nextDeparture(item,resolveRoute(item,ctx,date),ctx,date,at),clockMs('09:20'));
});
