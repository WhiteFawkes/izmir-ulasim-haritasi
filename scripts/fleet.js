// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { getTrack, interpolate } from './track.js';

// Keep the fleet and both journey lookups apart, including after rapid line changes.
export function pacedRequests(request = fetch) {
  let available = 0;
  return async (url, options) => {
    const {signal} = options;
    while (available > Date.now()) {
      await new Promise((resolve,reject) => {
        signal.throwIfAborted();
        const cancel = () => { clearTimeout(timer); reject(signal.reason); };
        const timer = setTimeout(() => {
          signal.removeEventListener('abort',cancel);
          resolve();
        },available-Date.now());
        signal.addEventListener('abort',cancel,{once:true});
      });
    }
    signal.throwIfAborted();
    available = Date.now()+6000;
    const response = await request(url,options);
    if (response.status === 429) {
      const retry = response.headers.get('Retry-After');
      const delay = Number(retry)*1000 || Date.parse(retry)-Date.now() || 0;
      available = Math.max(available,Date.now()+Math.max(30000,delay));
    }
    return response;
  };
}

export function fleetTracks(line) {
  return line.patterns.map(({points,direction,stops}) => {
    const geometry = {coordinates:points.map(([lat,lon]) => [lon,lat])};
    const track = getTrack([{id:0},{id:1}],[{properties:{fromId:0,toId:1},geometry}]);
    return {direction,terminal:stops.at(-1).station.name,track};
  });
}

function nearest(path,lat,lon) {
  const coords = path.track.coordinates;
  let best;
  for (let i=1;i<coords.length;i++) {
    const a = coords[i-1], b = coords[i];
    const x = (lon-a.lon)*87000, y = (lat-a.lat)*111000;
    const dx = (b.lon-a.lon)*87000, dy = (b.lat-a.lat)*111000;
    const t = Math.max(0,Math.min(1,(x*dx+y*dy)/(dx*dx+dy*dy)));
    const gap = Math.hypot(x-t*dx,y-t*dy);
    if (gap > 100 || (best && best.gap <= gap)) continue;
    best = {path,gap,distance:a.distance+t*(b.distance-a.distance),heading:Math.atan2(dx,dy)*180/Math.PI};
  }
  return best;
}

export function decodeFleet(data,paths,previous = new Map()) {
  if (data?.HataVarMi !== false || !Array.isArray(data.HatOtobusKonumlari)) throw Error('Invalid fleet response');
  const found = new Map();
  for (const row of data.HatOtobusKonumlari) {
    const id = row?.OtobusId;
    if (!Number.isSafeInteger(id) || id <= 0) continue;
    const lat = Number(String(row.KoorX).replace(',','.'));
    const lon = Number(String(row.KoorY).replace(',','.'));
    if (!(lat > 37 && lat < 40 && lon > 26 && lon < 29)) continue;
    const candidates = paths.map(path => nearest(path,lat,lon)).filter(Boolean).sort((a,b) => a.gap-b.gap);
    if (!candidates.length) continue;
    // On 202, İZTEK Yon 0 is GTFS direction 1. Prefer geometry and observed
    // forward travel over that hint when nearby carriageways diverge.
    const old = previous.get(id);
    const close = candidates.filter(c => c.gap <= candidates[0].gap+20);
    const moving = old && old.yon === row.Yon && close.find(c => {
      const start = nearest(c.path,old.lat,old.lon);
      return start && c.distance-start.distance > 18 && c.distance-start.distance < 1500;
    });
    const hint = [0,1].includes(row.Yon) && close.find(c => c.path.direction === 1-row.Yon);
    const match = moving || hint || close[0];
    const other = found.get(id);
    if (other === null || (other && (other.yon !== row.Yon ||
        Math.hypot((other.lat-lat)*111000,(other.lon-lon)*87000)>30))) {
      found.set(id,null);
    } else found.set(id,{id,lat,lon,yon:row.Yon,...match});
  }
  for (const [id,bus] of found) if (!bus) found.delete(id);
  if (data.HatOtobusKonumlari.length && !found.size) throw Error('No valid vehicle positions');
  return found;
}

export async function readFleet(number,paths,previous,signal,request = fetch) {
  const res = await request('https://openapi.izmir.bel.tr/api/iztek/hatotobuskonumlari/'+number,
    {signal,cache:'no-store'});
  if (!res.ok) throw Error('Fleet service unavailable');
  return decodeFleet(await res.json(),paths,previous);
}

function move(pin,bus) {
  const old = pin.bus;
  pin.bus = bus;
  cancelAnimationFrame(pin.frame);
  const delta = bus.distance-old.distance;
  if (old.path !== bus.path || delta < 5 || delta > 1500 || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    pin.marker.setLatLng([bus.lat,bus.lon]);
    return;
  }
  const track = bus.path.track, start = performance.now();
  const a = interpolate(track,old.distance/track.total), b = interpolate(track,bus.distance/track.total);
  function animate(now) {
    const t = Math.min(1,(now-start)/1200);
    const p = interpolate(track,(old.distance+t*delta)/track.total);
    // Preserve the reported endpoints even if the GPS fix is off the centerline.
    pin.marker.setLatLng([p.lat+(old.lat-a.lat)*(1-t)+(bus.lat-b.lat)*t,
      p.lon+(old.lon-a.lon)*(1-t)+(bus.lon-b.lon)*t]);
    if (t < 1) pin.frame = requestAnimationFrame(animate);
  }
  pin.frame = requestAnimationFrame(animate);
}

export function createFleet(map,request) {
  map.createPane('fleet').style.zIndex = 660;
  const bar = document.querySelector('#fleet');
  const filter = bar.querySelector('select'), status = bar.querySelector('output');
  const pins = new Map();
  const clock = new Intl.DateTimeFormat('tr-TR',{timeZone:'Europe/Istanbul',timeStyle:'medium'});
  let line, paths, controller, timer, received, journey, message, lastNumber;
  let vehicles = new Map();

  function remove(id,pin) {
    cancelAnimationFrame(pin.frame);
    pin.marker.remove();
    pins.delete(id);
  }

  function render() {
    for (const [id,pin] of pins) {
      const bus = vehicles.get(id);
      if (!bus || (filter.value && +filter.value !== bus.path.direction)) remove(id,pin);
    }
    for (const bus of vehicles.values()) {
      const {id,path,lat,lon} = bus;
      if (filter.value && +filter.value !== path.direction) continue;
      const same = journey?.direction === path.direction;
      const next = same && journey.upcoming.find(t => t.id === id);
      const passed = same && journey.passed.some(t => t.id === id);
      const kind = next ? (next === journey.upcoming[0] ? 'next' : 'secondary') :
        passed ? 'passed' : same || !journey ? 'regular' : 'reverse';
      let pin = pins.get(id);
      if (!pin) {
        const card = document.createElement('div');
        card.className = 'fleet-card';
        const marker = L.marker([lat,lon],{pane:'fleet',
          icon:L.divIcon({className:'fleet-pin',iconSize:[40,40],
            html:'<b class="train-symbol train-pin"></b>'})});
        marker.on('click',() => {
          const panel = document.querySelector('#panel').getBoundingClientRect();
          marker.getPopup().options.autoPan = true;
          marker.getPopup().options.autoPanPaddingTopLeft = [panel.left ? panel.right+12 : 12,128];
        });
        marker.bindPopup(card,{offset:[0,-16],minWidth:160,autoPanPaddingBottomRight:[12,44]}).addTo(map);
        pin = {marker,bus,card};
        pins.set(id,pin);
      } else if (pin.bus !== bus) move(pin,bus);
      const minutes = next?.left ? Math.max(0,Math.ceil((next.depart-journey.at)/60000)) : 0;
      const label = [kind,same,next?.left,minutes,passed,received].join('|');
      if (pin.label === label && pin.lastBus === bus) continue;
      pin.label = label;
      pin.lastBus = bus;
      const element = pin.marker.getElement();
      element.title = line.number+' · '+path.terminal+' yönü · #'+id;
      element.setAttribute('aria-label',element.title);
      const symbol = element.firstChild;
      symbol.className = 'train-symbol train-pin '+kind;
      symbol.style.setProperty('--heading',bus.heading+'deg');
      pin.marker.setZIndexOffset(next ? 1300 : same ? 1000 : 800);
      const rows = [line.number+' · Araç #'+id,path.terminal+' yönü'];
      if (next) rows.push(next.left ? next.left+' durak kaldı · ≈ '+minutes+' dk' : 'Durakta');
      if (passed) rows.push('Durağınızı geçti');
      rows.push('Son sorgu '+clock.format(received));
      pin.card.replaceChildren(...rows.map((text,i) => {
        const el = document.createElement(i ? 'span' : 'strong');
        el.textContent = text;
        return el;
      }));
      if (pin.marker.isPopupOpen()) pin.marker.getPopup().options.autoPan = false;
    }
    const text = message || (pins.size ? pins.size+' araç · '+clock.format(received) : 'Araç bildirilmedi');
    if (status.textContent !== text) status.textContent = text;
  }

  async function poll() {
    const current = controller = new AbortController();
    const timeout = setTimeout(() => current.abort(),24000);
    try {
      const result = await readFleet(line.number,paths,vehicles,current.signal,request);
      if (current !== controller) return;
      vehicles = result;
      received = Date.now();
      message = '';
    } catch {
      if (current !== controller) return;
      vehicles.clear();
      message = 'Konum alınamadı';
    } finally {
      clearTimeout(timeout);
    }
    render();
    timer = setTimeout(poll,message ? 60000 : 30000);
  }

  filter.onchange = render;
  return function update(active,plan,state) {
    journey = plan && state ? {...state,direction:plan.pattern.direction} : null;
    if (line !== active) {
      clearTimeout(timer);
      controller?.abort();
      controller = null;
      vehicles.clear();
      pins.forEach((pin,id) => remove(id,pin));
      line = active;
      bar.hidden = !line;
      if (!line) return;
      paths = fleetTracks(line);
      const selected = lastNumber === line.number ? filter.value : '';
      lastNumber = line.number;
      filter.replaceChildren(new Option('Tümü',''),...paths.map(p => new Option(p.direction ? 'Dönüş' : 'Gidiş',p.direction)));
      filter.value = selected;
      filter.hidden = paths.length < 2;
      message = 'Sorgulanıyor…';
      poll();
    }
    if (line) render();
  };
}
