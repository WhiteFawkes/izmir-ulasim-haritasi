// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { tilesFor } from '../scripts/walking-engine.js';

const read = name=>readFileSync(new URL('../data/'+name,import.meta.url));
const index = JSON.parse(read('walking/index.json'));
const stations = JSON.parse(execFileSync(process.execPath,
  [fileURLToPath(new URL('../tools/station_points.mjs',import.meta.url))]));
const stops = JSON.parse(read('eshot/locations.json'));
const xy = (lat,lon)=>[(lon-27)*8716000,(lat-38.5)*11119500];

function eachSegment(file,visit) {
  const buffer=gunzipSync(read('walking/'+file));
  const data=new Int32Array(buffer.buffer,buffer.byteOffset,buffer.length/4);
  for (let i=0;i<data.length;i+=7) visit(data,i);
}

test('station entrances still belong to a unique nearby rail station',t=>{
  const gates=new Map();
  const rail=Object.entries(stations).filter(([key])=>/^(metro|izban)\//.test(key))
    .map(([key,p])=>[key,...xy(p.lat,p.lon)]);
  for (const [key,access] of Object.entries(index.access)) {
    assert.ok(stations[key],key);
    if (access.entrance) for (const [id] of access.links) {
      assert.ok(!gates.has(id),'Shared entrance '+id);
      gates.set(id,key);
    }
  }
  const total=gates.size;
  for (const file of Object.values(index.tiles)) eachSegment(file,(a,i)=>{
    for (const j of [i,i+3]) {
      const key=gates.get(a[j]);
      if (!key) continue;
      const distances=rail.map(([id,x,y])=>[id,Math.hypot(a[j+1]-x,a[j+2]-y)])
        .sort((a,b)=>a[1]-b[1]);
      assert.equal(distances[0][0],key);
      assert.ok(distances[0][1]<=15000 && distances[1][1]-distances[0][1]>=2500,key);
      gates.delete(a[j]);
    }
  });
  assert.equal(gates.size,0);
  t.diagnostic(JSON.stringify({entrances:total,unlinked:Object.keys(stations).filter(k=>!index.access[k])}));
});

test('unlinked bus stops have no eligible walking segment within the snapping limit',t=>{
  const byTile=new Map(), missing=[];
  for (const [code,lat,lng] of stops) {
    if (index.stops[code]) continue;
    const [x,y]=xy(lat,lng), stop={code,x,y,gap:Infinity,grade:false};
    missing.push(stop);
    for (const file of tilesFor(index,{lat,lng})) {
      if (!byTile.has(file)) byTile.set(file,[]);
      byTile.get(file).push(stop);
    }
  }
  for (const [file,targets] of byTile) eachSegment(file,(a,i)=>{
    const x=a[i+1],y=a[i+2],dx=a[i+4]-x,dy=a[i+5]-y;
    for (const stop of targets) {
      const u=stop.x-x,v=stop.y-y;
      const f=Math.min(1,Math.max(0,(u*dx+v*dy)/(dx*dx+dy*dy||1)));
      const gap=Math.hypot(u-f*dx,v-f*dy);
      if ((a[i+6]&32) && gap>600) {
        if (gap<=4000) stop.grade=true;
      } else stop.gap=Math.min(stop.gap,gap);
    }
  });
  // Allow centimetre rounding at split points in the exported graph.
  const eligible=missing.filter(s=>s.gap<3999);
  t.diagnostic(JSON.stringify({unlinked:missing.length,gradeOnly:missing.filter(s=>s.grade).length,
    within100m:missing.filter(s=>s.gap<=10000).length,eligible:eligible.map(s=>s.code)}));
  assert.deepEqual(eligible,[]);
});
