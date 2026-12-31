// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { addIzmirMap } from './map.js?v=11';
import { labelStations } from './station-labels.js';
import { planBus, busReports } from './eshot.js';
import { createFleet, pacedRequests } from './fleet.js?v=6';
import { createStopBoard } from './stop-board.js?v=12';
import { busPicker } from './bus-picker.js?v=14';
import { lineNotices } from './notices.js';
import { offline } from './saved-schedules.js';
import { createFavorites } from './favorites.js?v=18';
import { currentRoute } from './favorite-routes.js?v=18';
import { createTram, planTram } from './tramvay.js?v=15';
import { today, nowMs, DAY } from './clock.js';
import { position } from './rail.js';
import { createMetro } from './metro.js?v=17';
import { getTrack, interpolate } from './track.js';
import { dailySchedule, timetable, localStations, fetchStations } from './izban.js?v=18';
import { piers, activePiers, ferrySchedule, ferryPoint } from './izdeniz.js?v=12';
import { loadData } from './data.js?v=9';
import { transportLocations } from './locations.js?v=9';
import { scheduleAvailable, invalidFeed, coveredTrips } from './reliability.js?v=9';
const networks = transportLocations();

let stations = [],
  trackSegments = [],
  schedule = [],
  stationMarkers = [],
  routeLine = null,
  routeCasing = null,
  trainMarkers = new Map(),
  showTrain = true;
const $ = s => document.querySelector(s);
const showNotices=lineNotices($('#bus-notices'));
$('#bus-notices').ontoggle=event=>{
  if (event.target.open && compactLayout.matches) setSheet(true);
};
const city = L.latLngBounds([37.82, 26.23], [39.07, 27.78]);
const province = L.latLngBounds([37.78, 26.14], [39.42, 28.53]);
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
  maxBounds: province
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
  const west = map.unproject(map.project(province.getSouthWest(), z).subtract([panelWidth(), 0]), z);
  map.setMaxBounds(L.latLngBounds(west, province.getNorthEast()));
  $('#minus').disabled = z <= map.getMinZoom() + .001;
  $('#plus').disabled = z >= map.getMaxZoom();
}

function routePadding() {
  const mobile = compactLayout.matches;
  const panel = $('#panel').getBoundingClientRect();
  return {
    paddingTopLeft: L.point(mobile ? 44 : panel.right + 48, (mobile ? 80 : 104) + ($('#fleet').hidden ? 0 : 40)),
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
map.createPane('vessels').style.zIndex = 660;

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
  const path = busPaths[0] ?? routeLine;
  if (!path && isBus() && lines.eshot.scheduleOnly) {
    map.fitBounds(stations.map(s=>[s.lat,s.lon]),{...routePadding(),maxZoom:15,animate:false});
    return;
  }
  if (!path) return;
  const bounds = L.latLngBounds(path.getBounds().getSouthWest(),path.getBounds().getNorthEast());
  for (const other of busPaths.slice(1)) bounds.extend(other.getBounds());
  map.fitBounds(bounds, {
    ...routePadding(),
    maxZoom: 15,
    animate: false
  });
}

map.on('zoomend resize',()=>labelStations(map,stationMarkers,isFerry()));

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
  const names = new Set(), duplicates = new Set();
  if (isBus()) for (const s of stations) {
    if (names.has(s.name)) duplicates.add(s.name);
    names.add(s.name);
  }
  const options = stations.map(s => `<option value="${s.id}">${escapeHtml(s.name)}${duplicates.has(s.name) ? ' · '+s.id : ''}</option>`).join('');
  $('#from').innerHTML = $('#to').innerHTML = options;
  [$('#from').value, $('#to').value] = lines[mode].selection
}

function selectRoute() {
  return [stations.find(s => s.id === Number($('#from').value)), stations.find(s => s.id === Number($('#to').value))]
}

const transfers = {1:'Metro', 2:'İZBAN', 5:'İZBAN', 7:'Metro'};
let ferryNetwork, ferryRoute, ferryRefresh = 0, cancellations = [], partial = false;
let trams, tramPlan, busPlan, reports, busController, nextReport = 0;
let izbanRefresh=Infinity;
let busPaths = [];
const isBus = () => mode === 'eshot';
const isTram = () => mode === 'tramvay';
const isFerry = () => mode === 'izdeniz';

const requestBus = pacedRequests();
const fleet = createFleet(map,requestBus);
function pauseBuses() {
  fleet(null);
  busController?.abort();
  busController = reports = null;
  nextReport = 0;
}
const stopBoard = createStopBoard(map, networks, requestBus, key => {
  $('#to').value = key;
  loadSchedule();
}, visible => {
  if (visible) {
    pauseBuses();
    if ($('main').classList.contains('details')) setSheet(false);
  } else if (isBus()) {
    updateTrainMarkers(activeTrack);
  }
});

let nearby, planner, openingNearby = false;
const exploring=()=>nearby?.active || planner?.active;
function exitNearby(restore) {
  $('#panel').inert = false;
  if (restore) {
    buses.cancel();
    loadSchedule();
    $(isBus() ? '#near-open' : '#locate').focus({preventScroll:true});
  }
}

function openStation(stop,choice) {
  const next = stop.mode;
  if (next==='eshot') {
    const plan=planBus(lines.eshot,choice.from,choice.to,today());
    if (!plan || plan.pattern.stops[plan.board].id!==stop.code) return toast('Durak yönü doğrulanamadı.');
    nearby.close(false);
    $('#from').value=choice.from;
    $('#to').value=choice.to;
    loadSchedule();
    return;
  }
  const line = choice.tram ? trams.get(choice.tram) : lines[next];
  if (!line?.stations.some(s=>s.id===stop.code)) return toast('Durak artık aktif değil.');
  const destination = line.stations.find(s=>s.id===choice.to && s.id!==stop.code) ??
    line.stations.find(s=>s.id!==stop.code && String(s.id)===line.selection[1]) ??
    line.stations.find(s=>s.id!==stop.code);
  if (!destination) return;
  nearby.close(false);
  line.selection = [String(stop.code),String(destination.id)];
  if (choice.tram) {
    $('#tram-line').value = choice.tram;
    selectTramLine();
  }
  if (mode !== next) switchLine(next);
  else if (!choice.tram) {
    fillSelects();
    loadSchedule();
  }
  $('#to').focus({preventScroll:true});
}

async function openNearby() {
  if (openingNearby) return;
  if (!nearby) {
    openingNearby = true;
    try {
      const { createNearby } = await import('./nearby.js?v=18');
      nearby = createNearby(map,province,networks,requestBus,exitNearby,{
        buses,openStation,cityPlaces,ready:()=>networksReady,context:()=>{
          const [from,to]=selectRoute();
          return {lines,trams,metro,mode,from,to,tram:$('#tram-line').value,tramPlan,
            busPlan:railDay===today() ? busPlan : null};
        }
      });
    } catch {
      toast('Yakındaki duraklar yüklenemedi. Sayfayı yenileyin.');
      return;
    } finally {
      openingNearby = false;
    }
  }
  if (!exploring()) suspendRoute();
  nearby.open();
}

function suspendRoute() {
  pendingTram = false;
  requestId++;
  trainMarkers.forEach(m=>m.remove());
  trainMarkers.clear();
  buses.cancel();
  stopBoard.close();
  if ($('main').classList.contains('expanded')) $('#mobile-map').click();
  setSheet(false);
  pauseBuses();
  clearRoute();
  stopBoard.setRoute(null,[]);
  cityPlaces.setStations([],false);
  $('#panel').inert = true;
}
$('#near-open').onclick = $('#locate').onclick = openNearby;

$('#plan-open').onclick=async()=>{
  if (openingNearby || exploring()) return;
  openingNearby=true;
  try {
    const { createPlanner }=await import('./planner.js?v=18');
    planner ??= createPlanner(map,province,async()=>{
      await networksReady;
      let busStops,index;
      try {
        index=await buses.directory();
        busStops=await networks.buses(index);
      } catch { /* Rail and ferry planning can continue without ESHOT. */ }
      return {lines,trams,metro,index,busStops,preferredLine:isBus() ? lines.eshot.number : null,places:cityPlaces.destinations,
        nearby:networks.nearby,getBus:buses.getLine};
    },()=>{
      $('#panel').inert=false;
      loadSchedule();
      $('#plan-open').focus({preventScroll:true});
    });
    suspendRoute();
    planner.open();
  } catch {
    toast('Yolculuk planlayıcı yüklenemedi.');
  } finally {
    openingNearby=false;
  }
};

function clearRoute() {
  stationMarkers.forEach(m => m.remove());
  stationMarkers = [];
  routeLine?.remove();
  routeCasing?.remove();
  routeLine = routeCasing = null;
  for (const path of busPaths) path.remove();
  busPaths = [];
}
function paintMap(trip) {
  if (exploring()) return;
  clearRoute();
  const [from, to] = selectRoute();
  if (!from || !to) return;
  const ferry = isFerry();
  ferryRoute = trip;
  const plan = busPlan ?? tramPlan;
  if (isBus() && !lines.eshot.scheduleOnly) {
    busPaths = lines.eshot.patterns.map(p => L.polyline(p.points, {
      color:lines.eshot.color, weight:4, opacity:.38, interactive:false
    }).addTo(map));
  }
  const route = isTram() || isBus() ? plan?.route ?? [] : ferry ? (trip?.ids || []).map(id => stations.find(s => s.id === id)).filter(Boolean)
    : stations.filter(s => from.order >= to.order ? s.order <= from.order && s.order >= to.order : s.order >= from.order && s.order <= to.order).sort((a, b) => from.order >= to.order ? b.order - a.order : a.order - b.order);
  const track = !ferry || route.length === trip?.ids.length ? getTrack(route, plan?.segments ?? trackSegments) : null;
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
  } else if (!ferry && !isBus() && route.length > 1) toast('Bu güzergâh için ray geometrisi yüklenemedi.');
  const busStops = isBus() ? busPlan?.pattern.stops ?? stations.map(s => ({id:s.id,key:s.id})) : [];
  stopBoard.setRoute(isBus() ? lines.eshot : null,busStops);
  const physicalCodes = new Map(busStops.map(s => [s.key,s.id]));
  for (const s of plan?.markers ?? stations) {
    const code = physicalCodes.get(s.id);
    const endpoint = s.id === from.id || s.id === to.id,
      onRoute = isBus() ? route.some(p => p.key === s.id) : isTram() ? route.some(p => p.station.id === s.id) : route.includes(s);
    const transfer = isTram() || isBus() ? s.transfer : ferry ? transfers[s.id] : mode === 'metro' ? [5, 6].includes(s.id) : [21, 35].includes(s.id);
    const pin = L.divIcon({
      className: '',
      html: '<span class="station-pin ' + (transfer ? 'transfer ' : '') + (endpoint ? 'selected' : onRoute ? '' : 'outside') + '"></span>',
      iconSize: [24, 24]
    });
    const landing = ferry && track && endpoint ? track.coordinates[s === from ? 0 : track.coordinates.length-1] : s;
    const marker = L.marker([landing.lat, landing.lon], {
      icon: pin,
      endpoint,
      onRoute,
      label: s.name+(transfer && !(ferry || isTram() || isBus()) ? ' · Aktarma' : ''),
      name: escapeHtml(s.name) + (transfer ? ferry || isTram() || isBus() ? '<small>' + transfer + '</small>' : ' · Aktarma' : ''),
      title: isBus() ? s.name+' · '+code : s.name,
      side: ferry ? ([2,5].includes(s.id) ? 'top' : [1,3,4,1019].includes(s.id) ? 'left' : 'right') :
        s.lon > (from.lon + to.lon) / 2 ? 'left' : 'right',
      zIndexOffset: endpoint ? 700 : onRoute ? 100 : 0
    }).addTo(map);
    marker.on('click', () => {
      if (isBus()) return stopBoard.open({...s,code});
      if (s.id !== from.id) {
        $('#to').value = s.id;
        loadSchedule()
      }
    });
    stationMarkers.push(marker);
  }
  stationMarkers.sort((a, b) => Number(b.options.endpoint) - Number(a.options.endpoint) ||
    Number(b.options.onRoute) - Number(a.options.onRoute));
  labelStations(map,stationMarkers,ferry);
  cityPlaces.setStations(stationMarkers, ferry);
  activeTrack = track;
  updateTrainMarkers(track);
}

function fmtTime(ms) {
  return new Date(ms).toISOString().slice(11, mode === 'metro' && ms % 60000 ? 19 : 16);
}

function chooseCurrent() {
  const at = nowMs();
  const passed = [],
    upcoming = [];
  let previous;
  for (const train of schedule) {
    if (train.depart < at) {
      previous = train;
      if (train.arrive !== null && at < train.arrive) passed.push(train);
      continue;
    }
    if (upcoming.length >= 5 && train.depart - at > approachWindow) break;
    const point = isBus() && !train.stops ? null : isFerry() ? ferryPoint(train, at) : train.stops ? position(train, at) : train.depart === at && activeTrack ? interpolate(activeTrack, 0) : inboundPoint(train.depart, at);
    if (upcoming.length < 5 || point) upcoming.push({
      ...train,
      point
    });
  }
  if (isBus() && reports && Date.now()-reports.received < 45000) {
    const approaching = reports.upcoming.filter(bus => bus.depart >= at);
    if (approaching.length || reports.passed.length) {
      return {at,previous,upcoming:approaching.length ? approaching : upcoming,
        passed:reports.passed.filter(bus => bus.arrive > at),reported:!!approaching.length};
    }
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
function whenVisible() {
  return new Promise(resolve => document.addEventListener('visibilitychange',resolve,{once:true}));
}

async function loadApproaches(from, to, id) {
  const ordered = from.order > to.order ? stations : [...stations].reverse();
  const stop = ordered.findIndex(station => station.id === from.id);
  const upstream = ordered.slice(0, stop);
  const hubs = upstream.filter(s => [1, 4, 9, 34, 32, 45, 48].includes(s.id));
  const refs = [...new Set([...hubs.slice(-2).reverse(), upstream[0], upstream.at(-1)])];
  for (const ref of refs) {
    if (document.hidden) await whenVisible();
    if (id !== requestId || railDay!==today()) return;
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
  const previous = trainMarkers;
  trainMarkers = new Map();
  const active = isBus() && !offline() && !lines.eshot.scheduleOnly && showTrain && !document.hidden && !stopBoard.visible && !exploring();
  fleet(active ? lines.eshot : null,busPlan,active ? state ?? chooseCurrent() : null);
  if (isBus() || !showTrain || (!track && !isFerry()) || (!schedule.length && !reports)) {
    previous.forEach(m => m.remove());
    return;
  }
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
    if (!point) return;
    const text = (isFerry() ? (train.car ? 'Arabalı vapur' : 'Yolcu vapuru') : isTram() ? label.replace('tren', 'tramvay') : label) + ' · ' + from.name + ' ' + fmtTime(train.depart) + ' → ' + to.name + ' ' + fmtTime(train.arrive);
    let key = mode+'|'+kind+'|'+text;
    while (trainMarkers.has(key)) key += '|';
    const existing = previous.get(key);
    if (existing) {
      previous.delete(key);
      existing.setLatLng([point.lat,point.lon]);
      if (isFerry()) existing.getElement().firstElementChild.style.setProperty('--heading',point.heading+'deg');
      trainMarkers.set(key,existing);
      return;
    }
    const boat = isFerry() && L.divIcon({
      className: '',
      html: '<div class="train-symbol train-pin ' + (kind === 'following' ? 'secondary' : kind) +
        '" style="--heading:' + point.heading + 'deg"></div>',
      iconSize: [40,40]
    });
    const marker = L.marker([point.lat, point.lon], {
      pane: boat ? 'vessels' : 'markerPane',
      icon: boat || icon,
      zIndexOffset
    }).addTo(map);
    marker.bindTooltip(escapeHtml(text), {
      className: 'train-tip',
      direction: 'top',
      offset: [0, -22]
    });
    trainMarkers.set(key,marker);
  }
  for (const train of passed) {
    mark(train, train.point ?? (isFerry() ? ferryPoint(train, at) : train.stops ? position(train, at) : interpolate(track, (at - train.depart) / (train.arrive - train.depart))), 'passed');
  }
  upcoming.forEach((train, index) => {
    if (train.point) mark(train, train.point, index ? 'following' : 'next');
  });
  previous.forEach(m => m.remove());
}

let activeTrack = null,
  requestId = 0,
  loadingApproaches = false;
const times = t => (isTram() || isBus() ? '≈ ' : '') + fmtTime(t.depart) + ' ' + icon('arrow') + ' ' +
  (t.arrive === null ? '<span title="Varış saati doğrulanamadı">—</span>' : fmtTime(t.arrive));
const empty = message => '<div class="empty">' + message + '</div>';

function waitTime(ms) {
  const minutes = Math.ceil(ms / 60000);
  if (!minutes) return 'Şimdi';
  if (minutes < 60) return minutes + ' dk';
  return Math.floor(minutes / 60) + ' sa' + (minutes % 60 ? ' ' + minutes % 60 + ' dk' : '');
}

let lastSummary;
function showSummary(html) {
  if (lastSummary === html) return;
  $('#current-trip').innerHTML = html;
  lastSummary = html;
}

function drawSchedule() {
  const state = chooseCurrent();
  const {
    upcoming,
    previous,
    at
  } = state;
  if (isFerry()) {
    const target = upcoming[0] || state.passed.at(-1);
    if (target !== ferryRoute) paintMap(target);
  }
  const elapsed = previous ? Math.floor((at - previous.depart) / 60000) * 60000 : 0;
  const previousRow = previous ?
    `<div class="previous-trip"><span>${isBus() ? 'Önceki tarife' : 'Önceki sefer'} · ${fmtTime(previous.depart)}</span><span>${elapsed ? waitTime(elapsed)+' önce' : 'Az önce'}${isBus() ? '' : ' kalktı'}</span></div>` : '';
  const listed = upcoming.slice(0,5);
  if (state.reported && listed.length < 5) {
    const after = listed.at(-1).depart;
    listed.push(...schedule.filter(t => t.depart > after + 60000).slice(0,5-listed.length));
  }
  const rows = listed.map((train, index) => {
    const left = train.depart - at;
    const label = train.depart >= DAY ? 'Yarın · ' : '';
    const direction = isBus() ? (train.id ? (train.left ? train.left + ' durak kaldı' : 'Durakta') +
      (train.accessible ? ' · Erişilebilir' : '') + (train.bike ? ' · Bisiklet' : '') : 'Tarife tahmini') :
      tramPlan?.change ? 'Flamingo aktarmalı' : train.arrive === null ? 'Varış belirsiz' : isFerry() ? (train.car ? 'Arabalı vapur' : train.via.length ?
      escapeHtml(train.via.join(' → ')) + ' üzerinden' : train.ids.length ? 'Direkt vapur' : 'Yolcu vapuru') : train.terminal ? escapeHtml(train.terminal) + ' yönü' + (tramPlan?.platform ? ' · ' + tramPlan.platform + ' peronu' : '') : '';
    const detail = index ? (direction || 'Kalkış → Varış') : train.id && isBus() ? 'Yaklaşan otobüs' : 'Sıradaki sefer';
    return `<div class="trip ${index?'following':'trip-card'}">
      <span class="train-symbol${index?' secondary':''}" aria-hidden="true"></span>
      <div><b>${times(train)}</b><small>${label}${!index&&direction?'<span class="next-label">'+detail+'</span><span class="compact-direction">'+direction+'</span>':detail}</small>${!index&&direction?'<small class="direction">'+direction+'</small>':''}</div>
      <strong>${waitTime(left)}${left?' kaldı':''}</strong>
    </div>`;
  });
  const first = upcoming[0];
  const unavailable = first && !loadingApproaches && !first.point;
  let hint = '';
  if (isBus() && busPlan) {
    const message = lines.eshot.scheduleOnly ? 'Hat çizimi kayıtlı değil. Duraklar ve tarife gösteriliyor.' :
      offline() ? 'Çevrimdışı tarife. Canlı konumlar için internete bağlan.' :
      !busPlan.pattern.cuts ? 'Durak sırası doğrulanamadı. Saatler tarifeden alındı.' :
      state.reported ? 'Konumlar ' + Math.floor((Date.now()-reports.received)/1000) + ' sn önce alındı. Süreler tahmini.' :
      reports?.failed ? 'Durak verisi alınamadı. Saatler tarifeden hesaplandı.' :
      reports ? 'Yaklaşan araç doğrulanamadı. Saatler tarifeden hesaplandı.' : 'Araç konumları kontrol ediliyor…';
    const boarding = busPlan.pattern.stops[busPlan.board].id;
    hint = '<p class="position-note">Durak ' + boarding + ' · ' + message + '</p>';
  } else if (isFerry() && first && !activeTrack) {
    hint = '<p class="position-note">Bu seferin güzergâhı doğrulanamadı.</p>';
  } else if (isTram() && first) {
    const note = first.estimated ? 'Sefer sıklığına göre tahmini saatler.' : 'Tarifeye göre tahmini saatler.';
    hint = '<p class="position-note">' + note + (tramPlan.change ? ' Flamingo’da aktarma ve bekleme süresi hesaba katıldı.' : '') + '</p>';
  } else if (!isFerry() && unavailable) {
    hint = '<p class="position-note">Sıradaki trenin konumu henüz tahmin edilemiyor.</p>';
  }
  const warning = mode === 'metro' && metro.hasMismatch && first ? '<p class="position-note">Saatler tahminidir. Bazı saatlerde işletmenin duyurduğu sefer sıklığı farklıdır.</p>' : '';
  const notices = cancellations.filter(t => t.depart >= at - 1800000 && t.depart <= (upcoming[4]?.depart ?? DAY*2))
    .map(t => '<p class="cancellation">' + (t.depart >= DAY ? 'Yarın ' : '') + fmtTime(t.depart) + ' seferi iptal edildi.' +
      (t.reason ? ' ' + escapeHtml(t.reason) : '') + '</p>').join('');
  const incomplete = partial ? '<p class="position-note">Bazı sefer bilgileri alınamadı. Yenilemeyi dene.</p>' : '';
  const noTrips = isBus() ? (busPlan ? 'Bu tarih için geçerli otobüs seferi bulunamadı.' :
    'Bu yönde doğrudan sefer bulunamadı. Başka bir durak seçin.') : isFerry() ? 'Bu iskeleler arasında uygun sefer bulunamadı.' :
    isTram() ? (tramPlan ? 'Bu tarih için geçerli tramvay seferi bulunamadı.' : 'Bu yönde doğrudan sefer yok. Tek yönlü durakları kontrol edin.') :
    mode === 'metro' ? 'Bu tarih için geçerli Metro seferi bulunamadı.' : 'Bugün için başka İZBAN kalkışı bulunamadı. Yarınki tarife henüz doğrulanmadı.';
  const invalid = !calendarValid;
  const summary = (invalid && rows.length ? '<p class="cancellation">'+invalidFeed+'</p>' : '') + previousRow + notices + incomplete +
    (rows.length ? rows[0] + hint + warning + rows.slice(1).join('') : empty(invalid ? invalidFeed : noTrips));
  showSummary(summary);
  updateTrainMarkers(activeTrack, state);
}
async function loadFerries(from, to, id, refresh) {
  const date=railDay;
  const current=()=>id===requestId && date===today();
  ferryRefresh = Date.now() + 120000;
  const at = nowMs();
  const show = result => {
    if (!current()) return false;
    displayFerries(result, from);
    return true;
  };
  const result = await ferrySchedule(from, to, stations, trackSegments, date, at, refresh, undefined, show, current);
  if (result && current()) {
    partial = result.partial;
    drawSchedule();
  }
}

function displayFerries(result, from) {
  schedule = result.trips.filter(t => !t.cancelled);
  cancellations = result.trips.filter(t => t.cancelled);
  partial = result.partial;
  approachWindow = 3600000;
  for (const option of $('#to').options) {
    const id = Number(option.value);
    option.disabled = id === from.id || (!partial && result.destinations.size > 0 && !result.destinations.has(id));
  }
  drawSchedule();
}

async function loadSchedule(event) {
  if (exploring()) return;
  if (isBus() && lines.eshot.scheduleOnly && !offline() && !lines.eshot.restoring) {
    restoreBusLine(lines.eshot);
  }
  const [from, to] = selectRoute();
  if (!from || !to) return;
  if (isFerry() && from === to) {
    const last = lines.izdeniz.selection[0];
    $('#to').value = last !== String(from.id) ? last : stations.find(s => s !== from).id;
    return loadSchedule();
  }
  if (isFerry()) lines.izdeniz.selection = [String(from.id), String(to.id)];
  const id = ++requestId;
  busController?.abort();
  busController = null;
  reports = null;
  railDay = today();
  izbanRefresh=Infinity;
  calendarValid = scheduleAvailable(mode,{lines,metro,trams},railDay);
  $('main').classList.toggle('schedule-only',isBus() && (offline() || !!lines.eshot.scheduleOnly));
  busPlan = isBus() ? planBus(lines.eshot,from.id,to.id,railDay) : null;
  showNotices(isBus() ? lines.eshot.number : null);
  tramPlan = isTram() ? planTram(lines.tramvay, from.id, to.id, railDay) : null;
  if (isTram()) lines.tramvay.selection = [String(from.id), String(to.id)];
  favorites.sync();
  cancellations = [];
  partial = false;
  if (isFerry()) {
    for (const option of $('#to').options) {
      option.disabled = false;
    }
  }
  schedule = [];
  approaches = [];
  approachWindow = 0;
  loadingApproaches = false;
  paintMap();
  if (from.id === to.id) {
    showSummary(empty('Kalkış ve varış için farklı istasyonlar seçin.'));
    return;
  }
  if (isBus()) {
    schedule = coveredTrips(busPlan?.trips ?? [],calendarValid);
    approachWindow = Math.max(0,...schedule.map(t => t.depart-t.start));
    drawSchedule();
    if (busPlan?.pattern.cuts) refreshBuses();
    return;
  }
  if (mode === 'metro' || isTram()) {
    const trips = isTram() ? tramPlan?.trips ?? [] : metro.departures(from,to,railDay);
    schedule = coveredTrips(trips,calendarValid);
    approachWindow = Math.max(0, ...schedule.map(t => t.depart - t.start));
    drawSchedule();
    return;
  }
  showSummary(empty('Sefer saatleri yükleniyor…'));
  try {
    const refresh = event?.currentTarget === $('#refresh') || event?.type==='online';
    if (isFerry() && refresh && !ferryNetwork) initFerries();
    if (isFerry()) return await loadFerries(from, to, id, refresh);
    const rows = await timetable(from, to, refresh);
    if (id !== requestId) return;
    if (railDay!==today()) return loadSchedule();
    izbanRefresh=Date.now()+15*60000;
    schedule = dailySchedule(rows);
    const origin = from.order > to.order ? stations[0] : stations.at(-1);
    loadingApproaches = !!(rows.length && activeTrack && origin.id !== from.id);
    drawSchedule();
    if (loadingApproaches) loadApproaches(from, to, id);
  } catch {
    if (id !== requestId) return;
    schedule = [];
    if (mode==='izban') izbanRefresh=Date.now()+60000;
    showSummary(empty(offline() ? 'Bugün için bu yönde kayıtlı tarife yok. İnternete bağlanıp yeniden dene.' :
      'Sefer saatleri alınamadı. Yenile düğmesiyle tekrar deneyebilirsin.'));
  }
}
const railSource = $('.source span').textContent;
const lines = {
  izdeniz: {
    stations: piers(),
    features: [],
    selection: ['3', '5'],
    color: '#007f86',
    title: 'İZDENİZ',
    url: 'https://acikveri.bizizmir.com/tr/dataset/vapur-hareket-saatleri'
  },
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
  metro, railDay, calendarValid=true;

function switchLine(next) {
  buses.cancel();
  pendingTram = false;
  if (mode === next || !lines[next]?.stations) return;
  stopBoard.close();
  lines[mode].selection = [$('#from').value, $('#to').value];
  mode = next;
  const line = lines[next];
  stations = line.stations;
  trackSegments = line.features ?? [];
  $('main').classList.toggle('eshot', isBus());
  $('#bus-line').hidden = !isBus();
  updateEdges();
  $('main').classList.toggle('tramvay', isTram());
  $('#tram-line').hidden = !isTram();
  $('main').classList.toggle('metro', mode === 'metro');
  $('main').classList.toggle('izdeniz', isFerry());
  if (isFerry()) {
    if (!ferryNetwork) initFerries();
    if (!offline() && !piersRequested) refreshPiers();
  }
  $('#show-stops').lastChild.textContent = isBus() || isTram() ? 'Duraklar' : isFerry() ? 'İskeleler' : 'İstasyonlar';
  $('#show-train').innerHTML = isBus() ? icon('bus') + 'Canlı otobüsler' : isTram() ? icon('train') + 'Tahmini tramvaylar' : isFerry() ? 'Tahmini vapurlar' : icon('train') + 'Tahmini trenler';
  $('.legend span').lastChild.textContent = isBus() || isTram() ? 'Durak' : isFerry() ? 'İskele' : 'İstasyon';
  $('.source span').textContent = isBus() ?
    'Yaklaşan tüm otobüsleri görmek için haritada bir durağa dokun. Diğer hatların durakları için yakınlaştır. Bildirilen konumların GPS ölçüm zamanı bilinmiyor. Süreler ve varışlar tarifeden tahmin edilir. Yakın aktarmalar yürüyüş gerektirebilir.' : isTram() ?
    'Kalan süre seçilen duraktan kalkışa göredir. Saatler ve konumlar tahminidir. Gecikmeler ve iptaller gösterilmez. Aktarmalar yürüyüş gerektirebilir.' : isFerry() ?
    'Süreler seçtiğin iskeleden kalkışa kalan zamanı gösterir. Vapur konumları tarifeden tahmin edilir. Yalnızca bildirilen iptaller gösterilir. İZBAN ve Metro bağlantıları yürüyüş gerektirebilir.' : railSource;
  for (const button of document.querySelectorAll('.modes button')) {
    button.setAttribute('aria-pressed', String(button.id === next));
  }
  $('.line-banner').src = 'assets/banners/' + mode + '.svg?v=banners-2';
  $('.line-banner').alt = 'İzmir Ulaşım — ' + (isBus() ? 'ESHOT ' + line.number : line.title);
  document.title = $('.line-banner').alt;
  $('.source a').href = line.url;
  $('.source a').textContent = isTram() ? 'Tram İzmir · Sefer planı ↗' : mode === 'metro' ? 'İzmir Metro · Sefer planı ↗' : 'İzmir Büyükşehir Belediyesi · Açık Veri ↗';
  fillSelects();
  loadSchedule();
}

const buses = busPicker(networks.connections, line => {
  if (nearby?.active) {
    nearby.close(false);
    setTrains(true);
  }
  lines.eshot = Object.assign(line, {
    color:'#087952',url:'https://acikveri.bizizmir.com/tr/dataset/hattin-duraga-yaklasan-otobusleri'
  });
  if (!isBus()) switchLine('eshot');
  else {
    stations = line.stations;
    fillSelects();
    loadSchedule();
  }
  document.title = $('.line-banner').alt = 'İzmir Ulaşım — ESHOT ' + line.number;
  requestAnimationFrame(() => { if (isBus() && !exploring()) fitRoute(); });
}, toast);

const favorites=createFavorites({
  current() {
    const [from,to]=selectRoute();
    return currentRoute({mode,from,to,tram:$('#tram-line').value,tramPlan,busPlan,lines});
  },
  async context(route) {
    await networksReady;
    if (route.mode==='eshot' && lines.eshot?.number!==route.line) {
      const eshot=await buses.getLine(route.line);
      return {lines:{...lines,eshot},trams,metro};
    }
    return {lines,trams,metro};
  },
  activate(route,{line,selection}) {
    buses.cancel();
    pendingTram=false;
    stopBoard.close();
    setSheet(false);
    line.selection=selection;
    if (route.mode==='eshot') return buses.activate(line);
    if (route.mode==='tramvay') {
      $('#tram-line').value=route.line;
      selectTramLine();
      if (isTram()) return;
    }
    if (mode!==route.mode) return switchLine(route.mode);
    fillSelects();
    loadSchedule();
  }
});

$('#eshot').onclick = () => {
  pendingTram = false;
  if (lines.eshot) switchLine('eshot');
  else buses.openLine('446',21056);
};

async function refreshBuses() {
  if (offline() || document.hidden || stopBoard.visible || exploring() || !busPlan?.pattern.cuts) return;
  const controller = busController = new AbortController();
  nextReport = Date.now()+30000;
  const timeout = setTimeout(() => controller.abort(),25000);
  try {
    const result = await busReports(busPlan,controller.signal,nowMs,requestBus);
    if (controller !== busController || !isBus() || document.hidden || railDay!==today()) return;
    reports = result;
    drawSchedule();
  } finally {
    clearTimeout(timeout);
  }
}
document.addEventListener('visibilitychange', () => {
  if (!isBus() || exploring()) return;
  if (document.hidden) {
    pauseBuses();
  } else if (railDay !== today()) loadSchedule();
  else if (!stopBoard.visible) {
    updateTrainMarkers(activeTrack);
    refreshBuses();
  }
});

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
function selectTramLine() {
  const line = trams.get($('#tram-line').value);
  lines.tramvay = line;
  $('main').style.setProperty('--tram', line.color === '#F39200' ? '#ad5300' : line.color);
  if (!isTram()) return;
  stations = line.stations;
  $('.line-banner').alt = document.title = 'İzmir Ulaşım — ' + line.title;
  fillSelects();
  loadSchedule();
}

let networksReady, tramLoading, pendingTram = false;
async function initTram() {
  try {
    const [feed, geo] = await Promise.all(['tramvay-schedule.json', 'tramvay-track.geojson'].map(loadData));
    trams = createTram(feed, geo.features);
    networks.register('tramvay',[...trams.values()].flatMap(line=>line.stations));
    for (const [key, line] of trams) {
      const ids = line.patterns[0].ids;
      line.selection = [String(ids[0]), String(ids[0] === ids.at(-1) ? 45 : ids.at(-1))];
      line.url = 'https://www.tramizmir.com/sefer-plani';
      $('#tram-line').add(new Option(line.title, key));
    }
    L.geoJSON(geo, {
      interactive: false,
      style: f => {
        const id = f.properties.direction;
        return {
          color:feed.directions.find(d => d.id === id).color,
          weight:3.5, opacity:.36, lineCap:'round',
          dashArray:id === 6 ? '6 8' : null
        };
      }
    }).addTo(map).bringToBack();
    selectTramLine();
  } catch {
    tramLoading = null;
    toast('Tramvay verileri yüklenemedi. Tramvay sekmesine tekrar dokunun.');
  }
}
$('#tram-line').onchange = selectTramLine;
$('#tramvay').onclick = async () => {
  pendingTram = true;
  await (tramLoading ??= initTram());
  if (pendingTram) switchLine('tramvay');
};

async function initMetro() {
  try {
    const [feed, geo] = await Promise.all(['metro-schedule.json', 'metro-track.geojson'].map(loadData));
    metro = createMetro(feed, geo.features);
    lines.metro.stations = metro.stations;
    networks.register('metro',metro.stations);
    lines.metro.features = geo.features;
    drawNetwork(geo, '#ce7587');
    $('#metro').disabled = false;
  } catch {
    toast('Metro verileri yüklenemedi. Sayfayı yenileyin.')
  }
}
let loadingFerries = false;
async function initFerries() {
  if (loadingFerries) return;
  loadingFerries = true;
  const line = lines.izdeniz;
  try {
    const geo = await loadData('izdeniz-track.geojson');
    if (!geo.features?.length) throw Error('Missing ferry routes');
    const local = piers(geo.features);
    ferryNetwork = L.geoJSON(geo, {interactive:false, style:{
      color:'#268e96', weight:2.2, opacity:.38, dashArray:'5 6'
    }}).addTo(map).bringToBack();
    line.features = geo.features;
    for (const pier of line.stations) {
      const landing = local.find(p => p.id === pier.id);
      if (landing) Object.assign(pier, {lat:landing.lat, lon:landing.lon});
    }
    networks.register('izdeniz',line.stations);
    if (isFerry()) {
      trackSegments = line.features ?? [];
      loadSchedule();
    }
  } catch {
    if (isFerry()) toast('Vapur rotaları yüklenemedi. Sefer saatlerini görüntüleyebilirsin.');
  } finally {
    loadingFerries = false;
  }
}

let piersRequested = false;
async function refreshPiers() {
  piersRequested = true;
  const line = lines.izdeniz;
  try {
    const updated = await activePiers(line.features);
    if (updated.length < 2) return;
    if (updated.length === line.stations.length && updated.every((s,i) =>
      s.id === line.stations[i].id && s.name === line.stations[i].name)) return;
    line.stations = updated;
    networks.register('izdeniz',updated);
    if (!line.selection.every(id => updated.some(p => p.id === Number(id)))) {
      line.selection = updated.slice(0,2).map(p => String(p.id));
    }
    if (isFerry()) {
      stations = updated;
      fillSelects();
      loadSchedule();
    }
  } catch {
    piersRequested = false;
    // Keep the bundled pier list when the municipality service is offline.
  }
}
$('#izdeniz').onclick = () => switchLine('izdeniz');
$('#metro').onclick = () => switchLine('metro');
$('#izban').onclick = () => switchLine('izban');
async function init() {
  stations = localStations();
  Object.assign(lines.izban, {stations, features:trackSegments});
  fillSelects();
  networks.register('izdeniz',lines.izdeniz.stations);
  networks.register('izban',stations);
  tramLoading = initTram();
  const railTrack = loadData('izban-track.geojson');
  networksReady = Promise.allSettled([initFerries(),initMetro(),tramLoading,railTrack]);
  const railStations = stations;
  try {
    const geo = await railTrack;
    lines.izban.features = geo.features;
    drawNetwork(geo, '#589bf1');
    for (const feature of geo.features) {
      const {
        fromId,
        toId
      } = feature.properties;
      const coords = feature.geometry.coordinates;
      for (const [id, [lon, lat]] of [
          [fromId, coords[0]],
          [toId, coords.at(-1)]
        ]) {
        const station = railStations.find(s => s.id === id);
        if (station) Object.assign(station, {
          lon,
          lat
        });
      }
    }
  } catch {
    toast('Ray hattı yüklenemedi. Haritayı web sunucusu üzerinden açın.')
  }
  networks.register('izban',railStations);
  if (mode === 'izban') {
    trackSegments = lines.izban.features;
    loadSchedule();
  }
  async function refreshStations() {
    try {
      const updated = await fetchStations();
      if (!lines.izban.stations.every(s => updated.some(u => u.id === s.id))) return;
      lines.izban.stations = updated;
      networks.register('izban',updated);
      if (mode !== 'izban' || exploring()) return;
      const values = [$('#from').value, $('#to').value];
      stations = updated;
      fillSelects();
      $('#from').value = values[0];
      $('#to').value = values[1];
      paintMap();
    } catch {
      /* Kayıtlı istasyonları kullan. */ }
  }
  let stationsDue = 0;
  function tick() {
    if (document.hidden || exploring()) return;
    if (!offline() && mode === 'izban' && Date.now() >= stationsDue) {
      stationsDue = Date.now() + 15 * 60 * 1000;
      refreshStations();
    }
    if (railDay !== today() || (mode==='izban' && Date.now()>=izbanRefresh)) loadSchedule();
    else if (isBus() && !stopBoard.visible) {
      if (busPlan?.pattern.cuts && Date.now() >= nextReport) refreshBuses();
      if (busPlan) drawSchedule();
    } else if (isFerry() && Date.now() >= ferryRefresh) {
      const [from,to] = selectRoute();
      const id = ++requestId;
      loadFerries(from,to,id,false).catch(() => {
        if (requestId !== id) return;
        partial = true;
        drawSchedule();
      });
    } else if (!isBus() && schedule.length) drawSchedule();
  }
  let timer;
  function resume() {
    clearInterval(timer);
    if (document.hidden) return;
    tick();
    timer = setInterval(tick,5000);
  }
  document.addEventListener('visibilitychange',resume);
  resume();
}
$('#from').onchange = $('#to').onchange = $('#refresh').onclick = loadSchedule;
window.addEventListener('offline',()=>{
  pauseBuses();
  if (!exploring()) loadSchedule();
});
window.addEventListener('online',event=>{
  if (isFerry() && !piersRequested) refreshPiers();
  loadSchedule(event);
});
async function restoreBusLine(previous) {
  previous.restoring=true;
  try {
    const line=await buses.getLine(previous.number);
    if (previous!==lines.eshot || line.scheduleOnly || offline()) return;
    Object.assign(previous,line,{scheduleOnly:false,selection:previous.selection});
    if (isBus()) {
      stations=previous.stations;
      loadSchedule();
    }
  } catch { /* Retry on the next timetable request. */ }
  finally { previous.restoring=false; }
}
$('#swap').onclick = () => {
  if (isBus() && busPlan && busPlan.board === 0 && busPlan.exit === busPlan.pattern.stops.length-1) {
    const reverse = lines.eshot.patterns.find(p => p !== busPlan.pattern);
    if (!reverse) return toast('Bu hat için ayrı bir dönüş yönü yok.');
    $('#from').value = reverse.stops[0].key;
    $('#to').value = reverse.stops.at(-1).key;
    return loadSchedule();
  }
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
  if (!open) $('#bus-notices').open=false;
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
  stopBoard.close();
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
