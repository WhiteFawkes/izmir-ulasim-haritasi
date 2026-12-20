// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { sharedRequests } from './requests.js';

export const loadData = sharedRequests(read);
let packed;
async function read(filename) {
  if (typeof DecompressionStream === 'function' &&
      (filename === 'izmir-map.geojson' || /^roads\/\d+-\d+\.json$/.test(filename))) {
    packed ??= loadData('packed/index.json').then(names=>new Set(names)).catch(()=>new Set());
    if ((await packed).has(filename)) {
      try {
        const name = filename.split('/').pop().split('.')[0];
        const response = await fetch(new URL('../data/packed/'+name+'.bin',import.meta.url));
        if (response.ok) {
          const stream = response.body.pipeThrough(new DecompressionStream('gzip'));
          return await new Response(stream).json();
        }
      } catch {
        // The original layer is still usable if a cached or partial deployment lacks a tile.
      }
    }
  }
  const response = await fetch(new URL('../data/' + filename, import.meta.url));
  if (!response.ok) throw new Error(filename + ' HTTP ' + response.status);
  return response.json();
}
