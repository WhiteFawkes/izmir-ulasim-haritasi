// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { today } from '../scripts/clock.js';
import { shiftDay } from '../scripts/plan-time.js';
import { serviceDays } from '../scripts/rail.js';
import { directions, inspect } from './check_calendars.mjs';

const [provider,original]=process.argv.slice(2);
const read=(root,name)=>JSON.parse(readFileSync(join(root,'data',name+'.json')));
const start=today();
function snapshot(root) {
  const bus=provider==='eshot';
  const feed=read(root,bus ? 'eshot/index' : provider+'-schedule');
  const rows=directions(feed,bus ? read(root,'journeys') : undefined);
  return {feed,rows,coverage:inspect(feed,rows,start)};
}

const before=snapshot(original),after=snapshot('.');
console.log({provider,start,before:before.coverage,after:after.coverage});
assert.ok(after.coverage.days>=Math.max(30,before.coverage.days),'Insufficient or regressing coverage');
assert.ok(after.rows.length>=before.rows.length*.9,'Review lost directions');
// Exercise the new service IDs on the next weekday, Saturday and Sunday,
// independently of historical regression examples.
for (let i=0;i<7;i++) {
  const day=shiftDay(start,i);
  const count=({feed,rows})=>{
    const active=[...serviceDays(feed,day)][1].services;
    return rows.filter(r=>r.services.some(id=>active.has(id))).length;
  };
  const old=count(before),updated=count(after);
  console.log(day,old,'→',updated,'active directions');
  assert.ok(updated && updated>=old*.9,'Review timetable loss on '+day);
}
