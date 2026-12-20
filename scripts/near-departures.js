// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { clockMs, DAY, timetable } from './izban.js?v=6';
import { pierDepartures } from './izdeniz.js?v=7';
import { planTram } from './tramvay.js';
import { today } from './rail.js';

const clock = new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Istanbul',timeStyle:'medium'});
export const nowMs = () => clockMs(clock.format(new Date()));

export function departureLabel(depart,at) {
  const minutes = Math.ceil((depart-at)/60000);
  if (minutes<=0) return 'Şimdi';
  if (minutes<60) return minutes+' dk';
  const hh = String(Math.floor(depart/3600000)%24).padStart(2,'0');
  const mm = String(Math.floor(depart/60000)%60).padStart(2,'0');
  return (depart>=DAY ? 'Yarın ' : '')+hh+':'+mm;
}

// Use the next physical stop in each direction so short-running trips count.
export function directions(stop,{lines,trams}) {
  if (stop.mode==='tramvay') {
    const choices=[];
    for (const [tram,line] of trams ?? []) {
      for (const pattern of line.patterns) {
        const i = pattern.stops.findIndex(s=>s.station.id===stop.code);
        const next = i>=0 && pattern.stops[i+1]?.station;
        if (next && !choices.some(c=>c.tram===tram && c.to===next.id)) {
          choices.push({tram,to:next.id,title:line.title+' · '+next.name});
        }
      }
    }
    return choices;
  }
  const stations=lines[stop.mode].stations;
  const i=stations.findIndex(s=>s.id===stop.code);
  if (i<0 || stop.mode==='izdeniz') return [];
  return [stations[i-1],stations[i+1]].filter(Boolean).map(s=>({to:s.id,title:s.name+' yönü'}));
}

export async function departures(stop,context,at=nowMs(),date=today()) {
  const {lines,trams,metro}=context;
  if (stop.mode==='izdeniz') {
    const trips=await pierDepartures(stop.code,lines.izdeniz.stations,date,at);
    return trips.filter((row,i)=>trips.findIndex(t=>t.to===row.to)===i).slice(0,5);
  }
  const options=directions(stop,context);
  const results=await Promise.allSettled(options.map(async option=>{
    let trips;
    if (stop.mode==='tramvay') {
      trips=planTram(trams.get(option.tram),stop.code,option.to,date)?.trips ?? [];
    } else if (stop.mode==='metro') {
      trips=metro.departures({id:stop.code},{id:option.to},date);
    } else {
      const rows=await timetable({id:stop.code},{id:option.to});
      trips=rows.map(r=>({depart:r.start<at ? r.start+DAY : r.start})).sort((a,b)=>a.depart-b.depart);
    }
    const next=trips.find(t=>t.depart>=at);
    return next && {...option,depart:next.depart};
  }));
  if (results.length && results.every(r=>r.status==='rejected')) throw Error('No timetable');
  return results.map(r=>r.value).filter(Boolean).sort((a,b)=>a.depart-b.depart);
}
