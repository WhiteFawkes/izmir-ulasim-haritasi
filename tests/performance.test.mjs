// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { sharedRequests } from '../scripts/requests.js';
import { loadData, decodeRoads, packedName } from '../scripts/data.js';
import { transportLocations } from '../scripts/locations.js';
import { localStations } from '../scripts/izban.js';
import { piers } from '../scripts/izdeniz.js';
import { createMetro } from '../scripts/metro.js';
import { createTram } from '../scripts/tramvay.js';

const source=JSON.parse(readFileSync(new URL('../tools/gtfs-sources.json',import.meta.url))).eshot;

const raw = path => readFileSync(new URL('../'+path,import.meta.url));
const data = name => JSON.parse(raw('data/'+name));

test('shared reads coalesce, bound memory, refresh and retry failed requests', async () => {
  let calls=0;
  const read = sharedRequests(async key => {
    calls++;
    if (calls===1) throw Error('offline');
    return key+calls;
  },60000,2);
  await assert.rejects(read('a'),/offline/);
  assert.deepEqual(await Promise.all([read('a'),read('a')]),['a2','a2']);
  assert.equal(await read('a'),'a2');
  assert.equal(await read('a',true),'a3');
  await read('b');
  await read('c');
  assert.equal(await read('a'),'a6');
});

test('the shared stop directory distinguishes modes and loads bus platforms once', async () => {
  let loads=0;
  const catalog=transportLocations(async path=>{ loads++; return data(path); });
  catalog.register('izban',localStations());
  catalog.register('izdeniz',piers());
  catalog.register('metro',createMetro(data('metro-schedule.json'),data('metro-track.geojson').features).stations);
  const trams=createTram(data('tramvay-schedule.json'),data('tramvay-track.geojson').features);
  catalog.register('tramvay',[...trams.values()].flatMap(t=>t.stations));
  const index=data('eshot/index.json');
  assert.equal(loads,0);
  const [a,b]=await Promise.all([catalog.buses(index),catalog.buses(index)]);
  assert.equal(a,b);
  assert.equal(loads,1);
  assert.ok(a.linesByStop.get(21056).includes('446'));
  assert.equal(a.byCode.size,source.stops);
  const origin={lat:38.43,lng:27.13};
  const stops=catalog.nearby(origin,10000);
  assert.equal(new Set(stops.map(s=>s.mode)).size,5);
  assert.equal(new Set(stops.map(s=>s.key)).size,stops.length);
  assert.ok(stops.every((s,i)=>!i || stops[i-1].distance<=s.distance));
  assert.deepEqual(catalog.nearby(origin,10000,['metro']),stops.filter(s=>s.mode==='metro'));
  assert.equal(catalog.connections().length,4);
});

test('local Leaflet matches the original script and style integrity attributes', () => {
  const html=raw('index.html').toString();
  for (const name of ['leaflet.js','leaflet.css']) {
    const hash=createHash('sha256').update(raw('assets/leaflet/'+name)).digest('base64');
    assert.ok(html.includes('assets/leaflet/'+name+'" integrity="sha256-'+hash+'"'));
  }
});

test('all compressed map layers reproduce their source data', () => {
  const files=data('packed/index.json');
  assert.ok(files.includes('izmir-map.geojson'));
  for (const name of files) {
    const key=packedName(name);
    const source=raw('data/'+name).toString().replaceAll('\r\n','\n');
    const packed=raw('data/packed/'+key+'.bin');
    assert.ok(packed.length<source.length);
    const bytes=gunzipSync(packed);
    if (name.startsWith('roads/')) assert.deepEqual(decodeRoads(bytes),JSON.parse(source),name);
    else assert.equal(bytes.toString(),source,name);
  }
});

test('road decoder rejects wrong formats, truncated geometry and trailing bytes',()=>{
  for (const bytes of [[],[82,68,49,1,2,0],[82,68,49,0,0,0,0,0,0],[82,68,49,128,128,128]]) {
    assert.throws(()=>decodeRoads(bytes));
  }
});

test('damaged compressed data falls back to the original layer', async t => {
  const urls=[];
  t.mock.method(globalThis,'fetch',async url=>{
    urls.push(url.pathname.split('/').pop());
    if (url.pathname.endsWith('index.json')) return Response.json(['izmir-map.geojson']);
    if (url.pathname.endsWith('.bin')) return new Response('bad data');
    return Response.json({ok:true});
  });
  assert.deepEqual(await loadData('izmir-map.geojson'),{ok:true});
  assert.deepEqual(urls,['index.json','izmir-map.bin','izmir-map.geojson']);
});

