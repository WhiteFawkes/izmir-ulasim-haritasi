// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { scheduleReader } from './saved-schedules.js';
import { DAY, clockMs } from './clock.js';
import { getTrack, interpolate } from './track.js';

const base = 'https://openapi.izmir.bel.tr/api/izdeniz/';
const request = scheduleReader('izdeniz',fetchJson,120000,128);
// Keep pier selection usable even if the separate route layer is unavailable.
const landings = [
  [1,'Konak',38.4187814,27.1251343],
  [2,'Karşıyaka',38.4552409,27.1201572],
  [3,'Bostanlı',38.4517815,27.0979045],
  [4,'Pasaport',38.428761,27.1323386],
  [5,'Alsancak',38.4389849,27.1407103],
  [6,'Göztepe',38.3996699,27.0834848],
  [7,'Üçkuyular',38.4057914,27.0701896],
  [1019,'Karantina',38.4085888,27.1063153],
  [11,'Urla',38.3639792,26.7720169],
  [12,'Güzelbahçe',38.3798674,26.8935362],
  [13,'Mordoğan',38.5179517,26.6275591]
];

async function fetchJson(path) {
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(base + path, {signal: AbortSignal.timeout(8000), cache:'no-store'});
      if (!response.ok) throw Error('İZDENİZ HTTP ' + response.status);
      return response.status === 204 ? [] : response.json();
    } catch (error) {
      if (attempt || error.name !== 'TypeError') throw error;
    }
  }
}

// Use the actual landing at the end of each OSM route, not the district centroid.
export function piers(features = [], remote) {
  const ports = new Map(landings.map(([id,name,lat,lon]) => [id,{id,name,lat,lon}]));
  for (const {properties:{fromId,toId}, geometry:{coordinates}} of features) {
    for (const [id,[lon,lat]] of [[fromId,coordinates[0]], [toId,coordinates.at(-1)]]) {
      if (ports.has(id)) Object.assign(ports.get(id), {lat,lon});
    }
  }
  for (const port of remote || []) {
    const id = Number(port.IskeleId);
    if (port.AktifMi === false) ports.delete(id);
    else if (ports.has(id) && port.Adi) ports.get(id).name = port.Adi;
  }
  return [...ports.values()];
}

export async function activePiers(features) {
  const remote = await fetchJson('iskeleler');
  if (!Array.isArray(remote) || !remote.length) throw Error('Invalid pier list');
  return piers(features, remote);
}

function parseTime(value) {
  return typeof value === 'string' && /^(?:[01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(value)
    ? clockMs(value) : null;
}

// The API sends clock times without dates. A backwards time is only a
// midnight crossing if the resulting duration is plausible for this route.
function carRoute(a,b) {
  return (a === 3 && b === 7) || (a === 7 && b === 3);
}

function sailings(data, fromId, toId) {
  if (!Array.isArray(data)) throw Error('Invalid sailing list');
  // Generous sanity limits, not scheduled journey times. The car crossing
  // normally takes 25 minutes. Outer-gulf services need a wider window.
  const outer = [11,12,13].some(id => id === fromId || id === toId);
  const maxMinutes = carRoute(fromId,toId) ? 50 : outer ? 180 : 75;
  const rows = new Map();
  for (const group of data) {
    for (const row of group.seferSatirlari) {
      const start = parseTime(row?.seferSaatleri?.[0]?.KalkisSaati);
      if (start === null) continue;
      const end = parseTime(row.seferSaatleri.at(-1)?.VarisSaati);
      const duration = end === null ? 0 : (end - start + DAY) % DAY;
      const valid = duration > 0 && duration <= maxMinutes * 60000;
      const trip = {start, end:valid ? end : null, row};
      // Duplicate records for the same pair and departure must not create
      // duplicate markers. A cancellation takes precedence over an active row.
      const old = rows.get(start);
      if (!old || row.IptalMi || (!old.row.IptalMi && old.end === null && valid)) {
        rows.set(start,trip);
      }
    }
  }
  return [...rows.values()];
}

function itinerary(entry, ports) {
  return entry.VarisYerleri.map(v => ports.find(p => p.name === v.iskeleAdi.trim())?.id);
}

export async function pierDepartures(id,ports,date,at,read=request,destination) {
  const day = new Date(date+'T12:00:00Z').getUTCDay() || 7;
  const trips=[];
  for (const offset of [0,1]) {
    const weekday=(day-1+offset)%7+1;
    let board;
    try {
      board = await read('iskelesefersaatleri/'+id+'/'+weekday);
      if (!Array.isArray(board?.seferler)) throw Error('Invalid pier board');
    } catch (error) {
      if (trips.length) break;
      throw error;
    }
    const cancelled = new Set();
    const rows = new Map();
    for (const entry of board.seferler) {
      const start=parseTime(entry.KalkisSaati);
      if (start===null || start+offset*DAY<at || !Array.isArray(entry.VarisYerleri)) continue;
      const stops=itinerary(entry,ports);
      if (destination!=null && !stops.includes(destination)) continue;
      const to=destination ?? stops.at(-1);
      const port=ports.find(p=>p.id===to);
      const car=entry.arabaliVapurSeferi ?? carRoute(id,to);
      if (!port || to===id) continue;
      const key = [start,to,car].join('/');
      if (entry.IptalMi) cancelled.add(key);
      else rows.set(key,{to,car,depart:start+offset*DAY,title:port.name+(car ? ' · Arabalı' : '')});
    }
    for (const [key,row] of rows) if (!cancelled.has(key)) trips.push(row);
    // Near midnight the next reachable sailing may be on tomorrow's board.
    if (trips.length && at < DAY-90*60000) break;
  }
  return trips.sort((a,b)=>a.depart-b.depart);
}

export function matchFerries(from, to, ports, board, data, offset = 0) {
  // Several unrelated boats often leave at the same minute. Match the destination too.
  const rows = sailings(data,from.id,to.id);
  // A cancelled departure may be left off the pair timetable entirely.
  for (const entry of board) {
    const start = parseTime(entry.KalkisSaati);
    if (entry.IptalMi && start !== null && itinerary(entry,ports).includes(to.id) &&
        !rows.some(r => r.start === start)) rows.push({start,end:null,row:entry});
  }
  return rows.map(({start, end, row}) => {
    const matches = board.filter(e => parseTime(e.KalkisSaati) === start && itinerary(e, ports).includes(to.id));
    const entry = matches.length === 1 ? matches[0] : null;
    const stops = entry ? itinerary(entry, ports) : [];
    const ids = entry ? [from.id, ...stops.slice(0, stops.indexOf(to.id) + 1)] : [];
    const car = carRoute(from.id,to.id) || entry?.arabaliVapurSeferi === true;
    const cancelled = row.IptalMi === true || matches.some(e=>e.IptalMi === true);
    // An independently confirmed departure is useful even without a valid arrival.
    if (end === null && !entry && !cancelled) return null;
    const reason = String(row.IptalAciklama || '').trim() || String(entry?.IptalAciklama || '').trim();
    const via = ids.slice(1,-1).map(id => ports.find(p => p.id === id)?.name).filter(Boolean);
    return {depart: start + offset, arrive: end === null ? null : end + offset + (end < start ? DAY : 0),
      ids, car, cancelled, reason, via, legs:[]};
  }).filter(Boolean).sort((a,b) => a.depart - b.depart);
}

// The journey planner only needs confirmed times, not vessel positions.
export async function sailingTimes(from,to,ports,date,read=request,onUnconfirmed) {
  const day=new Date(date+'T12:00:00Z').getUTCDay() || 7;
  const {seferler,gunId}=await read('iskelesefersaatleri/'+from.id+'/'+day);
  if (gunId!=null && Number(gunId)!==day) throw Error('Unexpected ferry service day');
  if (!seferler.some(e=>itinerary(e,ports).includes(to.id))) return [];
  const times=await read('vapursaatleri/'+[from.id,to.id,day,0].join('/'));
  const trips=matchFerries(from,to,ports,seferler,times,0);
  if (!onUnconfirmed) return trips.filter(t=>!t.cancelled && t.arrive!==null);
  const listed=new Set(trips.map(t=>t.depart));
  if (seferler.some(e=>itinerary(e,ports).includes(to.id) && !e.IptalMi &&
      !listed.has(parseTime(e.KalkisSaati)))) onUnconfirmed();
  const confirmed=new Set(sailings(times,from.id,to.id)
    .filter(t=>t.row.IptalMi===false && t.end!==null).map(t=>t.start));
  return trips.filter(t=>{
    if (t.cancelled) return false;
    if (t.ids.length && confirmed.has(t.depart)) return true;
    onUnconfirmed();
    return false;
  });
}

export function ferryPoint(trip, at) {
  if (trip.cancelled || trip.arrive === null || at >= trip.arrive) return null;
  const leg = trip.legs.find(l => l.depart <= at && at < l.arrive);
  if (!leg) return null;
  const progress = (at - leg.depart) / (leg.arrive - leg.depart);
  const point = interpolate(leg.track, progress);
  const ahead = interpolate(leg.track, Math.min(1, progress + .002));
  point.heading = Math.atan2((ahead.lon - point.lon) * Math.cos(point.lat * Math.PI / 180),
    ahead.lat - point.lat) * 180 / Math.PI;
  return point;
}

export async function ferrySchedule(from, to, ports, features, date, at, refresh, read = request, onTimetable, isCurrent = () => true) {
  const weekday = new Date(date + 'T12:00:00Z').getUTCDay() || 7;
  const day = delta => (weekday + delta + 6) % 7 + 1;
  const local = new Map();
  function load(path) {
    if (!isCurrent()) return Promise.reject(new Error('Inactive route'));
    if (!local.has(path)) local.set(path, read(path, refresh));
    return local.get(path);
  }
  const pair = (a,b,d) => load('vapursaatleri/' + [a,b,d,0].join('/'));
  const boardAt = async (id,d) => {
    const result = await load('iskelesefersaatleri/' + id + '/' + d);
    if (!Array.isArray(result.seferler)) throw Error('Invalid departure board');
    return result.seferler;
  };
  const destinations = new Set();
  let partial = false;
  async function service(delta) {
    const d = day(delta);
    let board;
    try {
      board = await boardAt(from.id,d);
    } catch {
      // Pair times can still be shown without guessing the intermediate route.
      partial = true;
      return matchFerries(from,to,ports,[],await pair(from.id,to.id,d),delta * DAY);
    }
    const ids = board.flatMap(e => itinerary(e,ports));
    if (delta >= 0) for (const id of ids) if (id) destinations.add(id);
    if (!ids.includes(to.id)) return [];
    return matchFerries(from,to,ports,board,await pair(from.id,to.id,d),delta * DAY);
  }

  const today = await service(0);
  if (!isCurrent()) return;
  const active = today.filter(t => !t.cancelled);
  const optional = async promise => {
    try { return await promise; } catch { partial = true; return []; }
  };
  const [before, after] = await Promise.all([
    !active.some(t => t.depart < at) || at < 3*3600000 ? optional(service(-1)) : [],
    active.filter(t => t.depart >= at).length < 5 ? optional(service(1)) : []
  ]);
  const trips = [...before, ...today, ...after];
  if (onTimetable && !onTimetable({trips, destinations, partial})) return;
  const running = trips.filter(t => !t.cancelled && t.arrive !== null && t.arrive > at && t.depart < at + 3600000);
  // Resolve each intermediate arrival from a separate pair query. Do not invent leg times.
  await Promise.all(running.map(async trip => {
    if (!trip.ids.length || trip.ids.includes(undefined)) return;
    let depart = trip.depart;
    const offset = Math.floor(depart / DAY);
    for (let i = 1; i < trip.ids.length; i++) {
      const id = trip.ids[i];
      const track = getTrack([{id:trip.ids[i-1]}, {id}], features);
      if (!track) return;
      let arrive = trip.arrive;
      if (i < trip.ids.length-1) {
        const rows = await optional(pair(from.id,id,day(offset)).then(data => sailings(data,from.id,id)));
        const hits = rows.filter(r => r.start === trip.depart - offset*DAY && !r.row.IptalMi && r.end !== null);
        if (hits.length !== 1) return;
        arrive = trip.depart + (hits[0].end - hits[0].start + DAY) % DAY;
        if (arrive >= trip.arrive) return;
      }
      if (arrive <= depart) return;
      trip.legs.push({track, depart, arrive});
      depart = arrive;
    }
  }));

  // Check common through services. Only show an approaching boat if the upstream
  // board and both published arrival times identify one consistent sailing.
  const upstream = {2:[3,1,4], 4:[3,2,5], 5:[2,3,4], 6:[7,4], 7:[2], 1019:[6]}[from.id] || [];
  const upcoming = running.filter(t => t.depart >= at && t.depart < DAY && t.ids.length && !t.car);
  if (upcoming.length) {
    const candidates = await Promise.all(upstream.filter(id => id !== to.id).map(async id => {
      try {
        const entries = (await boardAt(id,weekday)).filter(e => {
          const ids = itinerary(e,ports);
          const start = parseTime(e.KalkisSaati);
          return !e.IptalMi && start !== null && start < at + 3600000 && start > at - 3600000 &&
            ids[0] === from.id && ids.includes(to.id);
        });
        if (!entries.length) return [];
        const track = getTrack([{id}, from], features);
        if (!track) return [];
        const [a,b] = await Promise.all([pair(id,from.id,weekday),pair(id,to.id,weekday)]);
        const ends = sailings(b,id,to.id).filter(r => r.end !== null && !r.row.IptalMi);
        return sailings(a,id,from.id).filter(r => r.end !== null && !r.row.IptalMi && entries.some(e => parseTime(e.KalkisSaati) === r.start))
          .map(r => ({track, depart:r.start, arrive:r.end, ends:ends.filter(e => e.start === r.start)}));
      } catch { return []; }
    }));
    for (const trip of upcoming) {
      const matches = candidates.flat().filter(l => l.depart < l.arrive && l.arrive === trip.depart && l.ends.length === 1 && l.ends[0].end === trip.arrive);
      if (matches.length === 1) trip.legs.unshift(matches[0]);
    }
  }
  return {trips, destinations, partial};
}
