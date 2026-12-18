// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { addIzmirMap } from './map.js';
import { createMetro } from './metro.js';
import { getTrack, interpolate } from './track.js';
import { DAY, clockMs, dailySchedule, timetable, localStations, fetchStations } from './izban.js';
import { loadData } from './data.js';

let stations = [],
  trackSegments = [],
  schedule = [],
  stationMarkers = [],
  routeLine = null,
  routeCasing = null,
  trainMarkers = [],
  showTrain = true;
const $ = s => document.querySelector(s);
const city = L.latLngBounds([37.82, 26.23], [39.07, 27.78]);
const map = L.map('map', {
  zoomControl: false,
  scrollWheelZoom: true,
  maxZoom: 17,
  zoomSnap: .1,
  zoomDelta: 1,
  wheelPxPerZoomLevel: 100,
  zoomAnimation: false,
  markerZoomAnimation: false,
  bounceAtZoomLimits: false,
  maxBoundsViscosity: 1,
  maxBounds: city
});
const compactLayout = matchMedia('(max-width:760px),(max-height:500px) and (max-width:1000px)');

function panelWidth() {
  return compactLayout.matches ? 0 : $('#panel').getBoundingClientRect().right;
}

function updateLimits() {
  const size = map.getSize();
  const padding = L.point(panelWidth() + Math.min(84, size.x * .12), Math.min(145, size.y * .24));
  const span = map.project(city.getSouthEast(), 0).subtract(map.project(city.getNorthWest(), 0));
  const scale = Math.min((size.x - padding.x) / span.x, (size.y - padding.y) / span.y);
  // Keep the outer coastline boundary off screen on ultrawide and tall displays.
  const coverageScale = Math.max(size.x, size.y) / (256 * 18 / 360);
  const minimum = Math.max(Math.floor(map.getScaleZoom(scale, 0) * 10) / 10,
    Math.ceil(map.getScaleZoom(coverageScale, 0) * 10) / 10);
  map.setMinZoom(minimum);
  updateEdges();
}

function updateEdges() {
  const z = map.getZoom();
  // Extend only the part hidden behind the desktop panel.
  const west = map.unproject(map.project(city.getSouthWest(), z).subtract([panelWidth(), 0]), z);
  map.setMaxBounds(L.latLngBounds(west, city.getNorthEast()));
  $('#minus').disabled = z <= map.getMinZoom() + .001;
  $('#plus').disabled = z >= map.getMaxZoom();
}

function routePadding() {
  const mobile = compactLayout.matches;
  const panel = $('#panel').getBoundingClientRect();
  return {
    paddingTopLeft: L.point(mobile ? 44 : panel.right + 48, mobile ? 80 : 104),
    paddingBottomRight: L.point(mobile ? 70 : 90, mobile && panel.height ? 69 : 88)
  };
}
// Use the Aliağa–Karşıyaka track extent before the first frame and any fetch.
const defaultExtent = L.latLngBounds([38.45751, 26.94889], [38.78877, 27.11441]);
const {
  paddingTopLeft,
  paddingBottomRight
} = routePadding();
const routeZoom = Math.min(15, map.getBoundsZoom(defaultExtent, false, paddingTopLeft.add(paddingBottomRight)));
const openingZoom = Math.min(map.getMaxZoom(), routeZoom + 2);
const gulf = map.project([38.432, 27.105], openingZoom);
const coveredBottom = Math.max(0, $('#map').getBoundingClientRect().bottom - $('#panel').getBoundingClientRect().top);
const offset = L.point(-panelWidth() / 2, panelWidth() ? 0 : coveredBottom / 2);
map.setView(map.unproject(gulf.add(offset), openingZoom), openingZoom, {
  animate: false
});
map.on('zoomend', updateEdges);
updateLimits();
const icon = name => '<svg aria-hidden="true"><use href="#i-' + name + '"/></svg>';
const cityPlaces = addIzmirMap(map, toast);

function makeTrainIcon(kind) {
  return L.divIcon({
    className: '',
    html: '<div class="train-symbol train-pin ' + kind + '"></div>',
    iconSize: [40, 40]
  });
}
const trainStyles = {
  next: {
    icon: makeTrainIcon('next'),
    zIndexOffset: 3000,
    label: 'Sıradaki tren'
  },
  following: {
    icon: makeTrainIcon('secondary'),
    zIndexOffset: 2000,
    label: 'Sonraki tren'
  },
  passed: {
    icon: makeTrainIcon('passed'),
    zIndexOffset: 1000,
    label: 'Kalkış istasyonunu geçti'
  }
};

function fitRoute() {
  if (!routeLine) return;
  map.fitBounds(routeLine.getBounds(), {
    ...routePadding(),
    maxZoom: 15,
    animate: false
  });
}

function labelStations() {
  const occupied = [];
  for (const marker of stationMarkers) {
    const {
      endpoint,
      onRoute,
      name
    } = marker.options;
    const pos = map.latLngToContainerPoint(marker.getLatLng());
    const permanent = endpoint || (onRoute && map.getZoom() >= 11 && !occupied.some(p => Math.abs(p.y - pos.y) < 36 && Math.abs(p.x - pos.x) < 130));
    if (permanent) occupied.push(pos);
    if (marker.getTooltip()?.options.permanent === permanent) continue;
    marker.unbindTooltip().bindTooltip(name, {
      permanent,
      direction: marker.options.side,
      offset: [marker.options.side === 'left' ? -16 : 16, 0],
      className: 'station-tooltip' + (endpoint ? ' endpoint' : ''),
      opacity: 1
    });
  }
}
map.on('zoomend', labelStations);

function toast(message) {
  const e = $('#toast');
  e.textContent = message;
  e.style.display = 'block';
  setTimeout(() => e.style.display = 'none', 5000)
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  } [c]))
}

function fillSelects() {
  for (const id of ['from', 'to']) {
    $('#' + id).innerHTML = stations.map(s => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join('')
  };
  [$('#from').value, $('#to').value] = lines[mode].selection
}

function selectRoute() {
  return [stations.find(s => s.id === Number($('#from').value)), stations.find(s => s.id === Number($('#to').value))]
}

function paintMap() {
  stationMarkers.forEach(m => m.remove());
  stationMarkers = [];
  if (routeLine) routeLine.remove();
  if (routeCasing) routeCasing.remove();
  routeLine = null;
  const [from, to] = selectRoute();
  if (!from || !to) return;
  const route = stations.filter(s => from.order >= to.order ? s.order <= from.order && s.order >= to.order : s.order >= from.order && s.order <= to.order).sort((a, b) => from.order >= to.order ? b.order - a.order : a.order - b.order);
  const track = getTrack(route, trackSegments);
  if (track) {
    const latLngs = track.coordinates.map(p => [p.lat, p.lon]);
    routeCasing = L.polyline(latLngs, {
      color: '#fff',
      weight: 11,
      opacity: .95,
      lineCap: 'round',
      lineJoin: 'round',
      interactive: false
    }).addTo(map);
    routeLine = L.polyline(latLngs, {
      color: lines[mode].color,
      weight: 7,
      opacity: 1,
      lineCap: 'round',
      lineJoin: 'round'
    }).addTo(map)
  } else if (route.length > 1) toast('Bu güzergâh için ray geometrisi yüklenemedi.');
  for (const s of stations) {
    const endpoint = s === from || s === to,
      onRoute = route.includes(s);
    const transfer = mode === 'metro' ? [5, 6].includes(s.id) : [21, 35].includes(s.id);
    const pin = L.divIcon({
      className: '',
      html: '<span class="station-pin ' + (transfer ? 'transfer ' : '') + (endpoint ? 'selected' : onRoute ? '' : 'outside') + '"></span>',
      iconSize: [24, 24]
    });
    const marker = L.marker([s.lat, s.lon], {
      icon: pin,
      endpoint,
      onRoute,
      name: escapeHtml(s.name) + (transfer ? ' · Aktarma' : ''),
      title: s.name,
      side: s.lon > (from.lon + to.lon) / 2 ? 'left' : 'right',
      zIndexOffset: endpoint ? 700 : onRoute ? 100 : 0
    }).addTo(map);
    marker.on('click', () => {
      if (s.id !== from.id) {
        $('#to').value = s.id;
        loadSchedule()
      }
    });
    stationMarkers.push(marker);
  }
  stationMarkers.sort((a, b) => Number(b.options.endpoint) - Number(a.options.endpoint));
  labelStations();
  cityPlaces.setStations(stationMarkers);
  activeTrack = track;
  updateTrainMarkers(track);
}
const izmirTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Istanbul',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23'
});

function fmtTime(ms) {
  return new Date(ms).toISOString().slice(11, mode === 'metro' && ms % 60000 ? 19 : 16);
}

function chooseCurrent() {
  const at = clockMs(izmirTime.format(new Date()));
  const passed = [],
    upcoming = [];
  let previous;
  for (const train of schedule) {
    if (train.depart < at) {
      previous = train;
      if (at < train.arrive) passed.push(train);
      continue;
    }
    if (upcoming.length >= 5 && train.depart - at > approachWindow) break;
    const point = train.stops ? metro.position(train, at) : train.depart === at && activeTrack ? interpolate(activeTrack, 0) : inboundPoint(train.depart, at);
    if (upcoming.length < 5 || point) upcoming.push({
      ...train,
      point
    });
  }
  return {
    passed,
    upcoming,
    previous,
    at
  };
}
// Match inbound arrival times to departures at the boarding station.
// Reference tracks run from an upstream station to the boarding platform.
let approaches = [],
  approachWindow = 0;
async function loadApproaches(from, to, id) {
  const ordered = from.order > to.order ? stations : [...stations].reverse();
  const stop = ordered.findIndex(station => station.id === from.id);
  const upstream = ordered.slice(0, stop);
  const hubs = upstream.filter(s => [1, 4, 9, 34, 32, 45, 48].includes(s.id));
  const refs = [...new Set([...hubs.slice(-2).reverse(), upstream[0], upstream.at(-1)])];
  for (const ref of refs) {
    if (id !== requestId) return;
    const track = getTrack(ordered.slice(ordered.indexOf(ref), stop + 1), trackSegments);
    if (!track) continue;
    let rows;
    try {
      rows = await timetable(ref, from);
    } catch {
      continue
    }
    if (id !== requestId) return;
    const arrivals = new Map();
    for (const row of rows) {
      // A shared arrival time cannot uniquely identify either service.
      arrivals.set(row.end, arrivals.has(row.end) ? null : row.duration);
      approachWindow = Math.max(approachWindow, row.duration);
    }
    approaches.push({
      track,
      arrivals
    });
    if (ref !== refs.at(-1)) drawSchedule();
  }
  if (id === requestId) {
    loadingApproaches = false;
    drawSchedule();
  }
}

function inboundPoint(depart, at) {
  const left = depart - at;
  let start, end;
  for (const {track, arrivals} of approaches) {
    const duration = arrivals.get(depart % DAY);
    if (!duration) continue;
    if (duration >= left && (!start || duration < start.duration)) start = {
      duration,
      track
    };
    if (duration < left && (!end || duration > end.duration)) end = {
      duration,
      track
    };
  }
  if (!start) return null;
  if (end && end.track.total >= start.track.total) return null;
  const fraction = (start.duration - left) / (start.duration - (end?.duration || 0));
  return interpolate(start.track, fraction * (1 - (end?.track.total || 0) / start.track.total));
}

function updateTrainMarkers(track, state) {
  trainMarkers.forEach(m => m.remove());
  trainMarkers = [];
  if (!showTrain || !track || !schedule.length) return;
  const {
    passed,
    upcoming,
    at
  } = state || chooseCurrent();
  const [from, to] = selectRoute();

  function mark(train, point, kind) {
    const {
      icon,
      zIndexOffset,
      label
    } = trainStyles[kind];
    const marker = L.marker([point.lat, point.lon], {
      icon,
      zIndexOffset
    }).addTo(map);
    const text = label + ' · ' + from.name + ' ' + fmtTime(train.depart) + ' → ' + to.name + ' ' + fmtTime(train.arrive);
    marker.bindTooltip(escapeHtml(text), {
      className: 'train-tip',
      direction: 'top',
      offset: [0, -22]
    });
    trainMarkers.push(marker);
  }
  for (const train of passed) {
    mark(train, train.stops ? metro.position(train, at) : interpolate(track, (at - train.depart) / (train.arrive - train.depart)), 'passed');
  }
  upcoming.forEach((train, index) => {
    if (train.point) mark(train, train.point, index ? 'following' : 'next');
  });
}

let activeTrack = null,
  requestId = 0,
  loadingApproaches = false;
const times = t => fmtTime(t.depart) + ' ' + icon('arrow') + ' ' + fmtTime(t.arrive);
const empty = message => '<div class="empty">' + message + '</div>';

function waitTime(ms) {
  const minutes = Math.ceil(ms / 60000);
  if (!minutes) return 'Şimdi';
  if (minutes < 60) return minutes + ' dk';
  return Math.floor(minutes / 60) + ' sa' + (minutes % 60 ? ' ' + minutes % 60 + ' dk' : '');
}

function drawSchedule() {
  const state = chooseCurrent();
  const {
    upcoming,
    previous,
    at
  } = state;
  const elapsed = previous ? Math.floor((at - previous.depart) / 60000) * 60000 : 0;
  const previousRow = previous ?
    `<div class="previous-trip"><span>Önceki sefer · ${fmtTime(previous.depart)}</span><span>${elapsed?waitTime(elapsed)+' önce kalktı':'Az önce kalktı'}</span></div>` : '';
  const rows = upcoming.slice(0, 5).map((train, index) => {
    const left = train.depart - at;
    const label = train.depart >= DAY ? 'Yarın · ' : '';
    const direction = train.terminal ? escapeHtml(train.terminal) + ' yönü' : '';
    const detail = index ? (direction || 'Kalkış → Varış') : 'Sıradaki sefer';
    return `<div class="trip ${index?'following':'trip-card'}">
      <span class="train-symbol${index?' secondary':''}" aria-hidden="true"></span>
      <div><b>${times(train)}</b><small>${label}${!index&&direction?'<span class="next-label">'+detail+'</span><span class="compact-direction">'+direction+'</span>':detail}</small>${!index&&direction?'<small class="direction">'+direction+'</small>':''}</div>
      <strong>${waitTime(left)}${left?' kaldı':''}</strong>
    </div>`;
  });
  const first = upcoming[0];
  const unavailable = first && !loadingApproaches && !first.point;
  const hint = unavailable ? '<p class="position-note">Sıradaki trenin konumu henüz tahmin edilemiyor.</p>' : '';
  const warning = mode === 'metro' && metro.hasMismatch && first ? '<p class="position-note">Saatler tahminidir. Bazı saatlerde işletmenin duyurduğu sefer sıklığı farklıdır.</p>' : '';
  const summary = previousRow + (rows.length ? rows[0] + hint + warning + rows.slice(1).join('') : empty(mode === 'metro' ? 'Bu tarih için geçerli Metro seferi bulunamadı.' : 'Bu güzergâh için sefer bulunamadı.'));
  if ($('#current-trip').innerHTML !== summary) $('#current-trip').innerHTML = summary;
  updateTrainMarkers(activeTrack, state);
}
async function loadSchedule(event) {
  const [from, to] = selectRoute();
  if (!from || !to) return;
  const id = ++requestId;
  if (mode === 'metro') metroDay = metro.today();
  schedule = [];
  approaches = [];
  approachWindow = 0;
  loadingApproaches = false;
  paintMap();
  if (from.id === to.id) {
    $('#current-trip').innerHTML = empty('Kalkış ve varış için farklı istasyonlar seçin.');
    return;
  }
  if (mode === 'metro') {
    schedule = metro.departures(from, to, metroDay);
    approachWindow = Math.max(0, ...schedule.map(t => t.depart - t.start));
    drawSchedule();
    return;
  }
  $('#current-trip').innerHTML = empty('Sefer saatleri yükleniyor…');
  try {
    const rows = await timetable(from, to, event?.currentTarget === $('#refresh'));
    if (id !== requestId) return;
    schedule = dailySchedule(rows);
    const origin = from.order > to.order ? stations[0] : stations.at(-1);
    loadingApproaches = !!(rows.length && activeTrack && origin.id !== from.id);
    drawSchedule();
    if (loadingApproaches) loadApproaches(from, to, id);
  } catch {
    if (id !== requestId) return;
    schedule = [];
    $('#current-trip').innerHTML = empty('Sefer saatleri alınamadı. Yenile düğmesiyle tekrar deneyebilirsin.');
  }
}
const lines = {
  izban: {
    selection: ['1', '15'],
    color: '#0965df',
    title: 'İZBAN',
    url: $('.source a').href
  },
  metro: {
    selection: ['6', '17'],
    color: '#cf2544',
    title: 'Metro M1',
    url: 'https://www.izmirmetro.com.tr/sefer-plani'
  }
};
let mode = 'izban',
  metro, metroDay;

function switchLine(next) {
  if (mode === next || !lines[next].stations) return;
  lines[mode].selection = [$('#from').value, $('#to').value];
  mode = next;
  const line = lines[next];
  stations = line.stations;
  trackSegments = line.features;
  $('main').classList.toggle('metro', mode === 'metro');
  for (const button of document.querySelectorAll('.modes button')) {
    button.setAttribute('aria-pressed', String(button.id === next));
  }
  $('.line-banner').src = 'assets/banners/' + mode + '.svg';
  $('.line-banner').alt = 'İzmir Ulaşım — ' + line.title;
  document.title = $('.line-banner').alt;
  $('.source a').href = line.url;
  $('.source a').textContent = mode === 'metro' ? 'İzmir Metro · Sefer planı ↗' : 'İzmir Büyükşehir Belediyesi · Açık Veri ↗';
  fillSelects();
  loadSchedule();
}

function drawNetwork(geo, color) {
  L.geoJSON(geo, {
      interactive: false,
      style: {
        color,
        weight: 4,
        opacity: .65,
        lineCap: 'round',
        lineJoin: 'round'
      }
    })
    .addTo(map).bringToBack();
}
async function initMetro() {
  try {
    const [feed, geo] = await Promise.all(['metro-schedule.json', 'metro-track.geojson'].map(loadData));
    metro = createMetro(feed, geo.features);
    lines.metro.stations = metro.stations;
    lines.metro.features = geo.features;
    drawNetwork(geo, '#ce7587');
    $('#metro').disabled = false;
  } catch {
    toast('Metro verileri yüklenemedi. Sayfayı yenileyin.')
  }
}
$('#metro').onclick = () => switchLine('metro');
$('#izban').onclick = () => switchLine('izban');
async function init() {
  stations = localStations();
  try {
    const geo = await loadData('izban-track.geojson');
    trackSegments = geo.features;
    drawNetwork(geo, '#589bf1');
    for (const feature of trackSegments) {
      const {
        fromId,
        toId
      } = feature.properties;
      const coords = feature.geometry.coordinates;
      for (const [id, [lon, lat]] of [
          [fromId, coords[0]],
          [toId, coords.at(-1)]
        ]) {
        const station = stations.find(s => s.id === id);
        if (station) Object.assign(station, {
          lon,
          lat
        });
      }
    }
  } catch {
    toast('Ray hattı yüklenemedi. Haritayı web sunucusu üzerinden açın.')
  }
  Object.assign(lines.izban, {
    stations,
    features: trackSegments
  });
  fillSelects();
  loadSchedule();
  initMetro();
  async function refreshStations() {
    try {
      const updated = await fetchStations();
      if (!lines.izban.stations.every(s => updated.some(u => u.id === s.id))) return;
      lines.izban.stations = updated;
      if (mode !== 'izban') return;
      const values = [$('#from').value, $('#to').value];
      stations = updated;
      fillSelects();
      $('#from').value = values[0];
      $('#to').value = values[1];
      paintMap();
    } catch {
      /* Kayıtlı istasyonları kullan. */ }
  }
  refreshStations();
  setInterval(refreshStations, 15 * 60 * 1000);
  setInterval(() => {
    if (mode === 'metro' && metroDay !== metro.today()) loadSchedule();
    else if (schedule.length) drawSchedule();
  }, 5000);
}
$('#from').onchange = $('#to').onchange = $('#refresh').onclick = loadSchedule;
$('#swap').onclick = () => {
  const a = $('#from').value;
  $('#from').value = $('#to').value;
  $('#to').value = a;
  loadSchedule();
};

function setTrains(visible) {
  showTrain = visible;
  for (const [selector, pressed] of [
      ['#show-train', visible],
      ['#show-stops', !visible]
    ]) {
    $(selector).classList.toggle('active', pressed);
    $(selector).setAttribute('aria-pressed', String(pressed));
  }
  $('.legend').style.visibility = visible ? 'visible' : 'hidden';
  updateTrainMarkers(activeTrack);
}
$('#show-stops').onclick = () => setTrains(false);
$('#show-train').onclick = () => setTrains(true);
$('#fit').onclick = fitRoute;

function zoomBy(delta) {
  const center = map.getSize().divideBy(2);
  center.x += panelWidth() / 2;
  map.setZoomAround(center, map.getZoom() + delta);
}
$('#plus').onclick = () => zoomBy(1);
$('#minus').onclick = () => zoomBy(-1);
const sheetToggle = $('#sheet-toggle');

function setSheet(open) {
  $('main').classList.toggle('details', open);
  sheetToggle.setAttribute('aria-expanded', String(open));
  sheetToggle.querySelector('span').textContent = open ? 'Küçült' : 'Seferler';
  $('#panel').scrollTop = 0;
}
sheetToggle.onclick = () => setSheet(!$('main').classList.contains('details'));
const sheetHead = $('.sheet-head');
let swipeStart = null;
let dragged = false;
sheetHead.addEventListener('pointerdown', event => {
  if (!compactLayout.matches || !event.isPrimary) return;
  dragged = false;
  swipeStart = event.clientY;
  event.target.setPointerCapture(event.pointerId);
});
sheetHead.addEventListener('pointermove', event => {
  if (swipeStart === null || !event.isPrimary || Math.abs(event.clientY - swipeStart) < 28) return;
  dragged = true;
  setSheet(event.clientY < swipeStart);
  swipeStart = null;
});
for (const type of ['pointerup', 'pointercancel']) sheetHead.addEventListener(type, () => swipeStart = null);
sheetHead.addEventListener('click', event => {
  if (dragged && event.detail) {
    event.stopPropagation();
    dragged = false;
    return
  }
  if (event.target === sheetHead) sheetToggle.click();
}, true);
map.on('click', () => {
  if ($('main').classList.contains('details')) setSheet(false)
});
$('#mobile-map').onclick = () => {
  setSheet(false);
  const expanded = $('main').classList.toggle('expanded');
  const button = $('#mobile-map');
  button.title = expanded ? 'Seferlere dön' : 'Haritayı büyüt';
  button.setAttribute('aria-label', button.title);
  button.innerHTML = icon(expanded ? 'back' : 'expand');
};
new ResizeObserver(() => {
  map.invalidateSize();
  updateLimits()
}).observe($('#map'));
init();
