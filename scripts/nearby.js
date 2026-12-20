// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { loadData } from './data.js';
import { fetchArrivals } from './stop-board.js';
import { localHost, walkingLabel, walkingService } from './walking.js';

const radians = Math.PI/180;
export function nearbyStops(locations,origin,radius) {
  const result = [];
  for (const [code,lat,lng] of locations) {
    if (Math.abs(lat-origin.lat)*110000 > radius) continue;
    const a = Math.sin((lat-origin.lat)*radians/2)**2 +
      Math.cos(lat*radians)*Math.cos(origin.lat*radians)*Math.sin((lng-origin.lng)*radians/2)**2;
    const distance = 12742000*Math.asin(Math.sqrt(a));
    if (distance <= radius) result.push({code,lat,lng,distance});
  }
  return result.sort((a,b) => a.distance-b.distance || a.code-b.code);
}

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

export function createNearby(map,bounds,request,onExit,onLine) {
  const $ = selector => document.querySelector(selector);
  const main = $('main'), panel = $('#near-panel'), list = $('#near-list'), info = $('#near-info');
  const manual = $('#near-manual'), head = $('#near-head');
  const clock = new Intl.DateTimeFormat('tr-TR',{timeZone:'Europe/Istanbul',timeStyle:'medium'});
  const cards = new Map(), layer = L.layerGroup();
  const context = L.layerGroup();
  const queue = arrivalQueue(request,display);
  let index, locations, origin, selected, saved, startY, accuracy, picking;
  let generation = 0, radius = 500;
  const walking = walkingService(location.hostname);
  const walkMode = $('#walk-mode'), consent = $('#walk-consent'), detail = $('#walk-detail');
  const path = L.layerGroup(), routes = new Map();
  const attribution = '<a href="https://routing.openstreetmap.de/about.html">OSRM · FOSSGIS</a> · <a href="https://www.openstreetmap.org/fixthemap">Haritayı düzelt</a>';
  let walkingRequest, ranked = false, originalInfo, airOrder = [], overview;

  function clearPath() {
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
    if (ranked) map.attributionControl.removeAttribution(attribution);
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
      if (!card.preview) card.arrivals.textContent = 'Yaklaşan otobüsler için dokunun';
      else if (!card.arrivals.childElementCount) card.arrivals.textContent = 'Otobüsler sorgulanıyor…';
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
    const card = cards.get(selected);
    if (card) {
      card.button.setAttribute('aria-expanded','false');
      list.scrollTop = card.section.offsetTop;
      card.button.focus({preventScroll:true});
    }
  }
  function drawPath(route,card) {
    const options = {interactive:false,lineCap:'round'};
    path.addTo(map);
    L.polyline(route.points,{...options,color:'white',weight:9}).addTo(path);
    const line = L.polyline(route.points,{...options,color:'#0868de',weight:6,dashArray:'1 10'}).addTo(path);
    card.pin.bringToFront();
    const bounds = line.getBounds().extend(origin).extend(card.stop);
    const rect = panel.getBoundingClientRect();
    map.fitBounds(bounds,{paddingTopLeft:[rect.left ? rect.right+60 : 50,70],
      paddingBottomRight:[70,60],maxZoom:17,animate:false});
    const top = L.latLng(bounds.getNorth(),bounds.getCenter().lng);
    L.tooltip({permanent:true,direction:'top',offset:[0,-20],className:'walk-tip'})
      .setLatLng(top).setContent(walkingLabel(route)).addTo(path);
  }
  async function runWalk(card) {
    clearPath();
    const current = walkingRequest = new AbortController();
    const timeout = setTimeout(() => current.abort(),12000);
    if (card) {
      overview ??= {center:map.getCenter(),zoom:map.getZoom()};
      size('mid');
      panel.classList.add('routing');
      detail.hidden = false;
      $('#walk-time').textContent = 'Rota hesaplanıyor…';
      for (const other of cards.values()) other.section.hidden = card !== other;
      list.scrollTop = 0;
      $('#walk-back').focus({preventScroll:true});
    } else {
      info.textContent = 'Yürüyüş süreleri hesaplanıyor…';
      walkMode.textContent = 'Vazgeç';
    }
    try {
      if (card) {
        const code = card.stop.code;
        const route = routes.get(code) ?? await walking.route(origin,card.stop,current.signal);
        if (walkingRequest !== current) return;
        routes.set(code,route);
        drawPath(route,card);
        $('#walk-time').textContent = walkingLabel(route);
        card.meters.textContent = walkingLabel(route);
      } else {
        const results = await walking.compare(origin,airOrder.slice(0,5).map(code => cards.get(code).stop),current.signal);
        if (walkingRequest !== current) return;
        if (!results.length) throw Error('No reachable stops');
        ranked = true;
        map.attributionControl.addAttribution(attribution);
        panel.classList.add('ranked');
        walkMode.textContent = 'Kuş uçuşu';
        info.textContent = 'Yürüyüş süresine göre · '+results.length+'/'+Math.min(5,airOrder.length)+' durak. Rota için durağa dokunun.';
        reorder(results);
      }
    } catch {
      if (walkingRequest !== current) return;
      if (card) {
        path.clearLayers();
        panel.classList.add('walk-failed');
        $('#walk-time').textContent = 'Rota bulunamadı';
        card.meters.textContent = Math.round(card.stop.distance)+' m kuş uçuşu';
      } else {
        stopWalking();
        info.textContent = 'Yürüyüş hesabı yapılamadı. Kuş uçuşu mesafeler gösteriliyor.';
      }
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
    } else {
      consent.showModal();
    }
  };
  consent.querySelector('form').onsubmit = event => {
    event.preventDefault();
    consent.close();
    if (event.submitter?.value === 'allow' && origin && !document.hidden) runWalk();
  };
  $('#walk-back').onclick = returnToList;

  function size(value) {
    main.dataset.nearSize = value;
    map.invalidateSize({pan:false});
    if (value === 'small') list.scrollTop = 0;
  }
  function reset() {
    generation++;
    if (consent.open) consent.close('cancel');
    stopWalking();
    walkMode.hidden = true;
    airOrder = [];
    queue.stop();
    layer.clearLayers();
    context.clearLayers();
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
  function locate() {
    reset();
    const id = generation;
    info.textContent = 'Konumunuz alınıyor…';
    if (!window.isSecureContext || !navigator.geolocation) return pick('Konum için HTTPS ve tarayıcı desteği gerekiyor.');
    navigator.geolocation.getCurrentPosition(({coords}) => {
      if (id === generation) search(L.latLng(coords.latitude,coords.longitude),coords.accuracy);
    },error => {
      if (id === generation) pick(error.code === 1 ? 'Konum izni verilmedi.' : 'Konum alınamadı.');
    },{enableHighAccuracy:true,maximumAge:15000,timeout:10000});
  }
  function focus(point,zoom) {
    const width = panel.getBoundingClientRect().left ? panel.getBoundingClientRect().right : 0;
    map.setView(map.unproject(map.project(point,zoom).subtract([width/2,0]),zoom),zoom,{animate:false});
  }
  function surroundings() {
    context.clearLayers();
    if (!origin || !locations || map.getZoom()<15) return;
    const view = map.getBounds();
    for (const [code,lat,lng] of locations) {
      if (cards.has(code) || !view.contains([lat,lng])) continue;
      L.circleMarker([lat,lng],{radius:4,weight:1,color:'#8897a2',opacity:.6,
        fillColor:'white',fillOpacity:.7,interactive:false}).addTo(context);
    }
  }
  map.on('moveend',surroundings);
  function watch() {
    if (document.hidden) return;
    queue.watch([selected,...[...cards.keys()].slice(0,3)].filter(Boolean));
  }
  function select(code,fromMap,initial = false) {
    const old = cards.get(selected);
    if (old) {
      old.pin.closeTooltip();
      old.button.setAttribute('aria-expanded','false');
      old.pin.setStyle({radius:7,fillColor:'white',color:'#087952'});
    }
    selected = code;
    const card = cards.get(code);
    card.button.setAttribute('aria-expanded',String(!initial));
    if (old && old !== card && !old.preview) {
      old.arrivals.textContent = 'Yaklaşan otobüsler için dokunun';
    }
    card.pin.setStyle({radius:10,fillColor:'#087952',color:'white'}).bringToFront();
    if (!initial && !ranked) card.pin.openTooltip();
    if (fromMap && !initial) size('mid');
    else if (main.dataset.nearSize === 'small') size('mid');
    list.scrollTop = card.button.parentElement.offsetTop;
    if (!initial) {
      if (ranked) runWalk(card);
      else if (!fromMap) focus(card.pin.getLatLng(),Math.max(16,map.getZoom()));
      if (!card.arrivals.childElementCount) card.arrivals.textContent = 'Otobüsler sorgulanıyor…';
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
    const card = cards.get(code);
    if (!card) return;
    const container = card.arrivals;
    container.replaceChildren();
    if (!rows?.length) container.textContent = rows ? 'Yaklaşan araç bildirilmedi.' : 'Durak verisi alınamadı. Tekrar denenecek.';
    for (const bus of rows ?? []) {
      const row = button('',() => onLine(bus.line,code));
      row.disabled = !index.lines.some(([line]) => String(line) === bus.line);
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
    const {code,distance} = stop;
    const title = index.names[code]+' · '+code;
    const pin = L.circleMarker(stop,{radius:7,weight:3,fillOpacity:1,color:'#087952',fillColor:'white',
      bubblingMouseEvents:false}).addTo(layer).on('click',() => select(code,true));
    const tooltip = document.createElement('span');
    tooltip.textContent = title;
    pin.bindTooltip(tooltip,{direction:'top',offset:[0,-9]});
    const section = document.createElement('section');
    section.onclick = event => {
      if (detail.hidden && !event.target.closest('button')) select(code,false);
    };
    const header = button(title,() => { if (detail.hidden) select(code,false); });
    header.setAttribute('aria-expanded','false');
    const meters = document.createElement('strong');
    meters.textContent = Math.round(distance)+' m';
    header.append(meters);
    const arrivals = document.createElement('div');
    arrivals.textContent = cards.size < 3 ? 'Otobüsler sorgulanıyor…' : 'Yaklaşan otobüsler için dokunun';
    const links = document.createElement('footer');
    const lines = index.lines.filter(([, ,codes]) => codes.includes(code)).map(([number]) => String(number));
    if (lines.length) links.append('Hatlar ');
    for (const number of lines) links.append(button(number,() => onLine(number,code)));
    section.append(header,arrivals,links);
    list.append(section);
    cards.set(code,{preview:cards.size < 3,pin,button:header,arrivals,stop,section,meters});
  }
  async function search(point,precision) {
    reset();
    if (!bounds.contains(point)) return pick('Konum ESHOT haritasının dışında.');
    origin = point;
    accuracy = precision;
    info.textContent = 'Duraklar aranıyor…';
    const id = generation;
    focus(point,map.getBoundsZoom(point.toBounds(radius*2),false,[panel.getBoundingClientRect().left ? panel.getBoundingClientRect().right+80 : 60,70]));
    if (precision) L.circle(point,{radius:precision,color:'#1575df',weight:1,fillOpacity:.1,interactive:false}).addTo(layer);
    L.circleMarker(point,{radius:9,weight:3,color:'white',fillColor:'#1575df',fillOpacity:1,interactive:false,pane:'markerPane'}).addTo(layer);
    try {
      locations ??= await loadData('eshot/locations.json');
    } catch {
      if (id === generation) info.textContent = 'Duraklar yüklenemedi. Tekrar denemek için mesafe seçin.';
      return;
    }
    if (id !== generation) return;
    const stops = nearbyStops(locations,point,radius);
    info.textContent = (stops.length ? stops.length+' durak · Kuş uçuşu' : 'Yakında durak bulunamadı')+
      (precision ? ' · Konum ±'+Math.round(precision)+' m' : ' · Seçilen nokta');
    for (const stop of stops) add(stop);
    airOrder = stops.map(stop => stop.code);
    originalInfo = info.textContent;
    walkMode.hidden = !stops.length || !localHost(location.hostname);
    surroundings();
    if (stops.length) select(stops[0].code,true,true);
  }
  function close(restore = true) {
    if (panel.hidden) return;
    reset();
    queue.stop(true);
    layer.remove();
    context.remove();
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
    if (origin) search(origin,accuracy);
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
      for (const card of cards.values()) {
        if (card.arrivals.childElementCount) card.arrivals.textContent = 'Otobüsler sorgulanıyor…';
      }
    }
    else watch();
  });
  document.addEventListener('keydown',event => {
    if (event.key !== 'Escape' || consent.open || panel.hidden) return;
    if (detail.hidden) close();
    else returnToList();
  });
  return {
    get active() { return !panel.hidden; },
    open(data) {
      if (panel.hidden) {
        index = data;
        saved = {center:map.getCenter(),zoom:map.getZoom()};
        panel.hidden = false;
        main.classList.add('nearby');
        context.addTo(map);
        layer.addTo(map);
        $('#near-back').focus({preventScroll:true});
      }
      locate();
    },
    close
  };
}
