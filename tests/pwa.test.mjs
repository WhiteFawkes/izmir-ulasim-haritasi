// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { serviceDate } from './service-date.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { buildManifest } from '../tools/build_pwa.mjs';
import { scheduleReader } from '../scripts/saved-schedules.js';
import { scheduledBus } from '../scripts/bus-picker.js';
import { createBus, planBus } from '../scripts/eshot.js';
import { today } from '../scripts/clock.js';

const read=path=>readFileSync(new URL('../'+path,import.meta.url));
const data=path=>JSON.parse(read(path));
const scope='https://example.org/izmir-ulasim-haritasi/';

test('standalone launch and all icons work below a GitHub Pages project path',()=>{
  const manifest=data('manifest.webmanifest');
  assert.equal(manifest.display,'standalone');
  for (const key of ['id','scope','start_url']) assert.equal(new URL(manifest[key],scope).href,scope);
  assert.ok(manifest.icons.some(icon=>icon.purpose==='maskable'));
  const icons=[...manifest.icons,{src:'assets/icons/apple-touch-icon.png',sizes:'180x180'}];
  for (const {src,sizes} of icons) {
    const png=read(src);
    assert.equal(png.subarray(1,4).toString(),'PNG');
    assert.equal(png.readUInt32BE(16)+'x'+png.readUInt32BE(20),sizes);
  }
});

test('regenerate the offline file list after changing any core file',()=>{
  assert.equal(read('offline-files.js').toString().replaceAll('\r\n','\n'),buildManifest(),
    'Run node tools/build_pwa.mjs and include offline-files.js');
});

function worker(compressed,failInstall=false) {
  const events={},removed=[],urls=[];
  const self={registration:{scope},clients:{claim(){}},addEventListener:(name,fn)=>{events[name]=fn;}};
  const cache={addAll:async requests=>{
    if (failInstall) throw Error('Incomplete shell');
    urls.push(...requests.map(r=>r.url));
  },match:async key=>key};
  const caches={open:async()=>cache,delete:async name=>removed.push(name),keys:async()=>[
    'izmir-ulasim:/izmir-ulasim-haritasi/:app:previous:shell',
    'izmir-ulasim:/izmir-ulasim-haritasi/:app:'+self.offlineFiles.revision+':shell',
    'izmir-ulasim:/izmir-ulasim-haritasi/:schedules-v1','izmir-ulasim:/other/:app:old:shell'
  ]};
  const env={self,URL,Request,caches,DecompressionStream:compressed ? DecompressionStream : undefined};
  env.importScripts=path=>runInNewContext(read(path).toString(),env);
  runInNewContext(read('sw.js').toString(),env);
  function fetchKey(url,method='GET') {
    let response;
    events.fetch({request:new Request(new URL(url,scope),{method}),respondWith:r=>{response=r;},waitUntil:()=>{}});
    return response;
  }
  async function lifecycle(name) {
    let work;
    events[name]({waitUntil:p=>{work=p;}});
    await work;
  }
  return {lifecycle,urls,removed,fetchKey};
}

test('a failed upgrade leaves the last installed shell and optional data untouched',async()=>{
  const {lifecycle,removed}=worker(true,true);
  await assert.rejects(lifecycle('install'),/Incomplete shell/);
  assert.deepEqual(removed,[]);
});

test('worker supports both map formats, scoped navigation, and isolated cache retirement',async()=>{
  for (const compressed of [true,false]) {
    const {lifecycle,urls,removed,fetchKey}=worker(compressed);
    await lifecycle('install');
    assert.ok(urls.includes(scope+(compressed ? 'data/packed/izmir-map.bin' : 'data/izmir-map.geojson')));
    assert.ok(urls.includes(scope+'data/journeys.json'));
    assert.ok(urls.every(url=>url.startsWith(scope)));
    assert.equal(await fetchKey('?source=home'),scope+'index.html');
    assert.equal(await fetchKey('scripts/app.js?v=12'),scope+'scripts/app.js');
    assert.equal(await fetchKey('data/eshot/820.json'),scope+'data/eshot/820.json');
    assert.ok(!urls.includes(scope+'data/transfers.bin'));
    assert.equal(await fetchKey('data/transfers.bin?v=17'),scope+'data/transfers.bin');
    assert.equal(fetchKey('https://openapi.izmir.bel.tr/api/iztek/duragayaklasanotobusler/21056'),undefined);
    assert.equal(fetchKey('../other/index.html'),undefined);
    assert.equal(fetchKey('index.html','POST'),undefined);
    await lifecycle('activate');
    assert.deepEqual(removed,['izmir-ulasim:/izmir-ulasim-haritasi/:app:previous:shell']);
  }
});

test('only same-day timetable snapshots survive offline and storage failures leave online data usable',async t=>{
  const entries=new Map();
  const cache={
    put:async(url,response)=>entries.set(String(url),response),
    match:async url=>entries.get(String(url))?.clone(),
    keys:async()=>[...entries.keys()].map(url=>({url})),
    delete:async({url})=>entries.delete(url)
  };
  const previous=Object.getOwnPropertyDescriptor(globalThis,'caches');
  Object.defineProperty(globalThis,'caches',{value:{open:async()=>cache},configurable:true});
  const nav=globalThis.navigator;
  Object.defineProperty(nav,'onLine',{value:true,configurable:true,writable:true});
  t.after(()=>{
    delete nav.onLine;
    if (previous) Object.defineProperty(globalThis,'caches',previous);
    else delete globalThis.caches;
  });
  let counter=0;
  const read=scheduleReader('izban',async()=>[{start:++counter}],0);
  await read('1/15');
  nav.onLine=false;
  assert.deepEqual(await read('1/15'),[{start:1}]);
  await assert.rejects(read('15/1'),/tarife yok/);
  assert.equal(counter,1);
  const [url]=entries.keys();
  entries.set(url.replace(today(),'2001-01-01'),entries.get(url));
  entries.delete(url);
  await assert.rejects(read('1/15'),/tarife yok/);
  nav.onLine=true;
  for (let i=0;i<83;i++) await read('1/'+i);
  assert.equal(entries.size,80);
  assert.ok([...entries.keys()].every(key=>key.includes(today())));
  cache.put=async()=>{throw Error('quota');};
  assert.deepEqual(await read('1/15'),[{start:85}]);
});

test('the offline bus timetable preserves all physical directions without inventing tracks',()=>{
  const index=data('data/eshot/index.json'),journeys=data('data/journeys.json');
  const locations=new Map(data('data/eshot/locations.json').map(([code,y,x])=>[code,[y,x]]));
  for (const [number] of index.lines) {
    const fallback=scheduledBus(number,index,locations,journeys);
    const original=createBus(data('data/eshot/'+number+'.json'),index);
    assert.deepEqual(fallback.stations.map(s=>s.id),original.stations.map(s=>s.id),number);
    for (const {stops} of original.patterns) {
      const args=[stops[0].key,stops.at(-1).key,serviceDate('2026-12-21')];
      const planned=planBus(fallback,...args);
      assert.equal(planned.segments.length,0);
      assert.deepEqual(planned.trips.map(t=>[t.depart,t.arrive]),planBus(original,...args).trips.map(t=>[t.depart,t.arrive]),number);
    }
  }
});
