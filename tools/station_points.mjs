// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { readFileSync } from 'node:fs';
import { localStations } from '../scripts/izban.js';
import { createMetro } from '../scripts/metro.js';
import { createTram } from '../scripts/tramvay.js';
import { piers } from '../scripts/izdeniz.js';

const data = file=>JSON.parse(readFileSync(new URL('../data/'+file,import.meta.url)));
const track = mode=>data(mode+'-track.geojson').features;
const points = new Map();
function add(mode,stations) {
  for (const {id,name,lat,lon} of stations) {
    const key = mode+'/'+id;
    if (!points.has(key)) points.set(key,{name,lat,lon});
  }
}
const rail = localStations();
for (const {geometry,properties} of track('izban')) {
  for (const [id,[lon,lat]] of [[properties.fromId,geometry.coordinates[0]],[properties.toId,geometry.coordinates.at(-1)]]) {
    const stop=rail.find(s=>s.id===id);
    if (stop) Object.assign(stop,{lat,lon});
  }
}
add('izban',rail);
add('metro',createMetro(data('metro-schedule.json'),track('metro')).stations);
for (const line of createTram(data('tramvay-schedule.json'),track('tramvay')).values()) add('tramvay',line.stations);
add('izdeniz',piers(track('izdeniz')));
console.log(JSON.stringify(Object.fromEntries(points)));
