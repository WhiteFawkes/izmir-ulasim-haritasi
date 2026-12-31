// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { locateDevice } from './locations.js?v=9';
import { arrivalQueue } from './arrival-queue.js';
import { maxConnectionGap } from './walking-limits.js';
import { accessWarning, walkingLabel, walkingService } from './walking.js?v=16';

import { departures, directions, departureLabel, journeyOption } from './near-departures.js?v=18';
import { boarding, clockLabel, accessMinutes, locationIssue, rankOptions, transferOptions } from './advice.js?v=13';
import { today, nowMs } from './clock.js';
import { invalidFeed, scheduleAvailable } from './reliability.js?v=9';

const modes={
  izban:['İZBAN','#0965df','izban-train'],metro:['Metro','#cf2544','metro-train'],
  tramvay:['Tramvay','#ac145b','tram'],izdeniz:['İZDENİZ','#007f86','ferry'],
  eshot:['ESHOT','#087952','bus']
};
const hint = card => card.stop.mode==='eshot' ? 'Yaklaşan otobüsler için dokunun' : 'Seferler için dokunun';

export function createNearby(map,bounds,networks,request,onExit,{buses,openStation,cityPlaces,ready,context}) {
  const $ = selector => document.querySelector(selector);
  const main = $('main'), panel = $('#near-panel'), list = $('#near-list'), info = $('#near-info');
  const manual = $('#near-manual'), head = $('#near-head');
  const clock = new Intl.DateTimeFormat('tr-TR',{timeZone:'Europe/Istanbul',timeStyle:'medium'});
  const cards = new Map(), layer = L.layerGroup();
  const surroundingPins = L.layerGroup();
  const queue = arrivalQueue(request,display);
  let filter = 'all', refreshTimer, locations, origin, selected, saved, startY, accuracy, picking;
  let generation = 0, radius = 500;
  const stairs=$('#near-stairs');
  const walking = walkingService(stairs,()=>{
    stopWalking();
    reorder([]);
    compareWalks();
  });
  const walkMode = $('#walk-mode'), detail = $('#walk-detail');
  const path = L.layerGroup(), routes = new Map();
  let walkingRequest, ranked = false, originalInfo, airOrder = [], overview, entrancePin;

  const order=$('#near-order');
  let smart=false, sortVersion=0, sortedOnce=false, restoreOrder=false, walkingInfo='', location={};

  function clearPath() {
    list.querySelector('.transfers')?.remove();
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
    resetOrder();
    order.hidden=true;
    restoreOrder=false;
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
        if (!smart) card.planned.replaceChildren();
        card.until = 0;
        card.arrivals.textContent = hint(card);
      }
      else if (!card.until && !card.arrivals.childElementCount) card.arrivals.textContent = 'Seferler sorgulanıyor…';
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
    if (smart) sortJourney();
    else if (ranked && restoreOrder) {
      restoreOrder=false;
      reorder([...routes.values()]);
    } else watch();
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
  async function showTransfers(card,route) {
    if (route.stopGap>maxConnectionGap || route.nodeId==null) return;
    const [lat,lng]=route.points.at(-1);
    const current=walkingRequest=new AbortController();
    const timeout=setTimeout(()=>current.abort(),15000);
    try {
      if (!locations) {
        try { locations=await networks.buses(await buses.directory()); }
        catch { /* Keep available rail and ferry connections. */ }
      }
      if (current.signal.aborted) return;
      const stops=networks.nearby({lat,lng},600).filter(s=>s.mode!==card.stop.mode);
      if (!stops.length) return;
      const results=await walking.compare({lat,lng,nodeId:route.nodeId},stops.map(s=>s.key),current.signal);
      if (walkingRequest!==current) return;
      const options=transferOptions(stops,results);
      if (!options.length) return;
      const transfer=document.createElement('aside');
      transfer.className='transfers';
      transfer.textContent='Buradan yürüyerek aktarma';
      for (const {stop,route:walk} of options) {
        const row=document.createElement('span');
        row.textContent=modes[stop.mode][0]+' · '+stop.name+' · '+walkingLabel(walk)+(walk.steps ? ' · Merdiven' : '');
        transfer.append(row);
      }
      card.links.before(transfer);
    } catch {
      // An unavailable transfer must not hide the original walking route.
    } finally {
      clearTimeout(timeout);
      if (walkingRequest===current) walkingRequest=null;
    }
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
      note.textContent = (walking.avoidStairs ? 'Merdivenden kaçınırken rota bulunamadı. ' : 'Yaya bağlantısı doğrulanamadı. ')+
        'Mesafe kuş uçuşudur.';
      focus(card.stop,16);
      return;
    }
    drawPath(route,card);
    showTransfers(card,route);
    $('#walk-time').textContent = walkingLabel(route);
    const gaps = [];
    if (route.originGap >= 2) gaps.push('başlangıçta '+Math.round(route.originGap)+' m');
    if (route.stopGap >= 2) gaps.push('durakta '+Math.round(route.stopGap)+' m');
    const access = card.stop.mode==='eshot' ? '' : route.entrance ? 'İstasyon girişine kadar. ' : 'Yakındaki yola kadar. ';
    note.textContent = access + (route.steps ? 'Merdiven var. ' : walking.avoidStairs ? accessWarning+' ' : '') + (gaps.length ?
      'Yola uzaklık süreye dahil değil ('+gaps.join(', ')+').' : 'Süre yol ağı üzerinden tahmin edilir.');
  }

  async function compareWalks() {
    stairs.hidden=false;
    const current = walkingRequest = new AbortController();
    const timeout = setTimeout(() => current.abort(),20000);
    info.textContent = 'Rotalar hesaplanıyor…';
    walkMode.textContent = 'Vazgeç';
    try {
      const results = await walking.compare(origin,airOrder,current.signal);
      if (walkingRequest !== current) return;
      if (!results.length) {
        stopWalking();
        info.textContent = (walking.avoidStairs ? 'Merdivenden kaçınırken rota bulunamadı.' : 'Yaya bağlantısı bulunamadı.')+
          ' Kuş uçuşu mesafeler gösteriliyor.';
        return;
      }
      for (const route of results) routes.set(route.code,route);
      ranked = true;
      panel.classList.add('ranked');
      walkMode.textContent = 'Kuş uçuşu';
      resetOrder();
      offerOrder();
      walkingInfo = info.textContent = locationIssue(location) || 'Yürüyüş süresi · '+results.length+'/'+airOrder.length+' durak';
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
      stairs.hidden=true;
      info.textContent = originalInfo;
      reorder([]);
    } else compareWalks();
  };
  $('#walk-back').onclick = returnToList;

  function size(value) {
    main.dataset.nearSize = value;
    map.invalidateSize({pan:false});
    $('#near-size').setAttribute('aria-label',value==='large' ? 'Paneli küçült' : 'Paneli büyüt');
    if (value === 'small') list.scrollTop = 0;
  }
  function reset() {
    generation++;
    stopWalking();
    stairs.hidden=true;
    walkMode.hidden = true;
    airOrder = [];
    queue.stop();
    clearTimeout(refreshTimer);
    layer.clearLayers();
    surroundingPins.clearLayers();
    if (cards.size) cityPlaces.setStations([]);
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
      if (id === generation) search(L.latLng(point),point.accuracy,false,point.measured);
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
  function tripButton(card,item,at) {
    const row=button('',()=>openStation(card.stop,item));
    const title=document.createElement('span'), time=document.createElement('strong');
    title.textContent=item.title;
    time.textContent=departureLabel(item.depart,at);
    const route=routes.get(card.stop.key);
    if (route) {
      const result=boarding(card.stop.mode,route,location,item.times,at,item.car);
      if (result) {
        if (result.eligible!=null) time.textContent=departureLabel(result.eligible,at);
        const badge=document.createElement('em');
        badge.className='boarding '+result.status;
        badge.textContent=result.label;
        title.append(badge);
      }
    }
    row.append(title,time);
    return row;
  }

  function renderTrips(card,container,upcoming,at) {
    const {stop}=card;
    container.replaceChildren(...upcoming.map(item=>tripButton(card,item,at)));
    if (!upcoming.length) {
      container.textContent=stop.mode==='izban' ? 'Bugün için başka İZBAN kalkışı bulunamadı.' : 'Yaklaşan sefer bulunamadı.';
      return;
    }
    const note=document.createElement('small');
    note.textContent=stop.mode==='izdeniz' ? 'İskele tarifesi' : 'Tarifeye göre tahmini kalkış';
    if (ranked && routes.has(stop.key)) {
      const allowances=[...new Set(upcoming.map(r=>accessMinutes(stop.mode,r.car)))].sort();
      note.textContent+=' · Biniş payı '+allowances.join('–')+' dk';
    }
    container.append(note);
  }

  async function updateBoard(card) {
    if (card.loading || card.until>Date.now()) return;
    const token=card.loading=Symbol();
    const {stop,arrivals,links}=card;
    const current=()=>cards.get(stop.key)===card && token===card.loading && !document.hidden &&
      ((detail.hidden && card.preview) || selected===stop.key);
    try {
      const date=today();
      const rows=await departures(stop,context(),nowMs(),date);
      if (date!==today()) throw Error(invalidFeed);
      if (!current()) return;
      const at=nowMs(), upcoming=rows.filter(item=>item.depart>=at);
      for (const link of links.children) link.hidden=upcoming.some(item=>item.title===link.textContent);
      renderTrips(card,arrivals,upcoming,at);
    } catch (error) {
      if (!current()) return;
      for (const link of links.children) link.hidden=false;
      arrivals.textContent=error.message===invalidFeed ? invalidFeed : 'Seferler alınamadı.';
    } finally {
      if (token===card.loading) {
        card.until=current() ? Date.now()+15000 : 0;
        card.loading=null;
      }
    }
  }

  function updateBusPlan(card) {
    const {stop,planned}=card;
    planned.replaceChildren();
    const ctx=context();
    const route=routes.get(stop.key);
    const choice=ranked && route && journeyOption(stop,ctx);
    if (!choice) return;
    const current=()=>ranked && !smart && routes.get(stop.key)===route && cards.get(stop.key)===card && !document.hidden;
    const at=nowMs();
    departures(stop,ctx,at,today(),choice).then(rows=>{
      if (!current() || !rows.length) return;
      renderTrips(card,planned,rows,at);
    }).catch(()=>{ if (current()) planned.textContent='Hat tarifesi doğrulanamadı.'; });
  }

  function resetOrder() {
    sortVersion++;
    smart=false;
    panel.classList.remove('by-journey');
    order.setAttribute('aria-pressed','false');
    for (const card of cards.values()) {
      card.section.classList.remove('suggested');
      card.until=0;
      card.loading=null;
      if (card.stop.mode!=='eshot') {
        card.arrivals.textContent=hint(card);
        for (const link of card.links.children) link.hidden=false;
      }
      card.planned.replaceChildren();
    }
  }

  function offerOrder() {
    const ctx=context();
    const available=[...routes.values()].some(route=>Math.max(route.stopGap,route.originGap)<=maxConnectionGap &&
      journeyOption(cards.get(route.code).stop,ctx));
    order.hidden=!available || !!locationIssue(location) || !scheduleAvailable(ctx.mode,ctx);
    if (!order.hidden) {
      const label=ctx.mode==='eshot' ? ctx.busPlan.number+' · '+ctx.to.name : ctx.to.name;
      order.textContent=label+' için sırala';
    }
  }

  async function sortJourney() {
    clearTimeout(refreshTimer);
    const version=++sortVersion, ctx=context(), date=today();
    const inDetail=!detail.hidden;
    const issue=locationIssue(location);
    if (issue || !scheduleAvailable(ctx.mode,ctx,date) || (ctx.mode==='eshot' && !ctx.busPlan)) {
      resetOrder();
      order.hidden=true;
      info.textContent=issue || 'Tarife değişti. Hattı yeniden açın.';
      if (inDetail) {
        restoreOrder=true;
        watch();
      } else reorder([...routes.values()]);
      return;
    }
    const candidates=[];
    for (const route of routes.values()) {
      const card=cards.get(route.code);
      if (inDetail && selected!==route.code) continue;
      if (Math.max(route.stopGap,route.originGap)>maxConnectionGap) continue;
      const choice=journeyOption(card.stop,ctx);
      if (choice) candidates.push({card,route,choice});
    }
    // Changing the view, selected stop or sort order invalidates outstanding lookups.
    const active=()=>smart && sortVersion===version && !document.hidden;
    if (!active()) return;
    const results=await Promise.allSettled(candidates.map(({card,choice})=>
      departures(card.stop,ctx,nowMs(),date,choice)));
    if (!active()) return;
    const at=nowMs(), options=[];
    if (today()!==date) return sortJourney();
    for (const [i,{card,route}] of candidates.entries()) {
      const result=results[i];
      const rows=result.status==='fulfilled' ? result.value.filter(row=>row.depart>=at) : [];
      card.section.classList.remove('suggested');
      if (result.status==='rejected') {
        card.planned.textContent=result.reason.message===invalidFeed ? invalidFeed : 'Tarife doğrulanamadı.';
      } else {
        renderTrips(card,card.planned,rows,at);
      }
      for (const row of rows) {
        const advice=boarding(card.stop.mode,route,location,row.times,at,row.car);
        options.push({key:route.code,walk:route.duration,advice});
      }
    }
    if (inDetail) return watch();
    const sorted=rankOptions(options);
    const keys=new Set(sorted.map(o=>o.key));
    const best=sorted[0];
    if (best) cards.get(best.key).section.classList.add('suggested');
    info.textContent=locationIssue(location) || (best ? 'En erken uygun kalkış · '+clockLabel(best.advice.eligible) : 'Uygun kalkış doğrulanamadı.');
    const sequence=[...keys,...[...routes.keys()].filter(key=>!keys.has(key))];
    const changed=sequence.some((key,i)=>key!==list.children[i]?.dataset.key);
    if (changed || !sortedOnce) {
      sortedOnce=true;
      reorder(sequence.map(key=>routes.get(key)));
    } else watch();
  }

  order.onclick=()=>{
    if (smart) {
      resetOrder();
      offerOrder();
      info.textContent=walkingInfo;
      reorder([...routes.values()]);
      return;
    }
    resetOrder();
    smart=true;
    sortedOnce=false;
    order.textContent='Yürüyüş sırasına dön';
    order.setAttribute('aria-pressed','true');
    panel.classList.add('by-journey');
    info.textContent='Kalkışlar karşılaştırılıyor…';
    sortJourney();
  };

  function watch() {
    clearTimeout(refreshTimer);
    if (document.hidden || !cards.size) return;
    if (ranked && !smart && locationIssue(location)) {
      order.hidden=true;
      info.textContent=locationIssue(location);
    }
    const visible = [...cards.values()].filter(c=>c.stop.key===selected || (detail.hidden && c.preview));
    const busCodes = [];
    for (const card of visible) {
      if (card.stop.mode==='eshot') {
        if (card.stop.key===selected) busCodes.unshift(card.stop.code);
        else busCodes.push(card.stop.code);
        if (!navigator.onLine) card.arrivals.textContent='Yaklaşan araçlar için internet gerekiyor.';
        if (!smart) updateBusPlan(card);
      } else if (!smart || !card.planned.hasChildNodes()) updateBoard(card);
    }
    if (navigator.onLine && busCodes.length) queue.watch(busCodes);
    else queue.stop();
    if (smart) refreshTimer=setTimeout(sortJourney,20000);
    else if (ranked || visible.length>busCodes.length) refreshTimer=setTimeout(watch,20000);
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
    if (!initial && card.stop.mode==='eshot' && !card.links.hasChildNodes()) {
      const lines=locations.linesByStop.get(card.stop.code) ?? [];
      if (lines.length) card.links.append('Hatlar ');
      for (const line of lines) card.links.append(button(line,()=>buses.openLine(line,card.stop.code)));
    }
    if (old && old !== card && !old.preview) {
      if (!smart) old.planned.replaceChildren();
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
      if (!card.until && !card.arrivals.childElementCount) card.arrivals.textContent = 'Seferler sorgulanıyor…';
    }
    if (!initial && smart) sortJourney();
    else watch();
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
    if (card.displayTime===time && container.childElementCount) return;
    card.displayTime=time;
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
    note.textContent = 'İZTEK · Son sorgu '+clock.format(time);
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
    if (mode!=='eshot') {
      const choices=directions(stop,context());
      if (mode==='izdeniz') links.append(button('İskeleden seferler',()=>openStation(stop,{})));
      for (const choice of choices) links.append(button(choice.title,()=>openStation(stop,choice)));
    }
    const planned=document.createElement('aside');
    planned.className='planned';
    section.dataset.key=code;
    section.append(header,planned,arrivals,links);
    list.append(section);
    cards.set(code,{preview:cards.size < 3,pin,button:header,planned,arrivals,links,stop,section,meters});
  }
  async function search(point,precision,walkingOrder=false,measured) {
    reset();
    if (!bounds.contains(point)) return pick('Konum İzmir haritasının dışında.');
    origin = point;
    accuracy = precision;
    location={accuracy,measured};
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
    cityPlaces.setStations([...cards.values()].map(card=>card.pin));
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
    if (origin) search(origin,accuracy,ranked || !!walkingRequest,location.measured);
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
    if (radius===Number(option.value)) return;
    radius = Number(option.value);
    for (const el of option.parentElement.children) el.setAttribute('aria-pressed',String(el === option));
    if (origin) search(origin,accuracy,ranked || !!walkingRequest,location.measured);
  };
  const sizes = ['small','mid','large'];
  $('#near-size').onclick = () => size(sizes[(sizes.indexOf(main.dataset.nearSize)+1)%3]);
  head.onpointerdown = event => {
    if (event.target.closest('button') || !event.isPrimary) return;
    startY = event.clientY;
    head.setPointerCapture(event.pointerId);
  };
  head.onpointerup = event => {
    if (!event.isPrimary) return;
    if (Math.abs(event.clientY-startY)>24) {
      const next = sizes.indexOf(main.dataset.nearSize)+Math.sign(startY-event.clientY);
      size(sizes[Math.max(0,Math.min(2,next))]);
    }
    startY = undefined;
  };
  head.onpointercancel = () => { startY = undefined; };
  window.addEventListener('offline',()=>{
    queue.stop(true);
    for (const card of cards.values()) if (card.stop.mode==='eshot') {
      card.arrivals.textContent='Yaklaşan araçlar için internet gerekiyor.';
    }
  });
  window.addEventListener('online',()=>{ if (!panel.hidden) watch(); });
  document.addEventListener('visibilitychange',() => {
    if (panel.hidden) return;
    if (document.hidden) {
      sortVersion++;
      queue.stop();
      clearTimeout(refreshTimer);
      for (const card of cards.values()) {
        card.until = 0;
        card.loading=null;
        card.planned.replaceChildren();
        card.section.classList.remove('suggested');
        if (card.arrivals.childElementCount) card.arrivals.textContent = 'Seferler sorgulanıyor…';
      }
    }
    else if (smart) sortJourney();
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
