// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
// Keep concurrent readers on one promise. Only successful responses get a TTL.
export function sharedRequests(read, ttl = 0, capacity = 64) {
  const pending = new Map(), cache = new Map();
  return function request(key,refresh = false) {
    if (pending.has(key)) return pending.get(key);
    const last = cache.get(key);
    if (!refresh && last && last.until > Date.now()) return Promise.resolve(last.value);
    cache.delete(key);
    const task = read(key).then(value => {
      if (ttl > 0) {
        if (cache.size >= capacity) cache.delete(cache.keys().next().value);
        cache.set(key,{value,until:Date.now()+ttl});
      }
      return value;
    }).finally(()=>pending.delete(key));
    pending.set(key,task);
    return task;
  };
}

