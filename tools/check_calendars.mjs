// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { calendarStatus } from '../scripts/reliability.js';
import { serviceDays } from '../scripts/rail.js';
import { DAY, today } from '../scripts/clock.js';

const horizon=45;
const read=file=>JSON.parse(readFileSync(new URL('../data/'+file+'.json',import.meta.url)));
const servicesOn=(feed,date)=>[...serviceDays(feed,date)][1].services;

export function directions(feed,buses) {
  if (feed.patterns) {
    return feed.patterns.map((stops,i)=>({
      name:'M1 '+stops[0][0]+'→'+stops.at(-1)[0],
      services:[...new Set(feed.trips.filter(t=>t[1]===i && Number.isFinite(t[2])).map(t=>t[0]))]
    }));
  }
  const rows=(buses ?? feed.directions).map(p=>({
    name:buses ? p.number+'/'+p.index : p.line+'/'+p.id,
    services:Object.keys(p.starts).filter(id=>p.starts[id].some(Number.isFinite))
  }));
  if (buses) {
    const lines=new Set(buses.map(b=>b.number));
    for (const [number] of feed.lines) if (!lines.has(number)) rows.push({name:number,services:[]});
  }
  return rows;
}

export function inspect(feed,rows,start) {
  const day=Date.parse(start+'T00:00:00Z');
  if (!Number.isFinite(day) || new Date(day).toISOString().slice(0,10)!==start) throw Error('Expected YYYY-MM-DD');
  const ids=new Set([...(feed.calendar ?? []),...(feed.exceptions ?? [])].map(c=>c.service_id));
  const invalid=rows.filter(row=>!row.services.some(id=>ids.has(id)));
  if (!rows.length || invalid.length) return {days:0,date:start,status:'unlinked directions',lost:invalid.map(row=>row.name)};

  // Compare with each direction's own weekdays. Keep start dates and explicit
  // exceptions intact. This reference is diagnostic only, never a timetable.
  const reference={...feed,calendar:(feed.calendar ?? []).map(c=>({...c,end_date:'99991231'}))};
  for (let days=0;days<horizon;days++) {
    const date=new Date(day+days*DAY).toISOString().slice(0,10);
    const status=calendarStatus(feed,date);
    if (status!=='valid') return {days,date,status};
    const active=servicesOn(feed,date);
    const expected=servicesOn(reference,date);
    const runs=row=>row.services.some(id=>active.has(id));
    if (!rows.some(runs)) return {days,date,status:'no departures'};
    const lost=rows.filter(row=>!runs(row) && row.services.some(id=>expected.has(id)));
    if (lost.length) return {days,date,status:'direction coverage loss',lost:lost.map(row=>row.name)};
  }
  return {days:horizon};
}

export function severity(days) {
  if (days<=7) return 'critical';
  if (days<=14) return 'error';
  if (days<=30) return 'warning';
  return 'notice';
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  const start=process.argv[2] ?? today();
  for (const file of ['eshot/index','metro-schedule','tramvay-schedule']) {
    const feed=read(file);
    const rows=directions(feed,file==='eshot/index' ? read('journeys') : null);
    const {days,date,status,lost}=inspect(feed,rows,start);
    const level=severity(days);
    const fail=days<=14;
    let message=file+' · '+rows.length+' directions · '+days+' days covered from '+start;
    if (date) message+=' · '+level+' · '+date+' ('+status+')';
    if (lost?.length) message+=' · '+lost.length+' affected: '+lost.slice(0,10).join(', ');
    if (process.env.GITHUB_ACTIONS && date) {
      const annotation=fail ? 'error' : level;
      console.log('::'+annotation+' title=Transit calendar::'+message.replaceAll('%','%25').replaceAll('\r','%0D').replaceAll('\n','%0A'));
    } else console.log(message);
    if (fail) process.exitCode=1;
  }
}
