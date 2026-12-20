// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.

// The shared FOSSGIS server is for occasional development tests only.
export function localHost(host) {
  return ['localhost','127.0.0.1','[::1]'].includes(host) ||
    /^(?:10\.\d{1,3}|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}$/.test(host);
}

const valid = value => Number.isFinite(value) && value >= 0;
const snapped = point => valid(point?.distance) && point.distance <= 40;
const pair = p => p.lng.toFixed(6)+','+p.lat.toFixed(6);

export function walkingLabel({distance,duration}) {
  const time = duration < 60 ? Math.round(duration)+' sn' : Math.round(duration/60)+' dk';
  return '≈ '+time+' · '+Math.round(distance)+' m';
}

export function rankWalks(stops,data) {
  const distances = data?.distances?.[0], durations = data?.durations?.[0];
  if (data?.code !== 'Ok' || !snapped(data.sources?.[0]) ||
      distances?.length !== stops.length || durations?.length !== stops.length ||
      data.destinations?.length !== stops.length) throw Error('Invalid walking matrix');
  const results = [];
  stops.forEach(({code},i) => {
    const distance = distances[i], duration = durations[i];
    if (snapped(data.destinations[i]) && valid(distance) && valid(duration)) {
      results.push({code,distance,duration});
    }
  });
  return results.sort((a,b) => a.duration-b.duration || a.distance-b.distance);
}

export function walkingRoute(data) {
  const route = data?.routes?.[0], points = route?.geometry?.coordinates;
  if (data?.code !== 'Ok' || !valid(route?.distance) || !valid(route.duration) ||
      data.waypoints?.length !== 2 || !data.waypoints.every(snapped) ||
      route.geometry?.type !== 'LineString' || !Array.isArray(points) || points.length < 2 ||
      !points.every(p => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]) &&
        p[0]>26 && p[0]<29 && p[1]>37 && p[1]<40)) throw Error('Invalid walking route');
  return {distance:route.distance,duration:route.duration,points:points.map(([lng,lat]) => [lat,lng])};
}

function delay(ms,signal) {
  return new Promise((resolve,reject) => {
    const abort = () => { clearTimeout(timer); reject(signal.reason); };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort',abort);
      resolve();
    },ms);
    signal.addEventListener('abort',abort,{once:true});
  });
}

export function walkingService(host,request = fetch) {
  let available = 0;
  async function read(type,points,options,signal) {
    if (!localHost(host)) throw Error('Local testing only');
    signal.throwIfAborted();
    while (available > Date.now()) {
      await delay(available-Date.now(),signal);
      signal.throwIfAborted();
    }
    available = Date.now()+1100;
    const url = 'https://routing.openstreetmap.de/routed-foot/'+type+'/v1/foot/'+points.map(pair).join(';');
    const res = await request(url+'?'+options,{signal,cache:'no-store',credentials:'omit'});
    if (res.status === 429) {
      const retry = res.headers.get('Retry-After');
      available = Date.now()+Math.max(60000,Number(retry)*1000 || Date.parse(retry)-Date.now() || 0);
    }
    if (!res.ok) throw Error('Walking service unavailable');
    return res.json();
  }
  return {
    async compare(origin,stops,signal) {
      const candidates = stops.slice(0,5);
      const targets = candidates.map((_,i) => i+1).join(';');
      const data = await read('table',[origin,...candidates],
        'sources=0&destinations='+targets+'&annotations=distance,duration',signal);
      return rankWalks(candidates,data);
    },
    async route(origin,stop,signal) {
      const data = await read('route',[origin,stop],'overview=full&geometries=geojson',signal);
      return walkingRoute(data);
    }
  };
}
