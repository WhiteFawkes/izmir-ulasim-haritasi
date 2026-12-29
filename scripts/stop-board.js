// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.

export function arrivals(rows) {
  if (!Array.isArray(rows)) throw Error('Invalid stop response');
  const unique = new Map();
  for (const row of rows) {
    const line = String(row?.HatNumarasi ?? '').trim();
    const left = row?.KalanDurakSayisi;
    if (!line || !Number.isInteger(left) || left < 0) continue;
    const name = String(row.HatAdi ?? '').trim();
    const id = Number(row.OtobusId);
    // Distinct vehicles on one route can be the same number of stops away.
    const key = id > 0 ? line + '/' + id : Symbol();
    const existing = unique.get(key);
    if (!existing || left < existing.left) unique.set(key,{line,name,left});
  }
  if (rows.length && !unique.size) throw Error('Missing stop counts');
  return [...unique.values()].sort((a,b) => a.left-b.left || a.line.localeCompare(b.line,'tr',{numeric:true}));
}

export async function fetchArrivals(code, signal, request = fetch) {
  const response = await request('https://openapi.izmir.bel.tr/api/iztek/duragayaklasanotobusler/'+code,
    {signal,cache:'no-store'});
  if (!response.ok) throw Error('Stop service unavailable');
  return arrivals(await response.json());
}

export function createStopBoard(map, networks, request, onTarget, onToggle) {
  const $ = selector => document.querySelector(selector);
  const board = $('#stop-board'), list = $('#stop-list'), nearby = $('#stop-near');
  const refresh = $('#stop-refresh'), target = $('#stop-target'), expand = $('#stop-expand');
  const pins = new Map();
  const clock = new Intl.DateTimeFormat('tr-TR',{timeZone:'Europe/Istanbul',hour:'2-digit',minute:'2-digit',second:'2-digit'});
  let line, locations, loading, active, controller, timer, halo;
  let routeStops = new Map();

  function stopRequests() {
    clearTimeout(timer);
    controller?.abort();
    controller = null;
    refresh.disabled = false;
    list.removeAttribute('aria-busy');
  }

  function message(text) {
    const item = document.createElement('p');
    item.textContent = text;
    list.replaceChildren(item);
  }

  function display(rows) {
    if (!rows.length) return message('Şu anda bu durağa yaklaşan otobüs bildirilmedi.');
    const items = document.createDocumentFragment();
    for (const bus of rows) {
      const item = document.createElement('div');
      const badge = document.createElement('b');
      const name = document.createElement('span');
      const count = document.createElement('strong');
      badge.textContent = bus.line;
      name.textContent = bus.name || 'ESHOT';
      count.textContent = bus.left ? bus.left + ' durak' : 'Durakta';
      item.append(badge,name,count);
      items.append(item);
    }
    const scroll = list.scrollTop;
    list.replaceChildren(items);
    list.scrollTop = scroll;
  }

  async function update() {
    stopRequests();
    if (!active || document.hidden) return;
    if (navigator.onLine===false) {
      message('Yaklaşan otobüsleri görmek için internete bağlan.');
      $('#stop-time').textContent='';
      return;
    }
    const current = controller = new AbortController();
    refresh.disabled = true;
    list.setAttribute('aria-busy','true');
    const timeout = setTimeout(() => current.abort(),10000);
    try {
      const rows = await fetchArrivals(active.code,current.signal,request);
      if (controller !== current) return;
      display(rows);
      $('#stop-time').textContent = clock.format(new Date()) + ' güncellemesi';
    } catch {
      if (controller !== current) return;
      message('Durak bilgisi alınamadı. Yeniden denemek için yenile düğmesine dokun.');
      $('#stop-time').textContent = '';
    } finally {
      clearTimeout(timeout);
      if (controller === current) {
        refresh.disabled = false;
        list.removeAttribute('aria-busy');
        timer = setTimeout(update,30000);
      }
    }
  }

  function setExpanded(value) {
    board.classList.toggle('full',value);
    expand.setAttribute('aria-expanded',String(value));
    expand.textContent = value ? 'Küçült' : 'Tümünü gör';
  }

  function close() {
    if (!active) return;
    stopRequests();
    active = null;
    halo.remove();
    board.hidden = true;
    $('#panel').inert = false;
    onToggle(false);
  }

  function showNearby() {
    nearby.hidden = true;
    if (!locations || !active) return;
    const stops = locations.nearby({lat:active.lat,lng:active.lon},55).filter(s => s.code !== active.code);
    if (!stops.length) return;
    nearby.replaceChildren(new Option('Yakındaki diğer duraklar',''),...stops.map(s =>
      new Option(s.name+' · '+s.code,s.code)));
    nearby.hidden = false;
  }

  function open(stop) {
    if (!active) {
      setExpanded(false);
      $('#panel').inert = true;
      onToggle(true);
    }
    active = stop;
    halo?.remove();
    halo = L.circleMarker([stop.lat,stop.lon],{radius:17,color:'#087952',weight:3,
      fillOpacity:.2,interactive:false}).addTo(map);
    board.hidden = false;
    $('#stop-title').textContent = stop.name;
    $('#stop-code').textContent = 'Durak ' + stop.code;
    $('#stop-time').textContent = '';
    const routeStop = routeStops.get(stop.code);
    target.hidden = !routeStop || String(routeStop.key) === $('#from').value || String(routeStop.key) === $('#to').value;
    board.scrollTop = list.scrollTop = 0;
    message('Otobüsler kontrol ediliyor…');
    showNearby();
    ensureLocations();
    update();
  }

  // Render only nearby stops in the current viewport. The route already has its own markers.
  function render() {
    const visible = new Set();
    if (line && map.getZoom() >= 15) {
      if (!locations) ensureLocations();
      const b = map.getBounds().pad(.05);
      for (const stop of locations?.within(b.getSouth(),b.getWest(),b.getNorth(),b.getEast()) ?? []) {
        if (routeStops.has(stop.code)) continue;
        visible.add(stop.code);
        if (pins.has(stop.code)) continue;
        const marker = L.marker(stop,{
          icon:L.divIcon({className:'bus-stop-pin',iconSize:[28,28]}),
          title:stop.name+' · '+stop.code,zIndexOffset:-500,riseOnHover:true
        }).on('click',() => open({...stop,lon:stop.lng})).addTo(map);
        pins.set(stop.code,marker);
      }
    }
    for (const [code,pin] of pins) if (!visible.has(code)) {
      pin.remove();
      pins.delete(code);
    }
  }

  async function ensureLocations() {
    if (locations || loading || !line) return;
    loading = true;
    try {
      locations = await networks.buses(line.index);
      if (!line) return;
      render();
      showNearby();
    } catch {
      // The selected line remains usable if the optional network layer is offline.
    } finally {
      loading = false;
    }
  }

  nearby.onchange = () => {
    const stop = locations.byCode.get(Number(nearby.value));
    if (stop) open({...stop,lon:stop.lng});
  };
  target.onclick = () => {
    const stop = routeStops.get(active.code);
    close();
    if (stop) onTarget(stop.key);
  };
  refresh.onclick = update;
  window.addEventListener('offline',update);
  window.addEventListener('online',update);
  expand.onclick = () => setExpanded(!board.classList.contains('full'));
  $('#stop-close').onclick = close;
  map.on('moveend',render);
  map.on('click',close);
  document.addEventListener('keydown',event => {
    if (event.key === 'Escape' && active) close();
  });
  document.addEventListener('visibilitychange',() => {
    if (!active) return;
    if (document.hidden) stopRequests();
    else {
      message('Otobüsler kontrol ediliyor…');
      $('#stop-time').textContent = '';
      update();
    }
  });
  return {
    open,close,
    get visible() { return !!active; },
    setRoute(bus,stops) {
      line = bus;
      routeStops = new Map(stops.map(s => [s.id,s]));
      render();
    }
  };
}
