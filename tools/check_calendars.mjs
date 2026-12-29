// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { readFileSync } from 'node:fs';
import { calendarStatus } from '../scripts/reliability.js';
import { today } from '../scripts/clock.js';

const start = Date.parse((process.argv[2] ?? today())+'T00:00:00Z');
if (!Number.isFinite(start)) throw Error('Expected YYYY-MM-DD');
for (const file of ['eshot/index','metro-schedule','tramvay-schedule']) {
  const feed=JSON.parse(readFileSync(new URL('../data/'+file+'.json',import.meta.url)));
  let missing;
  for (let i=0; i<=14; i++) {
    const date=new Date(start+i*86400000).toISOString().slice(0,10);
    const status=calendarStatus(feed,date);
    if (status!=='valid') {
      missing=date+' ('+status+')';
      process.exitCode=1;
      break;
    }
  }
  console.log(file,missing ? 'First day without service: '+missing : '15 days covered',
    '· calendar end dates', [...new Set(feed.calendar.map(c=>c.end_date))].join(', '));
}
