// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { tilesFor, routeStops } from './walking-engine.js?v=11';
import { transferSeconds, maxWalkSeconds } from './walking-limits.js';
import { loadData } from './data.js?v=9';

const directory = new URL('../data/walking/',import.meta.url);
const cache = new Map();
let index;

async function load(name) {
  const response = await fetch(new URL(name,directory));
  if (!response.ok) throw Error('Missing walking data');
  return response;
}

async function tile(name) {
  if (cache.has(name)) {
    const data = cache.get(name);
    cache.delete(name);
    cache.set(name,data);
    return data;
  }
  const response = await load(name);
  const stream = response.body.pipeThrough(new DecompressionStream('gzip'));
  const data = new Int32Array(await new Response(stream).arrayBuffer());
  cache.set(name,data);
  if (cache.size > 12) cache.delete(cache.keys().next().value);
  return data;
}

self.onmessage = async ({data:{origin,codes}}) => {
  try {
    index ??= await loadData('walking/index.json');
    if (index.version !== 1 || index.size !== 500000) throw Error('Unknown walking data');
    const limit=origin.nodeId==null && !origin.transfer ? maxWalkSeconds : transferSeconds;
    const targets=codes.filter(code=>index.access[code] || index.stops[String(code).replace(/^eshot\//,'')]);
    if (!targets.length) return self.postMessage({routes:[]});
    const tiles = await Promise.all(tilesFor(index,origin,limit).map(tile));
    self.postMessage({routes:routeStops(index,tiles,origin,targets,limit)});
  } catch {
    self.postMessage({error:true});
  }
};
