// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { stopIndex, busLocations } from '../scripts/locations.js';
import { routeStops, tilesFor } from '../scripts/walking-engine.js';
import { walkingLabel } from '../scripts/walking.js';

const dir = new URL('../data/walking/',import.meta.url);
const index = JSON.parse(readFileSync(new URL('index.json',dir)));
const stops = JSON.parse(readFileSync(new URL('../eshot/locations.json',dir)));
const networkStops = stopIndex('eshot',busLocations(stops));
function tile(file) {
  const data = gunzipSync(readFileSync(new URL(file,dir)));
  assert.equal(data.length%28,0);
  return new Int32Array(data.buffer,data.byteOffset,data.length/4);
}

test('all published tiles decode and stop links reference real network nodes', () => {
  const files = Object.values(index.tiles);
  assert.equal(index.version,1);
  assert.equal(index.size,500000);
  assert.deepEqual(readdirSync(dir).sort(),[...files,'index.json'].sort());
  const missing = new Set(Object.values(index.stops).map(([id])=>id));
  for (const {entrance,links} of Object.values(index.access)) {
    assert.ok(links.length);
    for (const [id,gap] of links) {
      assert.ok(entrance ? gap===0 : gap>=0 && gap<=4000);
      missing.add(id);
    }
  }
  for (const file of files) {
    const data=tile(file);
    for (let i=0;i<data.length;i+=7) {
      missing.delete(data[i]);
      missing.delete(data[i+3]);
      assert.ok(data[i+6]&3);
    }
  }
  assert.equal(missing.size,0);
  const codes = new Set(stops.map(([code])=>String(code)));
  assert.ok(Object.keys(index.stops).length > codes.size*.98);
  for (const [code,[,gap]] of Object.entries(index.stops)) {
    assert.ok(codes.has(code) && gap>=0 && gap<=4000);
  }
});

test('İlkevler ranks all nearby stops and matches reference walking distances', () => {
  const origin={lat:38.515,lng:27.0534};
  const codes=networkStops.nearby(origin,1000).map(s=>s.code);
  const routes=routeStops(index,tilesFor(index,origin).map(tile),origin,codes);
  assert.ok(codes.length>5);
  assert.equal(routes.length,codes.length);
  assert.ok(routes.every((r,i)=>!i || r.duration>=routes[i-1].duration));
  // OSRM foot sample collected before switching to local routing.
  for (const [code,meters] of [[21055,14.1],[21062,265.3],[21053,150.8],[21059,748]]) {
    const route=routes.find(r=>r.code===code);
    assert.ok(Math.abs(route.distance-meters)<2);
    assert.ok(route.points.length>=2);
  }
});

const origin={lat:38.5,lng:27};
test('a single search keeps mode IDs separate and chooses the quickest entrance', () => {
  const directory={stops:{1:[1,0]},access:{
    'metro/1':{links:[[3,0],[2,0]],entrance:true},
    'izban/1':{links:[[3,210]],entrance:false}
  }};
  const routes=routeStops(directory,[[1,0,0,2,5000,0,3,2,5000,0,3,9000,0,3]],
    origin,['izban/1','metro/1','eshot/1','izdeniz/1']);
  assert.deepEqual(routes.map(r=>[r.code,r.distance,r.entrance]),
    [['eshot/1',0,false],['metro/1',50,true],['izban/1',90,false]]);
});

test('transfers stay on the arrival level even when a separate walkway crosses it',()=>{
  const tiles=[[1,0,0,2,5000,0,3,3,0,0,4,0,5000,3]];
  const directory={stops:{a:[1,0],b:[2,0],c:[3,0],d:[4,0]}};
  const routes=routeStops(directory,tiles,{...origin,nodeId:3},['a','b','c','d']);
  assert.deepEqual(routes.map(r=>r.nodeId),[3,4]);
  assert.deepEqual(routeStops(directory,tiles,{...origin,nodeId:999},['a']),[]);
});

test('Konak and Karşıyaka reach adjacent networks from a shared walking origin', () => {
  for (const [start,keys] of [
    [{lat:38.4182,lng:27.128},['metro/2','izdeniz/1','eshot/10102','tramvay/7']],
    [{lat:38.4579,lng:27.1134},['izban/15']]
  ]) {
    const result=routeStops(index,tilesFor(index,start).map(tile),start,keys);
    assert.deepEqual(result.map(r=>r.code).sort(),[...keys].sort());
    assert.ok(result.some(r=>r.entrance));
  }
});
const network={stops:{a:[1,0],b:[2,120],c:[3,0],d:[3,100]}};
const search=(tiles,start=origin)=>routeStops(network,tiles,start,['a','b','c','d','missing']);

test('one-way snap, repeated seams, stairs and shared platforms', () => {
  const segment=[1,-5000,0,2,5000,0,1];
  const routes=search([segment,[...segment,2,5000,0,3,11000,0,11]]);
  assert.deepEqual(routes.map(r=>r.code),['b','c','d']);
  assert.equal(routes[0].stopGap,1.2);
  assert.equal(walkingLabel(routes[0]),'≈ 40 sn · 50 m');
  assert.equal(routes[1].duration,140);
  assert.equal(routes[1].steps,true);
  assert.equal(routes[1].points.length,3);
  assert.deepEqual(search([[1,-5000,0,2,5000,0,2]]).map(r=>r.code),['a']);
});

test('coincident coordinates alone do not connect roads or bridges', () => {
  const routes=search([[1,0,0,2,1000,0,3,4,1000,0,3,1000,500,35]]);
  assert.deepEqual(routes.map(r=>r.code),['a','b']);
  assert.equal(walkingLabel(routes[0]),'Aynı yol noktası');
});

test('rejects distant snaps, over-budget routes and truncated records', () => {
  assert.deepEqual(search([[1,0,4001,2,1000,4001,3]]),[]);
  assert.deepEqual(search([[1,0,601,2,1000,601,35]]),[]);
  assert.equal(search([[1,0,0,2,250001,0,3]]).length,1);
  assert.throws(()=>search([[1,2]]),/Invalid walking tile/);
});

test('prefers a quicker level path over shorter stairs', () => {
  const routes=search([[1,0,0,2,6000,0,11,1,0,0,3,3000,4000,3,3,3000,4000,2,6000,0,3]]);
  const b=routes.find(r=>r.code==='b');
  assert.equal(b.duration,80);
  assert.equal(b.distance,100);
  assert.equal(b.steps,false);
});

test('avoiding stairs searches for a longer detour in both directions and at transfers',()=>{
  const stairs=[1,0,0,2,1200,0,11];
  const detour=[1,0,0,3,0,3600,3,3,0,3600,2,1200,0,3];
  const accessible={...origin,avoidStairs:true};
  assert.equal(search([stairs,detour]).find(r=>r.code==='b').steps,true);
  for (const start of [accessible,{...accessible,reverse:true},{...accessible,nodeId:1},
    {...accessible,key:'eshot/a',transfer:true}]) {
    const b=search([stairs,detour],start).find(r=>r.code==='b');
    assert.equal(b.steps,false);
    assert.ok(b.distance>73 && b.points.length===3);
    assert.equal(b.points[start.reverse ? 2 : 0][1],origin.lng);
    assert.deepEqual(search([detour,stairs],start).find(r=>r.code==='b'),b);
    assert.deepEqual(routeStops(network,[stairs,detour],start,['b'],45),[]);
  }
});

test('avoiding stairs rejects isolated steps and never jumps to a parallel street',()=>{
  const stairs=[1,-500,0,2,500,0,11], street=[3,-500,300,4,500,300,3];
  const start={...origin,avoidStairs:true};
  assert.deepEqual(search([stairs,street],start),[]);
  assert.deepEqual(search([street,stairs],start),[]);
  assert.deepEqual(search([stairs,street],{...start,key:'eshot/a'}),[]);
  assert.deepEqual(search([street,stairs],{...start,nodeId:3}).map(r=>r.code),['c','d']);
});

test('a shorter transfer search preserves all reachable paths within its time budget',()=>{
  const start={lat:38.4182,lng:27.128};
  const [arrival]=routeStops(index,tilesFor(index,start).map(tile),start,['metro/2']);
  const [lat,lng]=arrival.points.at(-1);
  const from={lat,lng,nodeId:arrival.nodeId};
  const targets=['izdeniz/1','tramvay/7','eshot/10102','izban/35'];
  const routes=routeStops(index,tilesFor(index,from).map(tile),from,targets);
  assert.ok(routes.length>=2);
  for (const seconds of [120,720]) {
    const limited=routeStops(index,tilesFor(index,from,seconds).map(tile),from,targets,seconds);
    assert.deepEqual(limited,routes.filter(r=>r.duration<=seconds));
  }
});

if (process.env.WALKING_AUDIT === '1') {
  test('province-wide stop pair audit', t => {
    const cache = new Map();
    function cached(file) {
      if (!cache.has(file)) cache.set(file,tile(file));
      return cache.get(file);
    }
    let pairs=0, found=0, unmatched=0;
    for (const [code,lat,lng] of stops) {
      if (!index.stops[code]) {
        unmatched++;
        continue;
      }
      const origin={lat,lng};
      const codes=networkStops.nearby(origin,1000).map(s=>s.code);
      const routes=routeStops(index,tilesFor(index,origin).map(cached),origin,codes);
      assert.ok(routes.some(r=>r.code===code && r.distance<1),String(code));
      pairs+=codes.length-1;
      found+=routes.length-1;
      for (const r of routes) {
        assert.ok(r.distance>=0 && r.distance<=2500.01 && r.duration>=0 && r.duration<=2000);
        assert.ok(r.points.length && r.stopGap<=40 && r.originGap<=40);
      }
    }
    t.diagnostic(JSON.stringify({unmatched,pairs,found}));
  });
}
