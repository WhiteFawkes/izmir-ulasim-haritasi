// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { stops,nearby,walk } from './network.mjs';
import { walkLeg } from '../../scripts/journeys.js';
import { transferSeconds } from '../../scripts/walking-limits.js';
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';

// Directed, graph-routed footpaths. Never approximate a transfer by the
// straight-line distance or reuse the opposite direction at one-way crossings.
export function footpaths() {
  const result={};
  for (const stop of stops.values()) {
    const targets=nearby(stop,450).map(s=>s.key).filter(key=>key!==stop.key);
    if (!targets.length) continue;
    const origin={...stop,transfer:true};
    const normal=walk(origin,targets,false);
    const alternatives=normal.some(r=>r.steps) ?
      new Map(walk(origin,targets,true).map(r=>[r.code,walkLeg(r)])) : null;
    for (const route of normal) {
      const leg=walkLeg(route);
      if (!leg || leg.seconds>transferSeconds) continue;
      // Optional fourth and fifth fields replace the ordinary time and
      // distance when avoiding stairs. A null time disables the edge.
      const edge=[route.code,leg.seconds,leg.distance];
      if (leg.steps) {
        const other=alternatives.get(route.code);
        if (other && other.seconds<=transferSeconds) edge.push(other.seconds,other.distance);
        else edge.push(null);
      }
      (result[stop.key]??=[]).push(edge);
    }
  }
  return result;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  const links=footpaths();
  const bytes=gzipSync(JSON.stringify(links),{level:9});
  writeFileSync(new URL('../../data/transfers.bin',import.meta.url),bytes);
  console.log(Object.values(links).flat().length,'directed transfers,',bytes.length,'bytes');
}
