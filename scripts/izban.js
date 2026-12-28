// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { sharedRequests } from './requests.js';
import { today } from './rail.js';
const BASE = 'https://openapi.izmir.bel.tr/api/izban';
const FALLBACK = [
  [1, 'Aliağa', 38, 38.7889, 26.9669],
  [2, 'Biçerova', 37, 38.7497, 26.9603],
  [3, 'Hatundere', 36, 38.69, 27.0175],
  [4, 'Menemen', 35, 38.6033, 27.0767],
  [5, 'Egekent 2', 34, 38.5606, 27.0444],
  [6, 'Ulukent', 33, 38.5486, 27.0361],
  [7, 'Egekent', 32, 38.5072, 27.0461],
  [8, 'Atasanayi', 31, 38.4989, 27.0533],
  [9, 'Çiğli', 30, 38.4919, 27.0631],
  [10, 'Mavişehir', 29, 38.4806, 27.0844],
  [11, 'Şemikler', 28, 38.4742, 27.0906],
  [13, 'Demirköprü', 27, 38.4678, 27.0967],
  [14, 'Nergiz', 26, 38.4592, 27.1053],
  [15, 'Karşıyaka', 25, 38.4578, 27.1144],
  [16, 'Alaybey', 24, 38.4608, 27.1217],
  [17, 'Naldöken', 23, 38.4647, 27.1283],
  [18, 'Turan', 22, 38.4669, 27.1497],
  [19, 'Bayraklı', 21, 38.4639, 27.1644],
  [20, 'Salhane', 20, 38.4508, 27.1722],
  [21, 'Halkapınar', 19, 38.4348, 27.1686],
  [23, 'Kemer', 16, 38.4222, 27.1558],
  [24, 'Şirinyer', 15, 38.3933, 27.1469],
  [25, 'Koşu', 14, 38.3842, 27.1475],
  [26, 'İnkılap', 13, 38.3689, 27.1417],
  [27, 'Semt Garajı', 12, 38.3569, 27.1367],
  [28, 'Esbaş', 11, 38.3361, 27.1367],
  [29, 'Gaziemir', 10, 38.3264, 27.14],
  [30, 'Sarnıç', 9, 38.3119, 27.1447],
  [31, 'Adnan Menderes Havalimanı', 8, 38.2911, 27.1481],
  [32, 'Cumaovası', 7, 38.2625, 27.1631],
  [38, 'Develi', 6, 38.2031, 27.1681],
  [40, 'Tekeli', 5, 38.1811, 27.1856],
  [42, 'Pancar', 4, 38.1975, 27.2397],
  [43, 'Kuşçuburun', 3, 38.2094, 27.3089],
  [44, 'Torbalı', 2, 38.1697, 27.3472],
  [45, 'Tepeköy', 1, 38.1472, 27.3613],
  [47, 'Sağlık', 0, 38.0846, 27.4008],
  [50, 'Belevi', -1, 38.0306, 27.4331],
  [48, 'Selçuk', -2, 37.9509, 27.3731],
  [34, 'Alsancak', 18, 38.4395, 27.1479],
  [35, 'Hilal', 17, 38.4255, 27.1544]
];

export function localStations() {
  return FALLBACK.map(([id, name, order, lat, lon]) => ({id, name, order, lat, lon}))
    .sort((a, b) => b.order - a.order);
}

export async function fetchStations() {
  const response = await fetch(BASE + '/istasyonlar',{signal:AbortSignal.timeout(12000)});
  if (!response.ok) throw Error('Station data unavailable');
  const raw = await response.json();
  return raw.map(s => ({
    id: Number(s.IstasyonId),
    name: s.IstasyonAdi,
    order: Number(s.IstasyonSirasi),
    lat: Number(s.Enlem),
    lon: Number(s.Boylam)
  })).filter(s => Number.isFinite(s.lat) && Number.isFinite(s.lon)).sort((a, b) => b.order - a.order)
}

export const DAY = 86400000;

export function clockMs(value) {
  const [hour, minute, second = 0] = value.split(':').map(Number);
  return (hour * 3600 + minute * 60 + second) * 1000;
}

export function dailySchedule(rows) {
  // Include adjacent days for trains crossing midnight and tomorrow's first departure.
  const sorted = [...rows].sort((a, b) => a.start - b.start);
  return [-DAY, 0, DAY].flatMap(offset => sorted.map(({
    start,
    duration
  }) => ({
    depart: start + offset,
    arrive: start + offset + duration
  })));
}

const readTimetable = sharedRequests(fetchTimetable,15*60000);
export async function timetable(from, to, refresh = false) {
  return readTimetable(today()+'|'+from.id+'/'+to.id,refresh);
}

async function fetchTimetable(cacheKey) {
  const key=cacheKey.split('|')[1];
  const response = await fetch(BASE + '/sefersaatleri/' + key, {
    signal: AbortSignal.timeout(12000)
  });
  if (!response.ok) throw Error();
  const data = await response.json();
  const valid = value => typeof value === 'string' && /^(?:[01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(value);
  if (!Array.isArray(data)) throw Error();
  const rows = [];
  for (const row of data) {
    if (!valid(row?.HareketSaati) || !valid(row?.VarisSaati)) continue;
    const start = clockMs(row.HareketSaati),
      end = clockMs(row.VarisSaati);
    const duration = (end - start + DAY) % DAY;
    // Only short overnight trips can wrap past midnight on the suburban line.
    if (duration > 0 && duration <= 4 * 3600000) rows.push({
      start,
      end,
      duration
    });
  }
  if (data.length && !rows.length) throw Error();
  return rows;
}
