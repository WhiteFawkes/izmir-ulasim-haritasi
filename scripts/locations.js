// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { loadData } from './data.js?v=6';

const titles = {izban:'İZBAN',metro:'Metro',izdeniz:'İZDENİZ',tramvay:'Tramvay',eshot:'ESHOT'};
const rad = Math.PI/180;
const cell = value => Math.floor(value*100);

export function locateDevice() {
  return new Promise((resolve,reject) => {
    if (!window.isSecureContext || !navigator.geolocation) {
      reject(new Error('Konum için HTTPS ve tarayıcı desteği gerekiyor.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(({coords,timestamp}) => {
      resolve({lat:coords.latitude,lng:coords.longitude,accuracy:coords.accuracy,measured:timestamp});
    },error => reject(new Error(error.code === 1 ? 'Konum izni verilmedi.' : 'Konum alınamadı.')),
    {enableHighAccuracy:true,maximumAge:15000,timeout:10000});
  });
}

// A mode owns its stop IDs. Keep platforms from different networks distinct.
export function stopIndex(mode,stations) {
  const grid = new Map(), byCode = new Map();
  for (const {id:code,name,lat,lon} of stations) {
    if (byCode.has(code) || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const stop = {key:mode+'/'+code,mode,code,name,lat,lng:lon};
    const key = cell(lat)*10000+cell(lon);
    if (!grid.has(key)) grid.set(key,[]);
    grid.get(key).push(stop);
    byCode.set(code,stop);
  }
  function within(south,west,north,east) {
    const result = [];
    for (let i=cell(south); i<=cell(north); i++) {
      for (let j=cell(west); j<=cell(east); j++) {
        const bucket = grid.get(i*10000+j);
        if (!bucket) continue;
        for (const s of bucket) {
          if (s.lat>=south && s.lat<=north && s.lng>=west && s.lng<=east) result.push(s);
        }
      }
    }
    return result;
  }
  function nearby({lat,lng},radius) {
    // Conservative bounding box for İzmir, then exact great-circle distance.
    const dy=radius/110000, dx=radius/85000;
    const result = [];
    for (const s of within(lat-dy,lng-dx,lat+dy,lng+dx)) {
      const a = Math.sin((s.lat-lat)*rad/2)**2 +
        Math.cos(lat*rad)*Math.cos(s.lat*rad)*Math.sin((s.lng-lng)*rad/2)**2;
      const distance = 12742000*Math.asin(Math.sqrt(a));
      if (distance <= radius) result.push({...s,distance});
    }
    return result.sort((a,b) => a.distance-b.distance || a.code-b.code);
  }
  return {byCode,within,nearby};
}

export function busLocations(rows) {
  return rows.map(([id,lat,lon]) => ({id,lat,lon}));
}

export function transportLocations(load = loadData) {
  const modes = new Map();
  let pending;
  const hubs = new Map();
  function register(mode,stations) {
    if (mode !== 'eshot') hubs.set(mode,stations);
    const network = stopIndex(mode,stations);
    modes.set(mode,network);
    return network;
  }
  function buses(index) {
    if (pending) return pending;
    pending = load('eshot/locations.json').then(rows => {
      const stations = busLocations(rows);
      for (const s of stations) s.name=index.names[s.id];
      const network = register('eshot',stations);
      const linesByStop = new Map(), numbers = new Set();
      for (const [number,,codes] of index.lines) {
        const label = String(number);
        numbers.add(label);
        for (const code of new Set(codes)) {
          if (!linesByStop.has(code)) linesByStop.set(code,[]);
          linesByStop.get(code).push(label);
        }
      }
      return {...network,linesByStop,numbers};
    }).catch(error => {
      pending = null;
      throw error;
    });
    return pending;
  }
  function connections() {
    return ['izban','metro','izdeniz','tramvay'].map(mode =>
      [titles[mode],hubs.get(mode) ?? []]);
  }
  function nearby(origin,radius,filters = modes.keys()) {
    return [...filters].flatMap(mode=>modes.get(mode)?.nearby(origin,radius) ?? [])
      .sort((a,b)=>a.distance-b.distance || a.key.localeCompare(b.key));
  }
  return {register,buses,connections,nearby};
}

