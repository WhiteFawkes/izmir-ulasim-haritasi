// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createMetro } from '../../scripts/metro.js';
import { createTram } from '../../scripts/tramvay.js';
import { transportLocations } from '../../scripts/locations.js';
import { catalog } from '../../scripts/journeys.js';
import { tilesFor,routeStops } from '../../scripts/walking-engine.js';
import { maxWalkSeconds,transferSeconds } from '../../scripts/walking-limits.js';
import { clockMs } from '../../scripts/clock.js';

const read=name=>readFileSync(new URL('../../data/'+name,import.meta.url));
const json=name=>JSON.parse(read(name));
const graph=json('walking/index.json'), cache=new Map();
function tile(name) {
  if (!cache.has(name)) {
    const bytes=gunzipSync(read('walking/'+name));
    cache.set(name,new Int32Array(bytes.buffer,bytes.byteOffset,bytes.length/4));
  }
  return cache.get(name);
}

export function walk(origin,codes,avoidStairs) {
  const limit=origin.transfer ? transferSeconds : maxWalkSeconds;
  return routeStops(graph,tilesFor(graph,origin,limit).map(tile),{...origin,avoidStairs},codes,limit);
}

const networks=transportLocations(async name=>json(name));
const metroFeed=json('metro-schedule.json');
const metro=createMetro(metroFeed,json('metro-track.geojson').features);
const trams=createTram(json('tramvay-schedule.json'),json('tramvay-track.geojson').features);
const lines={metro,izban:{stations:[]},izdeniz:{stations:[]}};
const index=json('eshot/index.json'), buses=json('journeys.json');
networks.register('metro',metro.stations);
networks.register('tramvay',[...trams.values()].flatMap(t=>t.stations));
export const busStops=await networks.buses(index);
export const {stops}=catalog({lines,trams,busStops,places:[]});
export const nearby=networks.nearby;

export function context({date,time,avoidStairs}) {
  const at=clockMs(time);
  return {date,at,when:{date,at,kind:'depart',current:'2026-12-31'},index,buses,metro,trams,lines,stops,nearby,
    signal:new AbortController().signal,progress:()=>{},missing:new Set(),avoidStairs,
    compare:(origin,codes)=>walk(origin,codes,avoidStairs)};
}
