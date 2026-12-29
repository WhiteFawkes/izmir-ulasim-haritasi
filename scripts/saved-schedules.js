// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { today } from './clock.js';
import { sharedRequests } from './requests.js';

const root=new URL('../',import.meta.url);
const store='izmir-ulasim:'+root.pathname+':schedules-v1';
const savedKey=(provider,key,date)=>new URL('timetables/'+date+'/'+provider+'/'+encodeURIComponent(key),root).href;
const limit=80;
export const offline=()=>globalThis.navigator?.onLine===false;

// Only timetable readers use this store. Never persist fleet or stop reports.
async function saveSchedule(storage,url,value) {
  const cache=await storage.open(store);
  await cache.put(url,Response.json(value));
  const keys=await cache.keys();
  const day=new URL('timetables/'+today()+'/',root).href;
  const old=keys.filter(k=>!k.url.startsWith(day));
  const current=keys.filter(k=>k.url.startsWith(day));
  await Promise.all([...old,...current.slice(0,-limit)].map(k=>cache.delete(k)));
}

export function scheduleReader(provider,read,ttl,capacity) {
  const online=sharedRequests(async dated=>{
    const date=dated.slice(0,10),key=dated.slice(11);
    const result=await read(key);
    if (date===today() && (Array.isArray(result) || Array.isArray(result?.seferler))) {
      try { await saveSchedule(globalThis.caches,savedKey(provider,key,date),result); }
      catch { /* A full or disabled browser cache must not hide a valid timetable. */ }
    }
    return result;
  },ttl,capacity);
  return async (key,refresh=false)=>{
    const date=today();
    if (!offline()) {
      try { return await online(date+'|'+key,refresh); }
      catch (error) {
        // A Wi-Fi connection does not guarantee the internet is reachable.
        if (!['TypeError','TimeoutError'].includes(error.name)) throw error;
      }
    }
    const cache=await globalThis.caches?.open(store);
    const saved=await cache?.match(savedKey(provider,key,date));
    if (!saved || date!==today()) throw Error('Bugün için kayıtlı tarife yok.');
    if (!offline()) globalThis.dispatchEvent?.(new Event('saved-timetable'));
    return saved.json();
  };
}
