// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { getTrack } from './track.js';
import { serviceDays } from './rail.js';

const meters = (a,b) => Math.hypot((a.lat-b.lat)*111000, (a.lon-b.lon)*87000);
const fold = text => text.toLocaleLowerCase('tr').replaceAll('ı','i').normalize('NFD').replace(/\p{M}/gu,'').trim();

export function busSearch(index) {
  const names = Object.entries(index.names).map(([id,name]) => [Number(id),fold(name)]);
  const lines = index.lines.map(([number,title,codes]) => ({number,title,codes,key:fold(title)}));
  return input => {
    const q = fold(input);
    if (!q) return lines;
    const matches = new Set(names.filter(([id,name]) => name.includes(q) || String(id) === q).map(([id]) => id));
    const results = [];
    for (const line of lines) {
      const code = line.codes.find(id => matches.has(id) && fold(index.names[id]) === q) ??
        line.codes.find(id => matches.has(id));
      const rank = line.number === q ? 0 : line.number.startsWith(q) ? 1 : line.key.includes(q) ? 2 : 3;
      if (rank < 3 || code) results.push({...line,rank,code});
    }
    return results.sort((a,b) => a.rank-b.rank);
  };
}

function pointAt(points, cut) {
  const i = Math.floor(cut), t = cut-i;
  return t ? points[i].map((v,k) => v + t*(points[i+1][k]-v)) : points[i];
}

function buildPattern(raw, byCode) {
  const {points, codes, cuts, offsets} = raw;
  const segments = [];
  const stops = codes.map((code,i) => {
    const station = byCode.get(code);
    let track;
    if (cuts && i+1 < codes.length) {
      const a = cuts[i], b = cuts[i+1];
      const coordinates = [pointAt(points,a), ...points.slice(Math.floor(a)+1, Math.ceil(b)), pointAt(points,b)]
        .map(([lat,lon]) => [lon,lat]);
      const part = {properties:{fromId:code,toId:codes[i+1]},geometry:{coordinates}};
      segments.push(part);
      track = getTrack([{id:code},{id:codes[i+1]}],[part]);
      if (!track) throw Error('Empty bus segment');
    }
    return {id:code,station,track,arrival:offsets[i],departure:offsets[i]+10};
  });
  return {...raw,stops,segments};
}

export function createBus(data, index, connections = []) {
  const byCode = new Map();
  for (const {codes} of data.patterns) for (const id of codes) {
    if (byCode.has(id)) continue;
    const [name,lat,lon] = data.stops[id];
    const s = {id,name,lat,lon};
    s.transfer = connections.filter(([title,hubs]) => hubs.some(h => meters(s,h) <
      (title === 'İZDENİZ' && name.includes('İskele') ? 450 : 200)))
      .map(([title]) => title).join(' · ');
    byCode.set(id,s);
  }
  const patterns = [];
  for (const raw of data.patterns) {
    const same = patterns.find(p => p.codes.join() === raw.codes.join() && p.offsets.join() === raw.offsets.join());
    if (!same) patterns.push(buildPattern({...raw,starts:{...raw.starts}},byCode));
    else for (const [service,times] of Object.entries(raw.starts)) {
      same.starts[service] = [...new Set([...(same.starts[service] ?? []),...times])].sort((a,b) => a-b);
    }
  }
  // Opposite platforms usually have different public stop codes.
  const stations = [];
  for (const p of patterns) {
    const used = new Set();
    for (const stop of p.stops) {
      const s = stop.station;
      let match = stations.find(x => x.id === s.id);
      if (!match && !patterns[0].codes.includes(s.id)) {
        match = stations.filter(x => !used.has(x.id) && !p.codes.includes(x.id) &&
          fold(x.name) === fold(s.name) && meters(x,s) < 450)
          .sort((a,b) => meters(a,s)-meters(b,s))[0];
      }
      if (!match) stations.push(s);
      stop.key = match?.id ?? s.id;
      used.add(stop.key);
    }
  }
  const initial = patterns[0].stops;
  return {number:data.number,title:data.title,patterns,stations,index,
    selection:[initial[0].key,initial.at(-1).key].map(String)};
}

export function planBus(line, from, to, date) {
  for (const pattern of line.patterns) {
    const {stops,starts,segments} = pattern;
    const board = stops.findIndex(s => s.key === from);
    const exit = stops.findIndex(s => s.key === to);
    if (board < 0 || exit <= board) continue;
    const trips = [];
    for (const {offset,services} of serviceDays(line.index,date)) {
      for (const service of services) for (const origin of starts[service] ?? []) {
        const start = (offset*86400+origin)*1000;
        const depart = start + stops[board].departure*1000;
        const arrive = start + stops[exit].arrival*1000;
        if (depart < arrive) trips.push({start,depart,arrive,stops:pattern.cuts ? stops : null});
      }
    }
    const markers = stops.map(s => ({...s.station,id:s.key}));
    return {number:line.number,pattern,markers,board,exit,segments,
      route:stops.slice(board,exit+1),trips:trips.sort((a,b) => a.depart-b.depart)};
  }
  return null;
}

// Locate a reported vehicle on the expected leg. Reject distant roads and
// implausible stop counts instead of snapping to a different part of a loop.
function project(stops, point, expected, end) {
  let best;
  for (let i=Math.max(0,expected-1); i<=Math.min(end-1,expected+1); i++) {
    const {track,departure} = stops[i];
    const coords = track.coordinates;
    for (let j=1; j<coords.length; j++) {
      const a = coords[j-1], b = coords[j];
      const dx = (b.lon-a.lon)*87000, dy = (b.lat-a.lat)*111000;
      const x = (point.lon-a.lon)*87000, y = (point.lat-a.lat)*111000;
      const t = Math.max(0,Math.min(1,(x*dx+y*dy)/(dx*dx+dy*dy)));
      const distance = Math.hypot(x-t*dx,y-t*dy);
      if (distance > 100 || (best && best.distance <= distance)) continue;
      const progress = (a.distance+t*(b.distance-a.distance))/track.total;
      best = {distance,elapsed:departure+progress*(stops[i+1].arrival-departure)};
    }
  }
  return best;
}

export function reportedBuses(plan, rows, end, at) {
  const {pattern,number,board,exit} = plan;
  if (!pattern.cuts || !Array.isArray(rows)) return [];
  const {stops} = pattern;
  const found = new Map();
  for (const row of rows) {
    const id = row?.OtobusId, left = row?.KalanDurakSayisi;
    if (!Number.isInteger(id) || id <= 0 || String(row.HatNumarasi) !== number ||
        !Number.isInteger(left) || left < 0 || left > end+1) continue;
    const lat = Number(String(row.KoorX).replace(',','.'));
    const lon = Number(String(row.KoorY).replace(',','.'));
    if (!(lat > 37 && lat < 40 && lon > 26 && lon < 29)) continue;
    const point = {lat,lon};
    if (left === 0 && meters(point,stops[end].station) > 100) continue;
    const match = end === 0 && left === 0 && meters(point,stops[0].station) < 60
      ? {elapsed:0} : project(stops,point,end-left,end);
    if (!match) continue;
    const start = at-Math.round(match.elapsed*1000);
    const depart = start+stops[board].departure*1000;
    const arrive = start+stops[exit].arrival*1000;
    if (arrive <= at || (end === exit && depart >= at)) continue;
    const bus = {id,point,depart,arrive,left,accessible:row.EngelliMi === true,bike:row.BisikletAparatliMi === true};
    // Conflicting coordinates have no timestamp with which to pick a winner.
    if (!found.has(id)) found.set(id,bus);
    else if (found.get(id) && meters(found.get(id).point,point) > 30) found.set(id,null);
  }
  return [...found.values()].filter(Boolean).sort((a,b) => a.depart-b.depart);
}

export async function busReports(plan, signal, now, request = fetch) {
  const read = async end => {
    const stop = plan.pattern.stops[end].id;
    const res = await request('https://openapi.izmir.bel.tr/api/iztek/hattinyaklasanotobusleri/'+plan.number+'/'+stop,
      {signal,cache:'no-store'});
    if (!res.ok) throw Error('Bus service unavailable');
    const rows = await res.json();
    if (!Array.isArray(rows)) throw Error('Invalid bus response');
    return reportedBuses(plan,rows,end,now());
  };
  const [next,past] = await Promise.allSettled([read(plan.board),read(plan.exit)]);
  const upcoming = next.value ?? [];
  const passed = (past.value ?? []).filter(bus => !upcoming.some(other => other.id === bus.id));
  return {upcoming,passed,failed:next.status === 'rejected',received:Date.now()};
}
