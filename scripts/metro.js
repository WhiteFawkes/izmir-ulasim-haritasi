// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { getTrack, interpolate } from './track.js';

// GTFS service days may extend past midnight. Keep offsets in seconds until display.
export function createMetro(feed, features) {
  const ids = [features[0].properties.fromId, ...features.map(f => f.properties.toId)];
  const stations = ids.map((id, index) => {
    const [lon, lat] = index ? features[index - 1].geometry.coordinates.at(-1) : features[0].geometry.coordinates[0];
    return {
      id,
      name: feed.names[id],
      order: ids.length - index,
      lon,
      lat
    };
  });
  const patterns = feed.patterns.map(rows => rows.map(([id, arrival, departure], index) => {
    const next = rows[index + 1];
    const track = next ? getTrack([{
      id
    }, {
      id: next[0]
    }], features) : null;
    if (next && !track) throw Error('Missing M1 track');
    return {
      id,
      arrival,
      departure,
      track
    };
  }));
  const localDate = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Istanbul'
  });
  const today = () => localDate.format(new Date());
  const weekdays = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const seconds = time => time.split(':').reduce((sum, n) => sum * 60 + Number(n), 0);

  function departures(from, to, date) {
    const result = [];
    for (const offset of [-1, 0, 1]) {
      const day = new Date(Date.parse(date) + offset * 86400000);
      const key = day.toISOString().slice(0, 10).replaceAll('-', '');
      const weekday = weekdays[day.getUTCDay()];
      const services = new Set(feed.calendar.filter(c => c.start_date <= key && key <= c.end_date && c[weekday] === '1').map(c => c.service_id));
      for (const e of feed.exceptions) {
        if (e.date !== key) continue;
        if (e.exception_type === '1') services.add(e.service_id);
        else services.delete(e.service_id);
      }
      for (const [service, pattern, origin] of feed.trips) {
        if (!services.has(service)) continue;
        const stops = patterns[pattern];
        const board = stops.find(s => s.id === from.id),
          exit = stops.find(s => s.id === to.id);
        if (!board || !exit || board.departure >= exit.arrival) continue;
        const start = (offset * 86400 + origin) * 1000;
        result.push({
          start,
          stops,
          depart: start + board.departure * 1000,
          arrive: start + exit.arrival * 1000,
          terminal: feed.names[stops.at(-1).id]
        });
      }
    }
    return result.sort((a, b) => a.depart - b.depart);
  }

  function position(train, at) {
    const elapsed = (at - train.start) / 1000;
    if (elapsed < 0) return null;
    const i = train.stops.findIndex(s => s.arrival > elapsed);
    if (i <= 0) return null;
    const prev = train.stops[i - 1],
      next = train.stops[i];
    return interpolate(prev.track, (elapsed - prev.departure) / (next.arrival - prev.departure));
  }

  // Compare shared-corridor departures with published headways at Evka 3.
  const hasMismatch = ['WEEKDAY', 'SATURDAY', 'SUNDAY'].some((service, i) => {
    const starts = feed.trips.filter(([s, p]) => s === service && patterns[p][0].id === 12)
      .map(t => t[2]).sort((a, b) => a - b);
    for (let j = 1; j < starts.length; j++) {
      const origin = starts[j - 1];
      const slot = feed.frequency.find(f => {
        const begin = seconds(f.BaslangicSaati),
          end = seconds(f.BitisSaati);
        return Number(f.TarifeId) === i + 1 && begin <= origin && origin < (end <= begin ? end + 86400 : end);
      });
      if (slot && starts[j] - origin !== Number(slot.Aralik) * 60) return true;
    }
    return false;
  });
  return {
    stations,
    departures,
    position,
    today,
    hasMismatch
  };
}
