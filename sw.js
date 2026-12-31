// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
importScripts('./offline-files.js');

const {core,variants,revision}=self.offlineFiles;
const scope=self.registration.scope;
const prefix='izmir-ulasim:'+new URL(scope).pathname+':app:';
const version=prefix+revision+':';
const shell=version+'shell';
const paths=new Set([...core,...variants.map(pair=>pair[typeof DecompressionStream==='function' ? 1 : 0])]);
const url=path=>new URL(path,scope).href;

// Do not replace a working release until the entire new shell has downloaded.
// Open windows finish with the version that loaded their modules.
self.addEventListener('install',event=>{
  event.waitUntil((async()=>{
    const cache=await caches.open(shell);
    await cache.addAll([...paths].map(path=>new Request(url(path),{cache:'reload'})));
  })());
});

self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    const keys=await caches.keys();
    await Promise.all(keys.filter(key=>key.startsWith(prefix) && !key.startsWith(version)).map(key=>caches.delete(key)));
    await self.clients.claim();
  })());
});

function optional(path) {
  if (path==='data/transfers.bin') return ['transfers',1];
  if (/^data\/eshot\/\d+\.json$/.test(path)) return ['lines',40];
  if (/^data\/(roads\/\d+-\d+\.json|packed\/\d+-\d+\.bin)$/.test(path)) return ['roads',64];
  if (/^data\/walking\/-?\d+_-?\d+\.[a-f0-9]+\.bin$/.test(path)) return ['walks',16];
}

async function remember(cache,key,response,limit) {
  await cache.put(key,response);
  const keys=await cache.keys();
  for (const old of keys.slice(0,Math.max(0,keys.length-limit))) await cache.delete(old);
}

self.addEventListener('fetch',event=>{
  const request=event.request;
  if (request.method!=='GET' || !request.url.startsWith(scope) || request.headers.has('range')) return;
  const relative=request.url.slice(scope.length).split('?')[0];
  const path=relative || 'index.html';
  const group=optional(path);
  if (!paths.has(path) && !group) return;
  const key=url(path), name=paths.has(path) ? shell : version+group[0];
  const result=(async()=>{
    const cache=await caches.open(name).catch(()=>null);
    const hit=await cache?.match(key).catch(()=>null);
    if (hit) return {response:hit};
    const response=await fetch(request);
    if (cache && name!==shell && !response.redirected && response.status===200) {
      return {response,saving:remember(cache,key,response.clone(),group[1]).catch(()=>{})};
    }
    return {response};
  })();
  event.respondWith(result.then(value=>value.response));
  event.waitUntil(result.then(value=>value.saving).catch(()=>{}));
});
