// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { interpolate } from './track.js';

const localDate = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Istanbul'
});
export const today = () => localDate.format(new Date());
const weekdays = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

export function* serviceDays(feed, date) {
  for (const offset of [-1, 0, 1]) {
    const day = new Date(Date.parse(date) + offset * 86400000);
    const key = day.toISOString().slice(0, 10).replaceAll('-', '');
    const weekday = weekdays[day.getUTCDay()];
    const services = new Set(feed.calendar.filter(c => c.start_date <= key && key <= c.end_date && c[weekday] === '1').map(c => c.service_id));
    for (const e of feed.exceptions ?? []) {
      if (e.date !== key) continue;
      if (e.exception_type === '1') services.add(e.service_id);
      else services.delete(e.service_id);
    }
    yield { offset, services };
  }
}

export function position(train, at) {
  const elapsed = (at - train.start) / 1000;
  if (elapsed < 0) return null;
  const i = train.stops.findIndex(s => s.arrival > elapsed);
  if (i <= 0) return null;
  const prev = train.stops[i - 1],
    next = train.stops[i];
  return interpolate(prev.track, (elapsed - prev.departure) / (next.arrival - prev.departure));
}
