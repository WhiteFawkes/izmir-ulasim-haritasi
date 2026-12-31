// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { DAY } from './clock.js';
import { serviceDays } from './rail.js';
import { dailySchedule, timetable } from './izban.js?v=12';
import { sailingTimes } from './izdeniz.js?v=15';
import { planTram } from './tramvay.js?v=15';
import { shiftDay } from './plan-time.js';
import { calendarStatus } from './reliability.js?v=9';
import { accessMinutes, approachMillis, firstBoarding, maxWait, minute } from './advice.js?v=13';
import { transferSeconds } from './walking-limits.js';
import { distanceLabel, distanceTo, fold, platformHint, platformIndex } from './stop-search.js';

export const modes={izban:'İZBAN',metro:'Metro',tramvay:'Tramvay',izdeniz:'İZDENİZ',eshot:'ESHOT'};
const meters=(a,b)=>Math.hypot((a.lat-b.lat)*111000,(a.lng-b.lng)*87000);
const emptyWalk={seconds:0,distance:0,points:[]};

export function catalog({lines,trams,busStops,places,buses,index,preferredLine}) {
  const stops=new Map();
  function add(mode,stations) {
    for (const {id,name,lat,lon} of stations ?? []) {
      const key=mode+'/'+id;
      stops.set(key,{mode,key,code:id,name,lat,lng:lon});
    }
  }
  for (const mode of ['izban','metro','izdeniz']) add(mode,lines[mode]?.stations);
  for (const line of trams?.values() ?? []) add('tramvay',line.stations);
  for (const [key,stop] of busStops?.byCode ?? []) stops.set('eshot/'+key,stop);
  let platforms=platformIndex(buses);
  const entries=[...places,...stops.values()].map(point=>{
    const detail=point.mode ? modes[point.mode]+(point.mode==='eshot' ? ' · '+point.code : '') : 'İzmir';
    const hint=point.name==='Saat Kulesi' ? ' Konak' : point.mode==='izdeniz' ? ' İskele İskelesi' : '';
    return {point,detail,name:fold(point.name),text:fold(point.name+' '+detail+hint)};
  });
  function search(query,{position,other,from=true}={}) {
    const q=fold(query), words=q.split(/\s+/);
    if (!q) return entries.slice(0,8);
    const requested=words.find(w=>busStops?.numbers?.has(w));
    const matches=[];
    for (const entry of entries) {
      const {point,text}=entry;
      const bus=point.mode==='eshot';
      const rows=bus ? platforms.get(point.code) : null;
      const onLine=requested && bus && busStops.linesByStop.get(point.code)?.includes(requested);
      if (!words.every(w=>w===requested ? onLine : text.includes(w))) continue;
      const exact=bus && String(point.code)===q;
      const hint=rows && platformHint(requested ? rows.filter(row=>row.pattern.number===requested) : rows,index.names,{preferred:preferredLine,
        other:other?.mode==='eshot' ? other.code : null,from});
      const rank=exact || text===q ? 0 : entry.name===q ? 1 : text.startsWith(q) ? 2 : onLine ? 3 : 4;
      const distance=distanceTo(position,point);
      matches.push({entry,rank,distance,hint});
    }
    return matches.sort((a,b)=>a.rank-b.rank || Number(!!b.hint?.compatible)-Number(!!a.hint?.compatible) ||
      a.distance-b.distance || (b.hint?.rank ?? 0)-(a.hint?.rank ?? 0)).slice(0,15)
      .map(({entry,distance,hint})=>{
        const {point}=entry;
        const label=hint ? hint.number+' '+hint.direction+' · '+point.code : entry.detail;
        return {...entry,detail:label+distanceLabel(distance)};
      });
  }
  return {stops,search,setBuses(patterns) { platforms=platformIndex(patterns); }};
}

export function walkLeg(route) {
  const ms=approachMillis(route);
  if (ms===null) return null;
  const gaps=route.originGap+route.stopGap;
  return {...route,distance:Math.round(route.distance+gaps),seconds:Math.ceil(ms/1000)};
}

async function access(point,reverse,ctx) {
  ctx.signal.throwIfAborted();
  const keys=ctx.nearby(point,1000).map(s=>s.key).filter(k=>k!==point.key);
  const walks=new Map();
  if (point.key) walks.set(point.key,emptyWalk);
  if (keys.length) {
    const results=await ctx.compare({...point,reverse},keys,ctx.signal);
    for (const r of results) {
      const leg=walkLeg(r);
      if (leg && leg.seconds<=1200) walks.set(r.code,leg);
    }
  }
  return walks;
}

// Build directed patterns without downloading all 439 bus geometries.
function patterns(ctx,starts,ends) {
  const {stops,lines,trams,index,metro,buses,date,missing}=ctx;
  const result=[];
  function add(mode,codes,extra={}) {
    const path=codes.map(code=>stops.get(mode+'/'+code));
    if (path.every(Boolean)) result.push({mode,path,title:modes[mode],...extra});
  }
  function valid(mode,feed) {
    if (calendarStatus(feed,date)==='valid') return true;
    missing.add(modes[mode]);
    return ctx.when?.kind==='arrive' && calendarStatus(feed,shiftDay(date,-1))==='valid';
  }
  const future=ctx.when && date!==ctx.when.current;
  for (const mode of ['izban','metro']) {
    if (mode==='izban' && future) continue;
    if (mode==='metro' && !valid(mode,metro)) continue;
    const ids=lines[mode].stations.map(s=>s.id);
    add(mode,ids);
    add(mode,ids.slice().reverse());
  }
  const piers=future ? [] : lines.izdeniz.stations;
  for (const a of piers) for (const b of piers) {
    if (a!==b) add('izdeniz',[a.id,b.id]);
  }
  if (valid('tramvay',trams?.values().next().value)) {
    for (const [tram,line] of trams) for (const pattern of line.patterns) {
      add('tramvay',pattern.stops.map(s=>s.station.id),{tram,title:line.title});
    }
  }
  if (valid('eshot',index) && buses) {
    // A direct or one-change journey can only use a bus serving one of
    // the two walking frontiers. Keep the original pattern order for ties.
    const byStop=ctx.busStops?.linesByStop;
    const relevant=new Set();
    if (byStop) for (const key of [...starts.keys(),...ends.keys()]) {
      const stop=stops.get(key);
      if (stop?.mode==='eshot') for (const number of byStop.get(stop.code) ?? []) relevant.add(number);
    }
    for (const bus of buses) {
      if (!byStop || relevant.has(bus.number)) add('eshot',bus.codes,{bus,title:'ESHOT '+bus.number});
    }
  } else missing.add('ESHOT');
  return result;
}

function leg(pattern,i,j) {
  const {mode,title,path,bus,tram}=pattern;
  const from=path[i],to=path[j];
  const minutes=bus ? (bus.offsets[j]-bus.offsets[i])/60 :
    meters(from,to)/(mode==='izban' ? 950 : mode==='metro' ? 650 : 400);
  return {mode,title,from,to,pattern,i,j,minutes,key:[from.key,to.key,tram,bus?.number,bus?.index].join(':')};
}

// Meet the two frontiers at the same platform or a nearby interchange.
// Straight-line distances only shortlist candidates. Every transfer is routed below.
export function candidates(ctx,starts,ends) {
  const forward=new Map(),backward=new Map(),direct=[];
  function append(map,key,ride,walk) {
    if (!map.has(key)) map.set(key,[]);
    map.get(key).push({ride,walk,score:ride.minutes+walk.seconds/60});
  }
  for (const pattern of patterns(ctx,starts,ends)) {
    const path=pattern.path;
    for (let i=0;i<path.length;i++) {
      const key=path[i].key,start=starts.get(key),end=ends.get(key);
      if (start) for (let j=i+1;j<path.length;j++) {
        if (key===path[j].key) continue;
        const ride=leg(pattern,i,j);
        append(forward,ride.to.key,ride,start);
        const finish=ends.get(ride.to.key);
        if (finish) direct.push({rides:[ride],start,finish,score:ride.minutes+(start.seconds+finish.seconds)/60});
      }
      if (end) for (let j=0;j<i;j++) {
        if (key!==path[j].key) append(backward,path[j].key,leg(pattern,j,i),end);
      }
    }
  }
  const order=(a,b)=>a.score-b.score;
  // Keep several lines per interchange while avoiding a Cartesian product in the centre.
  const trim=map=>{
    for (const [key,rows] of map) {
      const seen=new Set();
      map.set(key,rows.sort(order).filter(({ride})=>{
        if (seen.has(ride.title)) return false;
        seen.add(ride.title);
        return true;
      }).slice(0,5));
    }
  };
  trim(forward);
  trim(backward);
  const pairs=[];
  for (const [key,rows] of forward) {
    const hub=ctx.stops.get(key);
    for (const stop of ctx.nearby(hub,450)) {
      const connections=backward.get(stop.key);
      if (!connections) continue;
      for (const a of rows) for (const b of connections) {
        if (a.ride.title===b.ride.title || a.ride.from.key===b.ride.to.key ||
            starts.has(b.ride.from.key) || ends.has(a.ride.to.key)) continue;
        pairs.push({rides:[a.ride,b.ride],start:a.walk,finish:b.walk,
          score:a.score+b.score+stop.distance/75});
      }
    }
  }
  function shortlist(rows,count,perGroup) {
    const groups=new Map(), result=[],repeats=[];
    const lines=new Set();
    for (const row of rows.sort(order)) {
      const group=row.rides.map(r=>r.mode).join('-');
      const key=row.rides.map(r=>r.title).join('/');
      if (lines.has(key)) {
        repeats.push(row);
        continue;
      }
      lines.add(key);
      const total=groups.get(group) ?? 0;
      if (total>=perGroup) continue;
      groups.set(group,total+1);
      result.push(row);
      if (result.length===count) break;
    }
    return result.concat(repeats.slice(0,count-result.length));
  }
  return [...shortlist(direct,36,16),...shortlist(pairs,42,6)];
}

export function busTrips(ride,index,date) {
  const {pattern:{bus},i,j}=ride, trips=[];
  for (const {offset,services} of serviceDays(index,date)) for (const service of services) {
    for (const start of bus.starts[service] ?? []) {
      const base=offset*DAY+start*1000;
      const depart=base+(bus.offsets[i]+10)*1000,arrive=base+bus.offsets[j]*1000;
      if (arrive>depart) trips.push({depart,arrive,serviceOffset:offset});
    }
  }
  return trips;
}

async function times(ride,ctx) {
  const {mode,from,to,pattern}=ride;
  const {date,lines,index,metro,trams}=ctx;
  const a={id:from.code}, b={id:to.code};
  if (mode==='eshot') return busTrips(ride,index,date);
  if (mode==='metro') return metro.departures(a,b,date);
  if (mode==='tramvay') {
    const plan=planTram(trams.get(pattern.tram),a.id,b.id,date);
    return plan && !plan.change ? plan.trips : [];
  }
  const scheduled=ctx.when && ctx.when.kind!=='now';
  if (mode==='izban') {
    const rows=await timetable(a,b);
    // The endpoint has no calendar date. Do not repeat today's rows on a planned day.
    return scheduled ? rows.map(r=>({depart:r.start,arrive:r.start+r.duration})) : dailySchedule(rows);
  }
  const trips=await sailingTimes(a,b,lines.izdeniz.stations,date,undefined,
    scheduled ? ()=>ctx.missing.add(modes.izdeniz) : undefined);
  if (scheduled) return trips;
  if (ctx.at>DAY-180*minute && !ctx.signal.aborted) {
    const tomorrow=shiftDay(date,1);
    const next=await sailingTimes(a,b,lines.izdeniz.stations,tomorrow).catch(()=>{
      ctx.missing.add(modes.izdeniz);
      return [];
    });
    for (const t of next) trips.push({...t,depart:t.depart+DAY,arrive:t.arrive+DAY});
  }
  return trips;
}

function timedRide(ride,{depart,arrive,ids,car}) {
  return {...ride,depart,arrive,ids,car};
}

// Search backwards from the destination. A late first ride is useful only if
// the onward boarding, transfer walk and final walk all fit the time budget.
function latestConnection(candidate,schedules,when,foot,car) {
  const {start,finish,transfer=emptyWalk,rides:[first,second]}=candidate;
  const last=when.kind==='last';
  const cutoff=last ? Infinity : when.at-finish.seconds*1000;
  const earliest=Math.max(when.earliest,last ? -DAY : when.at-DAY);
  const usable=t=>Number.isFinite(t.depart) && Number.isFinite(t.arrive) &&
    t.arrive>t.depart && t.arrive<=cutoff;
  const firstTrips=[];
  for (const trip of schedules.get(first.key) ?? []) {
    if (!usable(trip)) continue;
    // GTFS 24:xx belongs to the previous service day, unlike 00:xx on a new day.
    if (last && (trip.serviceOffset ?? Math.floor(trip.depart/DAY))!==0) continue;
    const leave=Math.floor((trip.depart-(trip.car ? car : foot).ready)/1000)*1000;
    if (leave>=earliest) firstTrips.push({trip,leave});
  }
  firstTrips.sort((a,b)=>b.leave-a.leave || a.trip.arrive-b.trip.arrive);
  const connections=second ? (schedules.get(second.key) ?? []).filter(usable)
    .sort((a,b)=>a.depart-b.depart) : [];
  if (second && !connections.length) return null;
  function onward(ready) {
    let low=0,high=connections.length;
    while (low<high) {
      const mid=(low+high)>>>1;
      if (connections[mid].depart<ready) low=mid+1;
      else high=mid;
    }
    let best;
    for (let i=low;i<connections.length;i++) {
      const t=connections[i];
      if (t.depart>ready+maxWait || (best && t.depart>=best.arrive)) break;
      if (t.depart>=ready+accessMinutes(second.mode,t.car)*minute &&
          (!best || t.arrive<best.arrive)) best=t;
    }
    return best;
  }
  let best=null;
  for (const {trip,leave} of firstTrips) {
    const next=second && onward(trip.arrive+transfer.seconds*1000);
    if (second && !next) continue;
    const arrival=(next || trip).arrive+finish.seconds*1000;
    const rides=[timedRide(first,trip)];
    if (next) rides.push(timedRide(second,next));
    const result={rides,at:leave,arrival};
    if (!best || (leave===best.at && arrival<best.arrival)) {
      best={...result,latest:true,start,finish,transfer,walk:start.distance+transfer.distance+finish.distance};
    } else if (leave<best.at && trip.depart<best.rides[0].depart) {
      best.previous=result;
      break;
    }
  }
  return best;
}

export function connect(candidate,schedules,at,origin={},when) {
  const {start,finish,transfer=emptyWalk}=candidate;
  const [first,second]=candidate.rides;
  const approach=start.duration==null ? {duration:start.seconds,originGap:0,stopGap:0} : start;
  const reverse=when?.kind==='arrive' || when?.kind==='last';
  const base=reverse ? 0 : at;
  const foot=firstBoarding(first.mode,approach,origin,base);
  if (foot.status==='unknown') return null;
  const car=first.mode==='izdeniz' ? firstBoarding(first.mode,approach,origin,base,true) : foot;
  if (reverse) return latestConnection(candidate,schedules,when,foot,car);
  const choices=(schedules.get(first.key) ?? []).filter(t=>
    t.depart>=(t.car ? car : foot).ready && t.depart<=foot.latest && t.arrive>t.depart && Number.isFinite(t.arrive)
  ).sort((a,b)=>a.arrive-b.arrive);
  if (!choices.length) return null;
  let inbound=choices[0],outbound;
  if (second) {
    // The earliest arrival may wait too long. For each onward departure find
    // the first arrival inside its waiting window, then check the boarding margin.
    for (const trip of schedules.get(second.key) ?? []) {
      if (!(trip.arrive>trip.depart) || !Number.isFinite(trip.arrive) ||
          (outbound && trip.arrive>=outbound.arrive)) continue;
      const cutoff=trip.depart-transfer.seconds*1000;
      const match=choices.find(t=>t.arrive>=cutoff-maxWait);
      if (!match || match.arrive>cutoff-accessMinutes(second.mode,trip.car)*minute) continue;
      inbound=match;
      outbound=trip;
    }
    if (!outbound) return null;
  }
  const rides=[timedRide(first,inbound)];
  if (second) rides.push(timedRide(second,outbound));
  const arrival=rides.at(-1).arrive+finish.seconds*1000;
  return {rides,start,finish,transfer,arrival,at,walk:start.distance+finish.distance+transfer.distance};
}

export function ranked(plans,preference) {
  const cost=p=>preference==='walk' ? p.walk : preference==='changes' ? p.rides.length : 0;
  const seen=new Set();
  return plans.slice().sort((a,b)=>cost(a)-cost(b) || (a.latest ? b.at-a.at : 0) ||
    a.arrival-b.arrival || a.walk-b.walk)
    .filter(plan=>{
      const key=plan.rides.map(r=>r.title).join('/');
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

export function visiblePlans(plans,preference,selected) {
  const list=ranked(plans,preference);
  if (selected && plans.includes(selected) && !list.slice(0,5).includes(selected)) {
    const key=plan=>plan.rides.map(r=>r.title).join('/');
    const same=list.findIndex(plan=>key(plan)===key(selected));
    list.splice(same,1);
    list.splice(4,0,selected);
  }
  return list.slice(0,5);
}

export async function journeys(origin,destination,ctx) {
  const {signal,progress}=ctx;
  progress('Duraklara yürüyüş yolları aranıyor…');
  const starts=await access(origin,false,ctx);
  const ends=await access(destination,true,ctx);
  if (!starts.size || !ends.size) throw Error('Yaya bağlantısı bulunamadı. Yakındaki bir durak veya yol noktasını seçin.');
  signal.throwIfAborted();
  progress('Aktarmalar kontrol ediliyor…');
  const rows=candidates(ctx,starts,ends);
  const groups=new Map();
  for (const row of rows) {
    const [a,b]=row.rides;
    if (!b || a.to.key===b.from.key) row.transfer=emptyWalk;
    else {
      if (!groups.has(a.to)) groups.set(a.to,[]);
      groups.get(a.to).push(row);
    }
  }
  for (const [stop,items] of groups) {
    signal.throwIfAborted();
    const targets=[...new Set(items.map(r=>r.rides[1].from.key))];
    const results=await ctx.compare({...stop,transfer:true},targets,signal);
    for (const row of items) {
      const walk=walkLeg(results.find(r=>r.code===row.rides[1].from.key));
      if (walk && walk.seconds<=transferSeconds) row.transfer=walk;
    }
  }
  function fallback() {
    if (!ctx.fallback || !['now','depart'].includes(ctx.when?.kind) ||
        ['metro','eshot','tramvay'].some(mode=>ctx.missing.has(modes[mode]))) return [];
    signal.throwIfAborted();
    progress('Yerel tarifelerde iki aktarmaya kadar bağlantı aranıyor…');
    return ctx.fallback(origin,starts,ends,ctx);
  }
  return scheduleOptions(rows.filter(r=>r.transfer),origin,ctx,fallback);
}

export async function scheduleOptions(options,origin,ctx,onEmpty) {
  const {signal,progress}=ctx;
  const unique=new Map();
  for (const option of options) for (const ride of option.rides) unique.set(ride.key,ride);
  progress('Kalkış ve varış saatleri karşılaştırılıyor…');
  const schedules=new Map();
  const remote=[];
  for (const ride of unique.values()) {
    if (['izban','izdeniz'].includes(ride.mode)) remote.push(ride);
    else schedules.set(ride.key,await times(ride,ctx));
  }
  // Only advance past the first batch on request. Reuse local calculations
  // and the preceding batches for the same search and departure time.
  const results=[];
  let pending=options;
  function collect() {
    signal.throwIfAborted();
    pending=pending.filter(row=>{
      if (!row.rides.every(ride=>schedules.has(ride.key))) return true;
      const plan=connect(row,schedules,ctx.at,origin,ctx.when);
      if (plan) results.push(plan);
      return false;
    });
    // Never start the extra rounds while a municipal batch remains unchecked.
    if (onEmpty && !remote.length && !results.length) return onEmpty();
    return results.slice();
  }
  const local=collect();
  if (!remote.length) return local;
  if (local.length) ctx.onLocal?.(local);
  async function next() {
    signal.throwIfAborted();
    await loadBatch(remote.splice(0,12),schedules,ctx);
    ctx.onMore?.(remote.length ? next : null);
    return collect();
  }
  return next();
}

async function loadBatch(batch,schedules,ctx) {
  const {signal,missing}=ctx;
  const queue=batch.slice();
  let expired=false,timer;
  async function run() {
    while (!expired && queue.length) {
      signal.throwIfAborted();
      const ride=queue.shift();
      try {
        const trips=await times(ride,ctx);
        if (!expired) schedules.set(ride.key,trips);
      } catch { if (!expired) missing.add(modes[ride.mode]); }
    }
  }
  const deadline=new Promise(resolve=>{
    timer=setTimeout(()=>{
      expired=true;
      for (const ride of batch) if (!schedules.has(ride.key)) missing.add(modes[ride.mode]);
      resolve();
    },8500);
  });
  try { await Promise.race([Promise.all([run(),run(),run()]),deadline]); }
  finally { clearTimeout(timer); }
  signal.throwIfAborted();
}
