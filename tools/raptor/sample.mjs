// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { writeFileSync } from 'node:fs';
import { context,stops } from './network.mjs';
import { journeys } from '../../scripts/journeys.js';

// Only the original planner selects the sample. Keep every success as a control.
let seed=1701;
function pick(items) {
  seed=(Math.imul(seed,1664525)+1013904223)>>>0;
  return items[Math.floor(seed/2**32*items.length)];
}
const all=[...stops.values()], rail=all.filter(s=>s.mode!=='eshot');
const rows=[];
let misses=0;
while (misses<100) {
  const n=rows.length;
  const from=pick(n%8===0 ? rail : all),to=pick(n%8===4 ? rail : all);
  if (Math.hypot((from.lat-to.lat)*111000,(from.lng-to.lng)*87000)<2000) continue;
  const row={from:from.key,to:to.key,date:pick(['2027-01-04','2027-01-09','2027-01-10']),
    time:pick(['07:30','09:00','13:15','17:45','21:00']),avoidStairs:n%2===1};
  const ctx=context(row);
  const plans=await journeys(from,to,ctx);
  if (ctx.missing.size) throw Error('Missing local calendar');
  row.baseline=plans.length;
  rows.push(JSON.stringify(row));
  if (!plans.length) misses++;
}
writeFileSync(new URL('sample.json',import.meta.url),'[\n'+rows.join(',\n')+'\n]\n');
console.log({misses,controls:rows.length-misses});
