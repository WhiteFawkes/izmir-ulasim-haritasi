// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { planBus } from './eshot.js';
import { planTram } from './tramvay.js?v=9';
import { today, nowMs } from './clock.js';
import { scheduleAvailable, invalidFeed } from './reliability.js?v=9';

export const storageKey='izmir-ulasim.favorites.v1';
export const routeKey=route=>[route.mode,route.line,route.from,route.to].join('/');
const fixedModes=new Set(['izban','metro','izdeniz']);
const stopId=id=>Number.isSafeInteger(id) && id>0;

export function readRoutes(raw) {
  const routes=new Map();
  let items;
  try { items=JSON.parse(raw); } catch { return []; }
  if (!Array.isArray(items)) return [];
  for (const item of items) {
    if (!item || typeof item.line!=='string') continue;
    const {mode,line,from,to,origin,destination,service,alias}=item;
    const validLine=mode==='eshot' ? /^\d{1,6}$/.test(line) :
      mode==='tramvay' ? /^[A-Z_]{1,32}$/.test(line) : fixedModes.has(mode) && line==='';
    if (!validLine || !stopId(from) || !stopId(to) || from===to ||
        ![origin,destination,service].every(s=>typeof s==='string' && s.trim() && s.length<=200)) continue;
    const route={mode,line,from,to,origin,destination,service,alias:typeof alias==='string' ? alias.trim().slice(0,40) : ''};
    routes.set(routeKey(route),route);
  }
  return [...routes.values()];
}

// Store physical platform IDs. The route picker's logical IDs may merge opposite bus stops.
export function currentRoute({mode,from,to,tram,tramPlan,busPlan,lines}) {
  if (!from || !to || from.id===to.id) return null;
  if (mode==='eshot') {
    if (!busPlan) return null;
    from=busPlan.pattern.stops[busPlan.board].station;
    to=busPlan.pattern.stops[busPlan.exit].station;
  }
  if (mode==='tramvay' && !tramPlan) return null;
  const line=mode==='eshot' ? String(busPlan.number) : mode==='tramvay' ? tram : '';
  const service=mode==='eshot' ? 'ESHOT '+line : lines[mode].title;
  return {mode,line,from:from.id,to:to.id,origin:from.name,destination:to.name,service,alias:''};
}

export function resolveRoute(route,ctx,date=today()) {
  const {mode,from,to}=route;
  const line=mode==='tramvay' ? ctx.trams?.get(route.line) : ctx.lines[mode];
  if (!line?.stations) return null;
  if (mode==='eshot') {
    if (String(line.number)!==route.line) return null;
    for (const {stops} of line.patterns) {
      const first=stops.find(s=>s.id===from), last=stops.find(s=>s.id===to);
      if (!first || !last) continue;
      const plan=planBus(line,first.key,last.key,date);
      if (plan && plan.pattern.stops[plan.board].id===from && plan.pattern.stops[plan.exit].id===to) {
        return {line,selection:[first.key,last.key].map(String),trips:plan.trips};
      }
    }
    return null;
  }
  if (![from,to].every(id=>line.stations.some(s=>s.id===id))) return null;
  const selection=[String(from),String(to)];
  if (mode==='tramvay') {
    const plan=planTram(line,from,to,date);
    return plan ? {line,selection,trips:plan.trips} : null;
  }
  return {line,selection};
}

export async function nextDeparture(route,resolved,ctx,date=today(),at=nowMs()) {
  if (!scheduleAvailable(route.mode,ctx,date)) throw Error(invalidFeed);
  if (resolved.trips) return resolved.trips.find(t=>t.depart>=at)?.depart;
  const {departures}=await import('./near-departures.js?v=18');
  const rows=await departures({mode:route.mode,code:route.from},ctx,at,date,{to:route.to});
  return rows[0]?.depart;
}
