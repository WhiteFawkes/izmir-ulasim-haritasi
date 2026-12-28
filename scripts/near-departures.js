// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { clockMs, DAY, timetable } from './izban.js?v=8';
import { pierDepartures } from './izdeniz.js?v=8';
import { planTram } from './tramvay.js?v=8';
import { today } from './rail.js';

import { scheduleAvailable, invalidFeed } from './reliability.js';
import { clockLabel } from './advice.js';

const clock = new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Istanbul',timeStyle:'medium'});
export const nowMs = () => clockMs(clock.format(new Date()));

export function departureLabel(depart,at) {
  const minutes = Math.ceil((depart-at)/60000);
  if (minutes<=0) return 'Şimdi';
  if (minutes<60) return minutes+' dk';
  return clockLabel(depart);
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

export function journeyOption(stop,{mode,from,to,lines,tram,busPlan,tramPlan}) {
  if (stop.mode!==mode || !from || !to || from.id===to.id) return null;
  const option={to:to.id,title:to.name+' yönü'};
  if (mode==='eshot') {
    const pattern=busPlan?.pattern;
    const i=pattern?.stops.findIndex(s=>s.id===stop.code);
    if (!pattern?.cuts || i<0 || i>=busPlan.exit) return null;
    return {...option,board:i,from:pattern.stops[i].key,title:busPlan.number+' · '+to.name};
  }
  if (stop.code===to.id) return null;
  if (mode==='tramvay') {
    if (!tramPlan || tramPlan.change || !tramPlan.route.some(p=>p.station.id===stop.code)) return null;
    return {...option,tram};
  }
  if (mode==='izdeniz') return option;
  const station=lines[mode].stations.find(s=>s.id===stop.code);
  return station && (from.order-to.order)*(station.order-to.order)>0 ? option : null;
}

export async function departures(stop,context,at=nowMs(),date=today(),choice=null) {
  const {lines,trams,metro,busPlan}=context;
  if (!scheduleAvailable(stop.mode,context,date)) throw Error(invalidFeed);
  if (stop.mode==='izdeniz') {
    const trips=await pierDepartures(stop.code,lines.izdeniz.stations,date,at,undefined,choice?.to);
    const groups=new Map();
    for (const trip of trips) {
      const key=trip.to+'/'+trip.car;
      if (!groups.has(key)) groups.set(key,{...trip,times:[]});
      groups.get(key).times.push(trip.depart);
    }
    return [...groups.values()].slice(0,5);
  }
  if (stop.mode==='eshot' && !choice) return [];
  const options=choice ? [choice] : directions(stop,context);
  const results=await Promise.allSettled(options.map(async option=>{
    let trips;
    if (stop.mode==='tramvay') {
      trips=planTram(trams.get(option.tram),stop.code,option.to,date)?.trips ?? [];
    } else if (stop.mode==='metro') {
      trips=metro.departures({id:stop.code},{id:option.to},date);
    } else if (stop.mode==='eshot') {
      const shift=busPlan.pattern.stops[option.board].departure*1000;
      trips=busPlan.trips.map(trip=>({depart:trip.start+shift}));
    } else {
      const rows=await timetable({id:stop.code},{id:option.to});
      trips=rows.flatMap(r=>[{depart:r.start},{depart:r.start+DAY}]).sort((a,b)=>a.depart-b.depart);
    }
    const times=trips.filter(t=>t.depart>=at).map(t=>t.depart);
    return times.length ? {...option,depart:times[0],times} : null;
  }));
  if (results.length && results.every(r=>r.status==='rejected')) throw Error('No timetable');
  return results.map(r=>r.value).filter(Boolean).sort((a,b)=>a.depart-b.depart);
}
