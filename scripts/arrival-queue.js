// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { fetchArrivals } from './stop-board.js?v=6';

// Keep only one lookup in flight. A newly opened card gets the next slot.
export function arrivalQueue(request,display) {
  const cache = new Map();
  let codes = [], timer, current, pendingCode;
  function cancel() {
    clearTimeout(timer);
    current?.abort();
    current = null;
  }
  async function run() {
    if (current || !codes.length) return;
    clearTimeout(timer);
    const code = codes.find(id => !(cache.get(id)?.until > Date.now()));
    if (code === undefined) {
      timer = setTimeout(run,Math.max(0,Math.min(...codes.map(id => cache.get(id).until))-Date.now()));
      return;
    }
    pendingCode=code;
    const controller = current = new AbortController();
    const timeout = setTimeout(() => controller.abort(),24000);
    let rows;
    try {
      rows = await fetchArrivals(code,controller.signal,request);
    } catch {
      rows = null;
    } finally {
      clearTimeout(timeout);
    }
    if (controller !== current) return;
    current = null;
    const time = Date.now();
    const entry = {rows,time,until:time+(rows ? 30000 : 60000)};
    cache.set(code,entry);
    for (const [id,value] of cache) if (value.until<=time) cache.delete(id);
    if (codes.includes(code)) display(code,entry);
    run();
  }
  return {
    watch(list) {
      codes = [...new Set(list)];
      if (current && !codes.includes(pendingCode)) cancel();
      for (const code of codes) {
        const entry = cache.get(code);
        if (entry?.until > Date.now()) display(code,entry);
      }
      run();
    },
    stop(clear = false) {
      cancel();
      codes = [];
      if (clear) cache.clear();
    }
  };
}
