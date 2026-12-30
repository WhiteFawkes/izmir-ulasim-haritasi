// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { getTrack } from './track.js';
import { serviceDays } from './rail.js';

const titles = {
  KONAK: 'Konak Tramvayı',
  KARSIYAKA: 'Karşıyaka Tramvayı',
  CIGLI_IC: 'Çiğli İç Hat (Mavi)',
  CIGLI_DIS: 'Çiğli Dış Hat (Kırmızı)',
  TURUNCU: 'Karşıyaka Ring (Turuncu)'
};
const connections = {
  1: 'Metro · İZBAN', 3: 'İZBAN', 7: 'Metro · İZDENİZ', 20: 'İZDENİZ',
  21: 'Metro', 24: 'İZBAN', 25: 'İZDENİZ', 28: 'İZDENİZ', 36: 'Turuncu · Karşıyaka',
  40: 'Karşıyaka · Çiğli'
};
const stationId = id => [11, 13, 15, 17, 19, 29].includes(id) ? id - 1 : id;

export function createTram(feed, features) {
  const lines = new Map();
  for (const direction of feed.directions) {
    const {id, line, color, ids, offsets} = direction;
    if (!lines.has(line)) lines.set(line, {
      calendar:feed.calendar, exceptions:feed.exceptions, title: titles[line], color, stations: [], patterns: []
    });
    const group = lines.get(line);
    const segments = features.filter(f => f.properties.direction === id);
    const stops = ids.map((physical, index) => {
      const time = offsets[index];
      const segment = segments[index];
      const track = segment && getTrack([{id:physical}, {id:ids[index+1]}], [segment]);
      if (!Number.isInteger(time) || (index ? time <= offsets[index-1] : time !== 0) ||
          (index < ids.length-1 && !track)) throw Error('Invalid tram pattern ' + id);
      const point = track?.coordinates[0];
      const [lon, lat] = point ? [point.lon, point.lat] : segments.at(-1).geometry.coordinates.at(-1);
      const logical = stationId(physical);
      const name = feed.names[physical].replace(/\s*\((Kara|Deniz)\)$/, '');
      const station = {id:logical, name, lon, lat, transfer:connections[logical]};
      if (!group.stations.some(s => s.id === logical)) group.stations.push(station);
      return {id:physical, station, arrival:time, departure:time, track};
    });
    group.patterns.push({...direction, segments, stops, ring:ids[0] === ids.at(-1)});
  }
  return lines;
}

export function planTram(line, from, to, date) {
  if (from === to) return null;
  for (const pattern of line.patterns) {
    const {stops, ring, segments, starts, estimated} = pattern;
    const board = stops.findIndex(s => s.station.id === from);
    const exit = stops.findLastIndex(s => s.station.id === to);
    if (board < 0 || exit < 0 || (!ring && board >= exit)) continue;
    const change = exit < board;
    const route = change ? stops.slice(board).concat(stops.slice(1, exit+1)) : stops.slice(board, exit+1);
    const markers = line.stations.map(s => stops.find(p => p.station.id === s.id)?.station ?? s);
    const terminal = ring ? stops[board+1].station.name : stops.at(-1).station.name;
    const trips = [];
    for (const {offset, services} of serviceDays(line, date)) {
      for (const service of services) {
        const times = starts[service];
        for (const origin of times ?? []) {
          if (!Number.isInteger(origin) || origin < 0 || origin >= 108000) continue;
          // Never assume the same vehicle continues beyond Flamingo.
          const onward = change ? times.find(t => t >= origin + stops.at(-1).arrival) : origin;
          if (!Number.isInteger(onward)) continue;
          const start = (offset * 86400 + origin) * 1000;
          trips.push({
            start, stops, terminal, serviceOffset:offset, estimated:estimated.includes(service),
            depart:start + stops[board].departure * 1000,
            arrive:(offset * 86400 + onward + stops[exit].arrival) * 1000
          });
        }
      }
    }
    const platform = stationId(stops[board].id) !== stops[board].id ? 'Kara' :
      [10, 12, 14, 16, 18, 28].includes(from) ? 'Deniz' : '';
    return {route, markers, segments, change, platform, trips:trips.sort((a,b) => a.depart-b.depart)};
  }
  return null;
}
