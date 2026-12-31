// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { DAY } from './clock.js';
import { accessMinutes,firstBoarding,maxWait,minute } from './advice.js?v=13';
import { serviceDays } from './rail.js';
import { walkLeg } from './journeys.js?v=18';
import { transferSeconds } from './walking-limits.js';

const same={seconds:0,distance:0,points:[]};
function append(map,key,value) {
  if (!map.has(key)) map.set(key,[]);
  map.get(key).push(value);
}

// Each pattern has identical stop offsets for all of its runs. In particular
// Metro short turns never inherit stops from a longer pattern.
export function buildNetwork({stops,buses,index,metro,trams},edges) {
  const boards=new Map(),exits=new Map(),out=new Map(),incoming=new Map();
  for (const [from,neighbors] of Object.entries(edges)) {
    out.set(from,neighbors);
    for (const [to] of neighbors) append(incoming,to,from);
  }
  function add(mode,title,codes,arrivals,departures,starts,feed,extra) {
    const path=codes.map(code=>stops.get(mode+'/'+code));
    if (!path.every(Boolean)) return;
    const pattern={mode,title,path,...extra};
    const route={pattern,arrivals,departures,starts,feed,buffer:accessMinutes(mode)*minute};
    path.forEach(({key},i)=>{
      if (i<path.length-1) append(boards,key,{route,i});
      if (i) append(exits,key,{route,i});
    });
  }
  for (const bus of index ? buses ?? [] : []) {
    add('eshot','ESHOT '+bus.number,bus.codes,bus.offsets,bus.offsets.map(s=>s+10),bus.starts,index,{bus});
  }
  for (const [tram,line] of trams ?? []) for (const p of line.patterns) {
    add('tramvay',line.title,p.stops.map(s=>s.station.id),p.offsets,p.offsets,p.starts,line,{tram});
  }
  const metroFeed=metro?.feed;
  if (!metroFeed) return {boards,exits,out,incoming};
  const starts=metroFeed.patterns.map(()=>({}));
  for (const [service,p,time] of metroFeed.trips) (starts[p][service]??=[]).push(time);
  metroFeed.patterns.forEach((rows,i)=>add('metro','Metro',rows.map(r=>r[0]),rows.map(r=>r[1]),
    rows.map(r=>r[2]),starts[i],metroFeed,{}));
  return {boards,exits,out,incoming};
}

function timetable(date) {
  const days=new Map(),runs=new Map();
  return route=>{
    if (runs.has(route)) return runs.get(route);
    const {feed,starts}=route;
    if (!days.has(feed)) {
      const window=[...serviceDays(feed,date)];
      // An uncovered date must never borrow a subsequent day's departures.
      days.set(feed,window[1].services.size ? window : window.slice(0,1));
    }
    const times=[];
    for (const {services,offset} of days.get(feed)) for (const service of services) {
      for (const t of starts[service] ?? []) times.push(offset*DAY+t*1000);
    }
    times.sort((a,b)=>a-b);
    runs.set(route,times);
    return times;
  };
}

// Restrict later rounds to patterns which can still reach the destination.
// This is a topology filter only. The forward scan verifies every footpath.
function targets({exits,incoming},ends) {
  const final=new Map(),middle=new Map();
  function mark(map,key) {
    for (const {route,i} of exits.get(key) ?? []) {
      if (!map.has(route)) map.set(route,new Set());
      map.get(route).add(i);
    }
  }
  for (const key of ends.keys()) mark(final,key);
  const seen=new Set();
  for (const [route,indices] of final) {
    const last=Math.max(...indices);
    for (let i=0;i<last;i++) {
      const key=route.pattern.path[i].key;
      if (seen.has(key)) continue;
      seen.add(key);
      mark(middle,key);
      for (const from of incoming.get(key) ?? []) mark(middle,from);
    }
  }
  return {final,middle};
}

function lowerBound(times,time) {
  let lo=0,hi=times.length;
  while (lo<hi) {
    const mid=(lo+hi)>>>1;
    if (times[mid]<time) lo=mid+1;
    else hi=mid;
  }
  return lo;
}

// RAPTOR variant with a hard maximum wait. An earlier run cannot dominate
// a later run if its transfer window closes before the next departure.
function scan(network,previous,allowed,runs,origin,ctx) {
  const marked=new Map(),reached=new Map();
  function mark(key,walk,labels) {
    for (const {route,i} of network.boards.get(key) ?? []) {
      if (allowed && !allowed.has(route)) continue;
      if (!marked.has(route)) marked.set(route,new Map());
      append(marked.get(route),i,{walk,labels});
    }
  }
  for (const [key,labels] of previous) {
    if (!allowed) {
      mark(key,labels,null);
      continue;
    }
    mark(key,same,labels);
    for (const [to,seconds,distance,alt,meters] of network.out.get(key) ?? []) {
      if (ctx.avoidStairs && alt===null) continue;
      const walk=ctx.avoidStairs && alt!==undefined ? {seconds:alt,distance:meters} : {seconds,distance};
      mark(to,walk,labels);
    }
  }
  for (const [route,entries] of marked) {
    ctx.signal.throwIfAborted();
    const {pattern,arrivals,departures,buffer}=route;
    const {path,title,mode}=pattern,times=runs(route);
    const active=new Map();
    const indices=allowed?.get(route);
    const last=indices ? Math.max(...indices) : path.length-1;
    function board(i,walk,prior) {
      let ready,latest;
      if (prior) {
        if (prior.pattern.title===title || prior.parent?.pattern.title===title) return;
        const arrival=prior.arrive+walk.seconds*1000;
        ready=arrival+buffer;
        latest=arrival+maxWait;
      } else {
        const approach=walk.duration==null ? {duration:walk.seconds,originGap:0,stopGap:0} : walk;
        const window=firstBoarding(mode,approach,origin,ctx.at);
        if (window.status==='unknown') return;
        ({ready,latest}=window);
      }
      const offset=departures[i]*1000;
      const distance=(prior?.distance ?? 0)+walk.distance;
      for (let t=lowerBound(times,ready-offset);t<times.length && times[t]+offset<=latest;t++) {
        const run=times[t];
        if (!active.has(run) || distance<active.get(run).distance) {
          active.set(run,{pattern,i,walk,parent:prior,depart:run+offset,distance});
        }
      }
    }
    for (let j=0;j<=last;j++) {
      if (!indices || indices.has(j)) for (const [run,label] of active) {
        const arrive=run+arrivals[j]*1000;
        if (arrive>label.depart && path[j].key!==path[label.i].key) append(reached,path[j].key,{...label,j,arrive});
      }
      if (j===last) break;
      for (const {walk,labels} of entries.get(j) ?? []) {
        if (!labels) board(j,walk,null);
        else for (const label of labels) board(j,walk,label);
      }
    }
  }
  return reached;
}

function bestArrival(reached,ends) {
  let best;
  for (const [key,finish] of ends) for (const label of reached.get(key) ?? []) {
    const arrival=label.arrive+finish.seconds*1000,walk=label.distance+finish.distance;
    if (!best || arrival<best.arrival || (arrival===best.arrival && walk<best.walk)) {
      best={label,arrival,finish,walk};
    }
  }
  return best;
}

async function reconstruct({label,arrival,finish,walk},ctx) {
  const steps=[];
  for (let p=label;p;p=p.parent) steps.unshift(p);
  const rides=steps.map(({pattern,i,j,depart,arrive})=>({
    pattern,i,j,depart,arrive,mode:pattern.mode,title:pattern.title,from:pattern.path[i],to:pattern.path[j]
  }));
  const transfers=[];
  for (let i=1;i<rides.length;i++) {
    const from=rides[i-1].to,to=rides[i].from;
    if (from.key===to.key) {
      transfers.push(same);
      continue;
    }
    ctx.signal.throwIfAborted();
    const [route]=await ctx.compare({...from,transfer:true},[to.key],ctx.signal);
    const leg=walkLeg(route),expected=steps[i].walk;
    if (!leg || leg.code!==to.key || leg.seconds>transferSeconds || leg.seconds!==expected.seconds ||
        leg.distance!==expected.distance || (ctx.avoidStairs && leg.steps)) return [];
    transfers.push(leg);
  }
  ctx.signal.throwIfAborted();
  return [{at:ctx.at,arrival,walk,rides,start:steps[0].walk,finish,transfers}];
}

export function pilot(network) {
  return async (origin,starts,ends,ctx)=>{
    ctx.signal.throwIfAborted();
    const runs=timetable(ctx.date);
    const first=scan(network,starts,null,runs,origin,ctx);
    const direct=bestArrival(first,ends);
    if (direct) return reconstruct(direct,ctx);
    if (!first.size) return [];
    const {final,middle}=targets(network,ends);
    for (const [route,indices] of final) {
      if (!middle.has(route)) middle.set(route,new Set());
      for (const i of indices) middle.get(route).add(i);
    }
    const second=scan(network,first,middle,runs,origin,ctx);
    const one=bestArrival(second,ends);
    if (one) return reconstruct(one,ctx);
    const third=scan(network,second,final,runs,origin,ctx);
    const two=bestArrival(third,ends);
    return two ? reconstruct(two,ctx) : [];
  };
}

export async function loadPilot(ctx) {
  const {signal}=ctx;
  const response=await fetch(new URL('../data/transfers.bin?v=17',import.meta.url),{signal});
  if (!response.ok) throw Error('Missing transfers');
  const stream=response.body.pipeThrough(new DecompressionStream('gzip'));
  const edges=await new Response(stream).json();
  signal.throwIfAborted();
  return pilot(buildNetwork(ctx,edges));
}
