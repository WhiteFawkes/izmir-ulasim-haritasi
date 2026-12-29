// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { walkingSpeed, transferSeconds, maxConnectionGap } from './walking-limits.js';
// Access allowances are planning assumptions, not measured station times.
const margins = {izban:3,metro:2,tramvay:1,izdeniz:3,eshot:1};
export const minute=60000;
export const maxWait=90*minute;
export function accessMinutes(mode,car=false) {
  return mode==='izdeniz' && car ? 5 : margins[mode];
}

export function clockLabel(ms) {
  const hour=Math.floor(ms/3600000)%24, minuteOfHour=Math.floor(ms/minute)%60;
  return (ms>=86400000 ? 'Yarın ' : '')+String(hour).padStart(2,'0')+':'+String(minuteOfHour).padStart(2,'0');
}

export function locationIssue({accuracy,measured},now=Date.now()) {
  if (accuracy==null) return ''; // Explicit map selection.
  if (!Number.isFinite(accuracy) || accuracy<=0 || accuracy>50) return 'Konum hassasiyeti düşük';
  if (!Number.isFinite(measured) || now-measured>5*minute) return 'Konumu yenile';
  return '';
}

export function approachMillis(route,accuracy=0) {
  if (!route || !Number.isFinite(route.duration) || route.duration<0 ||
      !Number.isFinite(route.originGap+route.stopGap) || Math.min(route.originGap,route.stopGap)<0 ||
      Math.max(route.originGap,route.stopGap)>maxConnectionGap) return null;
  return Math.ceil((route.duration+(route.originGap+route.stopGap+accuracy)/walkingSpeed)*1000);
}

// Keep sub-second precision until the departure comparison. GPS uncertainty
// belongs to the first approach only, never to a transfer or the displayed walk.
export function firstBoarding(mode,route,location,at,car=false) {
  const issue=locationIssue(location);
  const buffer=accessMinutes(mode,car);
  const walk=approachMillis(route,location.accuracy ?? 0);
  if (issue || walk===null || !buffer) {
    return {status:'unknown',label:issue || 'Yaya bağlantısı belirsiz'};
  }
  return {ready:at+walk+buffer*minute,latest:at+maxWait,buffer};
}

export function boarding(mode,route,location,times,at,car=false) {
  const window=firstBoarding(mode,route,location,at,car);
  if (window.status==='unknown') return window;
  const {ready,latest,buffer}=window;
  const upcoming=times.filter(t=>Number.isFinite(t) && t>=at && t<=latest);
  if (!upcoming.length) return null;
  const eligible=upcoming.find(t=>t>=ready);
  const spare=upcoming[0]-ready;
  const status=spare<0 ? 'late' : spare<2*minute ? 'tight' : 'likely';
  const label=status==='likely' ? 'Yetişebilirsin' : status==='tight' ? 'Zaman kısıtlı' :
    eligible!=null ? clockLabel(upcoming[0])+' zor · Öneri '+clockLabel(eligible) : 'Yetişmek zor';
  return {status,label,eligible,ready,buffer};
}

// Only candidates verified for the same destination and direction are passed in.
export function rankOptions(options) {
  return options.filter(o=>Number.isFinite(o.advice?.eligible))
    .sort((a,b)=>a.advice.eligible-b.advice.eligible || a.walk-b.walk || a.key.localeCompare(b.key));
}

export function transferOptions(stops,results) {
  const byKey=new Map(stops.map(s=>[s.key,s]));
  const best=new Map();
  for (const route of results) {
    const stop=byKey.get(route.code);
    if (!stop || !Number.isFinite(route.stopGap+route.duration) || route.stopGap>maxConnectionGap ||
        route.duration<0 || route.duration>transferSeconds || best.get(stop.mode)?.route.duration<=route.duration) continue;
    best.set(stop.mode,{stop,route});
  }
  return [...best.values()].sort((a,b)=>a.route.duration-b.route.duration);
}
