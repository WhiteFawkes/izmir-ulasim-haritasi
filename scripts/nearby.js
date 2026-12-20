// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { locateDevice } from './locations.js';
import { fetchArrivals } from './stop-board.js?v=6';
import { walkingLabel, walkingService } from './walking.js?v=7';

import { departures, directions, departureLabel, nowMs } from './near-departures.js';

const modes={
  izban:['İZBAN','#0965df','izban-train'],metro:['Metro','#cf2544','metro-train'],
  tramvay:['Tramvay','#ac145b','tram'],izdeniz:['İZDENİZ','#007f86','ferry'],
  eshot:['ESHOT','#087952','bus']
};
const hint = card => card.stop.mode==='eshot' ? 'Yaklaşan otobüsler için dokunun' : 'Seferler için dokunun';

// Keep only one lookup in flight. A newly opened card gets the next slot.
export function arrivalQueue(request,display) {
  const cache = new Map();
  let codes = [], timer, current;
  function cancel() {
    clearTimeout(timer);
    current?.abort();
    current = null;
  }
  async function run() {
    if (current || !codes.length) return;
    clearTimeout(timer);
    const code = codes.find(id => !(cache.get(id)?.until > Date.now()));
    if (code === undefined) {
      timer = setTimeout(run,Math.max(0,Math.min(...codes.map(id => cache.get(id).until))-Date.now()));
      return;
    }
    const controller = current = new AbortController();
    const timeout = setTimeout(() => controller.abort(),24000);
    let rows;
    try {
      rows = await fetchArrivals(code,controller.signal,request);
    } catch {
      rows = null;
    } finally {
      clearTimeout(timeout);
    }
    if (controller !== current) return;
    current = null;
    const time = Date.now();
    const entry = {rows,time,until:time+(rows ? 30000 : 60000)};
    cache.set(code,entry);
    if (codes.includes(code)) display(code,entry);
    run();
  }
  return {
    watch(list) {
      codes = [...new Set(list)];
      for (const code of codes) {
        const entry = cache.get(code);
        if (entry?.until > Date.now()) display(code,entry);
      }
      run();
    },
    stop(clear = false) {
      cancel();
      codes = [];
      if (clear) cache.clear();
    }
  };
}

export function createNearby(map,bounds,networks,request,onExit,{buses,openStation,ready,context}) {
  const $ = selector => document.querySelector(selector);
  const main = $('main'), panel = $('#near-panel'), list = $('#near-list'), info = $('#near-info');
  const manual = $('#near-manual'), head = $('#near-head');
  const clock = new Intl.DateTimeFormat('tr-TR',{timeZone:'Europe/Istanbul',timeStyle:'medium'});
  const cards = new Map(), layer = L.layerGroup();
  const surroundingPins = L.layerGroup();
  const queue = arrivalQueue(request,display);
  let filter = 'all', refreshTimer, locations, origin, selected, saved, startY, accuracy, picking;
  let generation = 0, radius = 500;
  const walking = walkingService();
  const walkMode = $('#walk-mode'), detail = $('#walk-detail');
  const path = L.layerGroup(), routes = new Map();
  let walkingRequest, ranked = false, originalInfo, airOrder = [], overview, entrancePin;

  function clearPath() {
    if (entrancePin) entrancePin.pin.setLatLng(entrancePin.stop);
    entrancePin = null;
    walkingRequest?.abort();
    walkingRequest = null;
    path.clearLayers();
    path.remove();
    detail.hidden = true;
    panel.classList.remove('routing','walk-failed');
    for (const card of cards.values()) card.section.hidden = false;
  }
  function stopWalking() {
    clearPath();
    ranked = false;
    overview = null;
    routes.clear();
    walkMode.textContent = 'Yürüyüş';
    panel.classList.remove('ranked');
  }
  function reorder(results) {
    const scores = new Map(results.map(s => [s.code,s]));
    const sorted = [...scores.keys(),...airOrder.filter(code => !scores.has(code))];
    for (const [i,code] of sorted.entries()) {
      const card = cards.get(code), score = scores.get(code);
      card.preview = i < 3;
      card.meters.textContent = score ? walkingLabel(score) :
        Math.round(card.stop.distance)+' m'+(ranked ? ' kuş uçuşu' : '');
      card.button.setAttribute('aria-expanded','false');
      if (!card.preview) {
        card.until = 0;
        card.arrivals.textContent = hint(card);
      }
      else if (!card.arrivals.childElementCount) card.arrivals.textContent = 'Seferler sorgulanıyor…';
      list.append(card.section);
      cards.delete(code);
      cards.set(code,card);
    }
    if (sorted.length) select(sorted[0],true,true);
  }
  function returnToList() {
    clearPath();
    if (overview) map.setView(overview.center,overview.zoom,{animate:false});
    overview = null;
    watch();
    const card = cards.get(selected);
    if (card) {
      card.button.setAttribute('aria-expanded','false');
      list.scrollTop = card.section.offsetTop;
      card.button.focus({preventScroll:true});
    }
  }
  function drawPath(route,card) {
    if (route.entrance) {
      entrancePin = card;
      card.pin.setLatLng(route.points.at(-1));
    }
    if (route.points.length < 2) return focus(card.pin.getLatLng(),17);
    const options = {interactive:false,lineCap:'round'};
    path.addTo(map);
    L.polyline(route.points,{...options,color:'white',weight:9}).addTo(path);
    const line = L.polyline(route.points,{...options,color:'#0868de',weight:6,dashArray:'1 10'}).addTo(path);
    card.pin.bringToFront();
    const bounds = line.getBounds().extend(origin).extend(card.pin.getLatLng());
    const rect = panel.getBoundingClientRect();
    map.fitBounds(bounds,{paddingTopLeft:[rect.left ? rect.right+60 : 50,70],
      paddingBottomRight:[70,60],maxZoom:17,animate:false});
    const top = L.latLng(bounds.getNorth(),bounds.getCenter().lng);
    L.tooltip({permanent:true,direction:'top',offset:[0,-20],className:'walk-tip'})
      .setLatLng(top).setContent(walkingLabel(route)).addTo(path);
  }
  function showWalk(card) {
    clearPath();
    overview ??= {center:map.getCenter(),zoom:map.getZoom()};
    size('mid');
    panel.classList.add('routing');
    detail.hidden = false;
    for (const other of cards.values()) other.section.hidden = card !== other;
    list.scrollTop = 0;
    $('#walk-back').focus({preventScroll:true});
    const route = routes.get(card.stop.key);
    const note = $('#walk-note');
    if (!route) {
      panel.classList.add('walk-failed');
      $('#walk-time').textContent = 'Rota bulunamadı';
      note.textContent = 'Yaya bağlantısı doğrulanamadı. Mesafe kuş uçuşudur.';
      focus(card.stop,16);
      return;
    }
    drawPath(route,card);
    $('#walk-time').textContent = walkingLabel(route);
    const gaps = [];
    if (route.originGap >= 2) gaps.push('başlangıçta '+Math.round(route.originGap)+' m');
    if (route.stopGap >= 2) gaps.push('durakta '+Math.round(route.stopGap)+' m');
    const access = card.stop.mode==='eshot' ? '' : route.entrance ? 'İstasyon girişine kadar. ' : 'Yakındaki yola kadar. ';
    note.textContent = access + (route.steps ? 'Merdiven var. ' : '') + (gaps.length ?
      'Yola uzaklık süreye dahil değil ('+gaps.join(', ')+').' : 'Süre yol ağı üzerinden tahmin edilir.');
  }

  async function compareWalks() {
    const current = walkingRequest = new AbortController();
    const timeout = setTimeout(() => current.abort(),20000);
    info.textContent = 'Yürüyüş süreleri cihazınızda hesaplanıyor…';
    walkMode.textContent = 'Vazgeç';
    try {
      const results = await walking.compare(origin,airOrder,current.signal);
      if (walkingRequest !== current) return;
      if (!results.length) {
        stopWalking();
        info.textContent = 'Yaya bağlantısı bulunamadı. Kuş uçuşu mesafeler gösteriliyor.';
        return;
      }
      for (const route of results) routes.set(route.code,route);
      ranked = true;
      panel.classList.add('ranked');
      walkMode.textContent = 'Kuş uçuşu';
      info.textContent = 'Yürüyüş süresine göre · '+results.length+'/'+airOrder.length+' durak. Rota için durağa dokunun.';
      reorder(results);
    } catch {
      if (walkingRequest !== current) return;
      stopWalking();
      info.textContent = 'Yaya ağı yüklenemedi. Kuş uçuşu mesafeler gösteriliyor.';
    } finally {
      clearTimeout(timeout);
      if (walkingRequest === current) walkingRequest = null;
    }
  }
  walkMode.onclick = () => {
    if (ranked || walkingRequest) {
      stopWalking();
      info.textContent = originalInfo;
      reorder([]);
    } else compareWalks();
  };
  $('#walk-back').onclick = returnToList;

  function size(value) {
    main.dataset.nearSize = value;
    map.invalidateSize({pan:false});
    if (value === 'small') list.scrollTop = 0;
  }
  function reset() {
    generation++;
    stopWalking();
    walkMode.hidden = true;
    airOrder = [];
    queue.stop();
    clearTimeout(refreshTimer);
    layer.clearLayers();
    surroundingPins.clearLayers();
    cards.clear();
    list.replaceChildren();
    origin = selected = accuracy = null;
    picking = false;
    manual.setAttribute('aria-pressed','false');
    main.classList.remove('picking');
    size('mid');
  }
  function pick(reason = '') {
    reset();
    picking = true;
    manual.setAttribute('aria-pressed','true');
    main.classList.add('picking');
    info.textContent = reason+' Haritada bir noktaya dokunun.';
  }
  async function locate() {
    reset();
    const id = generation;
    info.textContent = 'Konumunuz alınıyor…';
    try {
      const point = await locateDevice();
      if (id === generation) search(L.latLng(point),point.accuracy);
    } catch (error) {
      if (id === generation) pick(error.message);
    }
  }
  function focus(point,zoom) {
    const width = panel.getBoundingClientRect().left ? panel.getBoundingClientRect().right : 0;
    map.setView(map.unproject(map.project(point,zoom).subtract([width/2,0]),zoom),zoom,{animate:false});
  }
  function surroundings() {
    surroundingPins.clearLayers();
    if (!origin || !locations || !['all','eshot'].includes(filter) || map.getZoom()<15) return;
    const view = map.getBounds();
    for (const {code,lat,lng} of locations.within(view.getSouth(),view.getWest(),view.getNorth(),view.getEast())) {
      if (cards.has('eshot/'+code)) continue;
      L.circleMarker([lat,lng],{radius:4,weight:1,color:'#8897a2',opacity:.6,
        fillColor:'white',fillOpacity:.7,interactive:false}).addTo(surroundingPins);
    }
  }
  map.on('moveend',surroundings);
  async function updateBoard(card) {
    if (card.loading || card.until>Date.now()) return;
    card.loading = true;
    const {stop,arrivals,links} = card;
    try {
      const rows = await departures(stop,context());
      if (cards.get(stop.key)!==card || document.hidden || (!card.preview && selected!==stop.key)) return;
      const at = nowMs();
      const upcoming = rows.filter(row=>row.depart>=at);
      for (const link of links.children) {
        link.hidden = upcoming.some(item=>item.title===link.textContent);
      }
      arrivals.replaceChildren();
      if (!upcoming.length) arrivals.textContent = 'Yaklaşan sefer bulunamadı.';
      for (const item of upcoming) {
        const row = button('',()=>openStation(stop,item));
        const title = document.createElement('span'), time = document.createElement('strong');
        title.textContent = item.title;
        time.textContent = departureLabel(item.depart,at);
        row.append(title,time);
        arrivals.append(row);
      }
      if (upcoming.length) {
        const note = document.createElement('small');
        note.textContent = stop.mode==='izdeniz' ? 'İskele tarifesi' : 'Tarifeye göre tahmini kalkış';
        arrivals.append(note);
      }
    } catch {
      for (const link of links.children) link.hidden = false;
      arrivals.textContent = 'Seferler alınamadı.';
    } finally {
      card.loading = false;
      card.until = Date.now()+15000;
    }
  }
  function watch() {
    clearTimeout(refreshTimer);
    if (document.hidden || !cards.size) return;
    const visible = [...cards.values()].filter(c=>c.stop.key===selected || (detail.hidden && c.preview));
    const busCodes = [];
    for (const card of visible) {
      if (card.stop.mode==='eshot') {
        if (card.stop.key===selected) busCodes.unshift(card.stop.code);
        else busCodes.push(card.stop.code);
      } else updateBoard(card);
    }
    if (busCodes.length) queue.watch(busCodes);
    else queue.stop();
    if (visible.length>busCodes.length) refreshTimer = setTimeout(watch,20000);
  }
  function select(code,fromMap,initial = false) {
    const old = cards.get(selected);
    if (old) {
      old.pin.closeTooltip();
      old.button.setAttribute('aria-expanded','false');
      old.pin.setStyle({radius:7,fillColor:'white',color:modes[old.stop.mode][1]});
    }
    selected = code;
    const card = cards.get(code);
    card.button.setAttribute('aria-expanded',String(!initial));
    if (old && old !== card && !old.preview) {
      old.arrivals.textContent = hint(old);
      old.until = 0;
    }
    card.pin.setStyle({radius:10,fillColor:modes[card.stop.mode][1],color:'white'}).bringToFront();
    if (!initial && !ranked) card.pin.openTooltip();
    if (fromMap && !initial) size('mid');
    else if (main.dataset.nearSize === 'small') size('mid');
    list.scrollTop = card.button.parentElement.offsetTop;
    if (!initial) {
      if (ranked) showWalk(card);
      else if (!fromMap) focus(card.pin.getLatLng(),Math.max(16,map.getZoom()));
      if (!card.arrivals.childElementCount) card.arrivals.textContent = 'Seferler sorgulanıyor…';
    }
    watch();
  }
  function button(label,action) {
    const el = document.createElement('button');
    el.textContent = label;
    el.onclick = action;
    return el;
  }
  function display(code,{rows,time}) {
    const card = cards.get('eshot/'+code);
    if (!card) return;
    const container = card.arrivals;
    container.replaceChildren();
    if (!rows?.length) container.textContent = rows ? 'Yaklaşan araç bildirilmedi.' : 'Durak verisi alınamadı. Tekrar denenecek.';
    for (const bus of rows ?? []) {
      const row = button('',() => buses.openLine(bus.line,code));
      row.disabled = !locations.numbers.has(bus.line);
      const number = document.createElement('b'), route = document.createElement('span'), count = document.createElement('strong');
      number.textContent = bus.line;
      route.textContent = bus.name || 'ESHOT';
      count.textContent = bus.left ? bus.left+' durak' : 'Durakta';
      row.append(number,route,count);
      container.append(row);
    }
    const note = document.createElement('small');
    note.textContent = 'Son sorgu '+clock.format(time);
    container.append(note);
  }
  function add(stop) {
    const {key:code,distance,mode} = stop;
    const [label,color,icon] = modes[mode];
    const title = stop.name+(mode==='eshot' ? ' · '+stop.code : '');
    const pin = L.circleMarker(stop,{radius:7,weight:3,fillOpacity:1,color,fillColor:'white',
      bubblingMouseEvents:false}).addTo(layer).on('click',() => select(code,true));
    const tooltip = document.createElement('span');
    tooltip.textContent = label+' · '+title;
    pin.bindTooltip(tooltip,{direction:'top',offset:[0,-9]});
    const section = document.createElement('section');
    section.onclick = event => {
      if (detail.hidden && !event.target.closest('button')) select(code,false);
    };
    section.dataset.mode = mode;
    section.style.setProperty('--blue',color);
    const header = button('',() => { if (detail.hidden) select(code,false); });
    header.setAttribute('aria-expanded','false');
    const badge = document.createElement('i'), name = document.createElement('span');
    badge.style.setProperty('--vehicle','url("'+new URL('../assets/icons/'+icon+'.svg',import.meta.url)+'")');
    badge.setAttribute('aria-hidden','true');
    name.textContent = title;
    const tag = document.createElement('small');
    tag.textContent = label;
    name.prepend(tag);
    header.append(badge,name);
    const meters = document.createElement('strong');
    meters.textContent = Math.round(distance)+' m';
    header.append(meters);
    const arrivals = document.createElement('div');
    arrivals.textContent = cards.size < 3 ? 'Seferler sorgulanıyor…' : hint({stop});
    const links = document.createElement('footer');
    if (mode==='eshot') {
      const lines = locations.linesByStop.get(stop.code) ?? [];
      if (lines.length) links.append('Hatlar ');
      for (const number of lines) links.append(button(number,() => buses.openLine(number,stop.code)));
    } else {
      const choices=directions(stop,context());
      if (mode==='izdeniz') links.append(button('İskeleden seferler',()=>openStation(stop,{})));
      for (const choice of choices) links.append(button(choice.title,()=>openStation(stop,choice)));
    }
    section.append(header,arrivals,links);
    list.append(section);
    cards.set(code,{preview:cards.size < 3,pin,button:header,arrivals,links,stop,section,meters});
  }
  async function search(point,precision,walkingOrder=false) {
    reset();
    if (!bounds.contains(point)) return pick('Konum İzmir haritasının dışında.');
    origin = point;
    accuracy = precision;
    info.textContent = 'Duraklar aranıyor…';
    const id = generation;
    focus(point,map.getBoundsZoom(point.toBounds(radius*2),false,[panel.getBoundingClientRect().left ? panel.getBoundingClientRect().right+80 : 60,70]));
    if (precision) L.circle(point,{radius:precision,color:'#1575df',weight:1,fillOpacity:.1,interactive:false}).addTo(layer);
    L.circleMarker(point,{radius:9,weight:3,color:'white',fillColor:'#1575df',fillOpacity:1,interactive:false,pane:'markerPane'}).addTo(layer);
    const includeBus = filter==='all' || filter==='eshot';
    const load = async () => {
      if (includeBus) locations ??= await networks.buses(await buses.directory());
    };
    await Promise.allSettled([ready(),load()]);
    if (id !== generation) return;
    const stops = networks.nearby(point,radius,filter==='all' ? undefined : [filter]);
    const missing = [];
    if (includeBus && !locations) missing.push('ESHOT');
    if (['all','metro'].includes(filter) && !context().metro) missing.push('Metro');
    if (['all','tramvay'].includes(filter) && !context().trams) missing.push('Tramvay');
    info.textContent = (stops.length ? stops.length+' durak · Kuş uçuşu' : 'Yakında durak bulunamadı')+
      (precision ? ' · Konum ±'+Math.round(precision)+' m' : ' · Seçilen nokta');
    if (missing.length) info.textContent=(stops.length ? info.textContent+' · ' : '')+missing.join(', ')+' yüklenemedi.';
    for (const stop of stops) add(stop);
    airOrder = stops.map(stop => stop.key);
    originalInfo = info.textContent;
    walkMode.hidden = !stops.length;
    surroundings();
    if (stops.length) {
      select(stops[0].key,true,true);
      if (walkingOrder) compareWalks();
    }
  }
  const filters = $('#near-modes');
  function setFilter(value) {
    filter = value;
    for (const button of filters.children) button.setAttribute('aria-pressed',String(button.value===value));
  }
  for (const option of filters.children) option.onclick = () => {
    if (filter===option.value) return;
    setFilter(option.value);
    if (origin) search(origin,accuracy,ranked || !!walkingRequest);
  };
  function close(restore = true) {
    if (panel.hidden) return;
    reset();
    queue.stop(true);
    walking.close();
    layer.remove();
    surroundingPins.remove();
    panel.hidden = true;
    main.classList.remove('nearby');
    delete main.dataset.nearSize;
    map.invalidateSize({pan:false});
    if (restore) map.setView(saved.center,saved.zoom,{animate:false});
    saved = null;
    onExit(restore);
  }
  $('#near-back').onclick = () => close();
  manual.onclick = () => pick();
  map.on('click',event => { if (picking) search(event.latlng); });
  for (const option of document.querySelectorAll('#near-radius button')) option.onclick = () => {
    radius = Number(option.value);
    for (const el of option.parentElement.children) el.setAttribute('aria-pressed',String(el === option));
    if (origin) search(origin,accuracy,ranked || !!walkingRequest);
  };
  const sizes = ['small','mid','large'];
  $('#near-size').onclick = () => size(sizes[(sizes.indexOf(main.dataset.nearSize)+1)%3]);
  head.onpointerdown = event => {
    if (event.target.closest('button')) return;
    startY = event.clientY;
    head.setPointerCapture(event.pointerId);
  };
  head.onpointerup = event => {
    if (Math.abs(event.clientY-startY)>24) {
      const next = sizes.indexOf(main.dataset.nearSize)+Math.sign(startY-event.clientY);
      size(sizes[Math.max(0,Math.min(2,next))]);
    }
    startY = undefined;
  };
  head.onpointercancel = () => { startY = undefined; };
  document.addEventListener('visibilitychange',() => {
    if (panel.hidden) return;
    if (document.hidden) {
      queue.stop();
      clearTimeout(refreshTimer);
      for (const card of cards.values()) {
        card.until = 0;
        if (card.arrivals.childElementCount) card.arrivals.textContent = 'Seferler sorgulanıyor…';
      }
    }
    else watch();
  });
  document.addEventListener('keydown',event => {
    if (event.key !== 'Escape' || panel.hidden) return;
    if (detail.hidden) close();
    else returnToList();
  });
  return {
    get active() { return !panel.hidden; },
    open() {
      if (panel.hidden) {
        setFilter('all');
        saved = {center:map.getCenter(),zoom:map.getZoom()};
        panel.hidden = false;
        main.classList.add('nearby');
        surroundingPins.addTo(map);
        layer.addTo(map);
        $('#near-back').focus({preventScroll:true});
      }
      locate();
    },
    close
  };
}
