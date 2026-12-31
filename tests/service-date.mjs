// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { readFileSync } from 'node:fs';
import { calendarStatus } from '../scripts/reliability.js';
import { shiftDay } from '../scripts/plan-time.js';

const bundled=['eshot/index','metro-schedule','tramvay-schedule'].map(name=>
  JSON.parse(readFileSync(new URL('../data/'+name+'.json',import.meta.url))));

// Retain the original examples as long as the bundled services cover them.
// After a refresh use the same weekday with valid adjacent service days.
export function serviceDate(example,feeds=bundled) {
  const start=feeds.map(feed=>feed.calendar.map(r=>r.start_date).sort()[0]).sort().at(-1)
    .replace(/(....)(..)(..)/,'$1-$2-$3');
  const first=example>=start ? example : shiftDay(start,
    (new Date(example).getUTCDay()-new Date(start).getUTCDay()+7)%7);
  for (let week=0;week<53;week++) {
    const date=shiftDay(first,7*week);
    if (feeds.every(feed=>[-1,0,1].every(i=>calendarStatus(feed,shiftDay(date,i))==='valid'))) return date;
  }
  throw Error('No shared service week for '+example);
}
