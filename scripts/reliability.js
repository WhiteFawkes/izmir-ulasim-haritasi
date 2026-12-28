// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { serviceDays, today } from './rail.js';

export const invalidFeed = 'Bugün için geçerli tarife yok. Yetişme tahmini yapılamıyor.';

export function calendarStatus(feed,date=today()) {
  if (!Array.isArray(feed?.calendar) || !feed.calendar.length) return 'missing';
  const days = [...serviceDays(feed,date)];
  if (days[1].services.size) return 'valid';
  const key = date.replaceAll('-','');
  if (feed.calendar.every(c=>c.end_date<key)) return 'expired';
  if (feed.calendar.every(c=>c.start_date>key)) return 'future';
  return 'no-service';
}

export function feedFor(mode,{metro,lines,trams}) {
  if (mode==='metro') return metro;
  if (mode==='tramvay') return lines.tramvay ?? trams?.values().next().value;
  if (mode==='eshot') return lines.eshot?.index;
}

export function scheduleAvailable(mode,context,date=today()) {
  return ['izban','izdeniz'].includes(mode) || calendarStatus(feedFor(mode,context),date)==='valid';
}
