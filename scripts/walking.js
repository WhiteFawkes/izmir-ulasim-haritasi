// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.

export function walkingLabel({distance,duration}) {
  if (distance < 1) return 'Aynı yol noktası';
  const time = duration < 60 ? Math.ceil(duration)+' sn' : Math.round(duration/60)+' dk';
  return '≈ '+time+' · '+Math.round(distance)+' m';
}

export const accessWarning='Basamaksız erişim doğrulanamadı. Eğim, kaldırım, asansör ve istasyon içi geçişler bilinmiyor.';

// Shared by Nearby and the planner for the current page only.
let avoidStairs=false;
export function walkingService(toggle,onChange) {
  toggle.onclick=()=>{
    avoidStairs=!avoidStairs;
    for (const button of document.querySelectorAll('.stairs-toggle')) {
      button.setAttribute('aria-pressed',String(avoidStairs));
    }
    onChange();
  };
  let worker;
  function close() {
    worker?.terminate();
    worker = null;
  }
  function compare({lat,lng,nodeId,key,reverse,transfer},codes,signal) {
    return new Promise((resolve,reject) => {
      signal.throwIfAborted();
      worker ??= new Worker(new URL('./walking-worker.js?v=16',import.meta.url),{type:'module'});
      function finish(routes) {
        signal.removeEventListener('abort',abort);
        worker.onmessage = worker.onerror = worker.onmessageerror = null;
        if (routes) resolve(routes);
        else {
          close();
          reject(signal.reason ?? Error('Walking network unavailable'));
        }
      }
      const abort = () => finish(null);
      signal.addEventListener('abort',abort,{once:true});
      worker.onerror = worker.onmessageerror = abort;
      worker.onmessage = event => finish(event.data.routes);
      worker.postMessage({origin:{lat,lng,nodeId,key,reverse,transfer,avoidStairs},codes});
    });
  }
  return {compare,close,get avoidStairs() { return avoidStairs; }};
}
