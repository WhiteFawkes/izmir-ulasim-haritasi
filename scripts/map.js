// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { loadData } from './data.js?v=6';
import { streetLayer } from './roads.js?v=6';

// Static İzmir background. Coordinates in the place list are latitude, longitude.
export function addIzmirMap(map, notify) {
  map.attributionControl.setPrefix(false);
  map.attributionControl.addAttribution('© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>');
  map.createPane('geography').style.zIndex = 220;
  map.createPane('cityNames').style.zIndex = 320;
  const referenceZoom = 17;
  const origin = map.project([38.43, 27.18], referenceZoom);
  const water = {
    fillColor: '#b7e0f4',
    color: '#98cde5',
    weight: 1
  };
  const styles = {
    sea: water,
    water,
    green: {
      fillColor: '#dcebd9',
      stroke: false
    },
    road: {
      color: '#fff',
      weight: 2.6
    },
    minor: {
      color: '#fff',
      weight: 1.6
    }
  };
  loadData('izmir-map.geojson').then(data => {
    // Project each vertex once. Keep the paths in local pixel coordinates.
    const groups = [];
    for (const f of data.features) {
      const key = f.properties.kind;
      const polygon = f.geometry.type === 'MultiPolygon';
      const shapes = f.geometry.coordinates.map(part => {
        const bounds = L.bounds([]);
        const rings = (polygon ? part : [part]).map(line => line.map(([lon, lat]) => {
          const point = map.project([lat, lon], referenceZoom).subtract(origin);
          bounds.extend(point);
          return point;
        }));
        const paths = new Map();

        function pathAt(level) {
          if (key === 'water') level = referenceZoom;
          if (paths.has(level)) return paths.get(level);
          const path = new Path2D();
          for (const ring of rings) {
            const tolerance = .4 * 2 ** (referenceZoom - level);
            const points = key === 'water' ? ring : L.LineUtil.simplify(ring, tolerance);
            if (points.length < (polygon ? 4 : 2)) continue;
            path.moveTo(points[0].x, points[0].y);
            for (let i = 1; i < points.length; i++) path.lineTo(points[i].x, points[i].y);
            if (polygon) path.closePath();
          }
          if (paths.size >= 3) paths.delete(paths.keys().next().value);
          paths.set(level, path);
          return path;
        }
        return {
          bounds,
          pathAt
        };
      });
      groups.push({
        key,
        style: styles[key],
        shapes
      });
    }
    const canvas = L.DomUtil.create('canvas', 'leaflet-layer', map.getPane('geography'));
    const ctx = canvas.getContext('2d');
    const drawStreets = streetLayer(ctx,notify);
    let lastZoom, coverage, lastOrigin;

    function redraw() {
      const z = map.getZoom(),
        size = map.getSize();
      const top = map.containerPointToLayerPoint([0, 0]).round();
      const view = L.bounds(top, top.add(size));
      const pixelOrigin = map.getPixelOrigin();
      if (lastZoom === z && lastOrigin.equals(pixelOrigin) && coverage.contains(view)) return;
      lastZoom = z;
      lastOrigin = pixelOrigin.clone();
      const extra = size.multiplyBy(.15).round();
      const start = top.subtract(extra),
        extent = size.add(extra.multiplyBy(2));
      coverage = L.bounds(start, start.add(extent));
      L.DomUtil.setPosition(canvas, start);
      const ratio = Math.min(devicePixelRatio || 1, 2);
      const width = Math.ceil(extent.x * ratio),
        height = Math.ceil(extent.y * ratio);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        canvas.style.width = extent.x + 'px';
        canvas.style.height = extent.y + 'px';
      }
      ctx.resetTransform();
      ctx.clearRect(0, 0, width, height);
      const scale = map.getZoomScale(z, referenceZoom);
      const offset = origin.multiplyBy(scale).subtract(pixelOrigin).subtract(start);
      const clip = L.bounds(offset.divideBy(-scale), extent.subtract(offset).divideBy(scale));
      ctx.setTransform(ratio * scale, 0, 0, ratio * scale, ratio * offset.x, ratio * offset.y);
      ctx.lineJoin = ctx.lineCap = 'round';
      for (const {
          key,
          style,
          shapes
        }
        of groups) {
        if (style.fillColor) ctx.fillStyle = style.fillColor;
        let weight = style.weight;
        if (key === 'road') weight = Math.min(weight, Math.max(.85, 1.2 + (z - 10) * .7));
        if (key === 'minor') weight = Math.min(weight, Math.max(.55, .7 + (z - 10) * .3));
        if (style.color) {
          ctx.strokeStyle = style.color;
          ctx.lineWidth = weight / scale
        }
        for (const shape of shapes) {
          if (!clip.intersects(shape.bounds)) continue;
          const path = shape.pathAt(Math.ceil(z));
          if (style.fillColor) ctx.fill(path, 'evenodd');
          if (style.color) ctx.stroke(path);
        }
      }
      drawStreets(z,pixelOrigin.add(start),extent,ratio);
    }
    map.on('move resize', redraw);
    redraw();
  }).catch(() => notify('İzmir haritası yüklenemedi. Sayfayı yenileyin.'));

  const drawings = {
    agora: `<g stroke="#846245"><path fill="#e7bc82" d="M2 44v-4h36v4zM5 40V19h5v21m7 0V19h5v21m7 0V19h5v21"/>
      <path fill="#fff0ca" d="M3 14h33v5H3zM2 14 20 5l18 9zM4 35h7v5H4zm12 0h7v5h-7zm12 0h7v5h-7z"/>
      <path d="M4 22h7m5 0h7m5 0h7M15 11h10"/></g>`,
    bazaar: `<path fill="#9bc6b5" d="M7 20a13 13 0 0 1 26 0Z"/><path d="M20 3v4m-6 12q0-8 6-12 6 4 6 12"/>
      <path fill="#ffe5b3" d="M4 18h32v26H4z"/><path fill="#694837" d="M15 44V32q5-9 10 0v12"/>
      <path fill="#e5724c" d="M4 18h32l3 7q-4 5-8 0-4 5-8 0-3 5-6 0-4 5-8 0-4 5-8 0z"/>
      <path fill="#fff5d8" d="M11 18h6v7q-4 5-8 0zm12 0h6l2 7q-4 5-8 0z"/><path d="M8 32h3v6H8zm21 0h3v6h-3z"/>`,
    park: `<g stroke="#427763"><path fill="#e0f4ec" d="M20 6a15 15 0 1 0 .1 0Z"/>
      <path d="M20 6v30M5 21h30M10 11l20 20m0-20L10 31"/><path stroke-width="3" d="m11 43 9-22 9 22"/>
      <g fill="#f9ba58"><circle cx="20" cy="6" r="3"/><circle cx="5" cy="21" r="3"/><circle cx="35" cy="21" r="3"/></g>
      <g fill="#ef8870"><circle cx="9" cy="10" r="3"/><circle cx="31" cy="10" r="3"/><circle cx="9" cy="32" r="3"/><circle cx="31" cy="32" r="3"/></g>
      <circle cx="20" cy="21" r="3" fill="#fff"/><path d="M4 44h32"/></g>`,
    square: `<g stroke="#88796a" stroke-width="1">
      <path fill="#f5e6cf" d="M4 44h32v2H4zM8 41h24v3H8zM6 19h28l-9 11 2 11H13l2-11Z"/>
      <path fill="#c0aa91" d="M20 21l14-2-9 11 2 11h-7Z"/>
      <path fill="#fff4dc" d="M2 17l9 1 1-2 8 2 8-2 1 2 9-1-2 5-8 1-8 3-8-3-8-1Z"/>
      <path d="M12 19v4m16-4v4m-8-4v7m-3 4v8m6-8v8"/></g>
      <g fill="#514239" stroke="#392f2b" stroke-width=".85">
      <path d="M18 17 8 15l-3-5-3 1-1-2 4-4 1 2q3 0 4 5l4-1Zm4 0 10-2 3-5 3 1 1-2-4-4-1 2q-3 0-4 5l-4-1Z"/>
      <path d="M15 17l3-7 5-1 3-5 2 1 2 3-2 1-1-1-2 6-4 4Z"/>
      <circle cx="11" cy="6" r="1.7"/><circle cx="20" cy="3" r="1.8"/><circle cx="29" cy="6" r="1.7"/>
      <path stroke-width="2" d="m11 8 2 5m16-5-2 5M20 5v6m-4-9 3 6 5-2M8 14l-5 1m29-1 5 1"/>
      <path stroke="#c19669" d="m7 10 3 4 4-1m11-2-2 3-5 1m15-5-3 4"/></g>`,
    cable: `<g stroke="#414f65"><path d="M1 15 39 3M16 10l4 8h6" stroke-width="2"/>
      <rect x="5" y="18" width="30" height="25" rx="7" fill="#e6624b"/>
      <path fill="#d7f3ff" d="M9 32v-6q0-4 4-4h14q4 0 4 4v6Z"/><path d="M20 22v10"/>
      <path stroke="white" d="M14 38h12"/></g>`,
    grove: `<g stroke="#376d59"><path fill="#589c74" d="M22 32 30 9l9 23z"/><path fill="#93c46d" d="M3 32 11 7l9 25z"/>
      <path fill="#42967a" d="M10 35 20 3l10 32z"/><path d="M11 32v5m9-10v12m10-7v5M3 38h34"/></g>
      <path stroke="#4284ac" d="M2 43q5 3 9 0 5 3 9 0 5 3 9 0 5 3 9 0"/>`,
    clock: `<path fill="#f4cc8b" d="M6 45v-9l7-5v-5h2V14h-2v-3h3V7l4-6 4 6v4h3v3h-2v12h2v5l7 5v9z"/>
      <path d="M10 34h20M13 27h14M13 14h14M20 18v6M4 45h32"/>
      <circle fill="white" cx="20" cy="10" r="4"/><path d="M20 8v2l2 1"/>
      <path fill="#966242" d="M17 45v-6q3-5 6 0v6M9 44v-5q2-4 4 0v5M27 44v-5q2-4 4 0v5"/> `,
    lift: `<path fill="#d38161" d="M7 45V33h4V12h18v21h4v12Z"/>
      <path fill="#fee4b8" d="M7 8h26v7H7zM9 7l4-4h14l4 4Z"/>
      <path d="M5 15h30M8 33h24M15 19v10m5-10v10m5-10v10M13 9v4m7-4v4m7-4v4"/>
      <path fill="#644439" d="M16 45v-6a4 4 0 0 1 8 0v6Z"/>`,
    gar: `<path fill="#ffe1a8" d="M2 44V26h36v18Z"/><path fill="#c87352" d="M1 26l5-6h28l5 6z"/>
      <path fill="#fff0cc" d="M11 44V21l9-9 9 9v23Z"/><circle cx="20" cy="22" r="3" fill="white"/>
      <path fill="#456888" d="M16 44V33a4 4 0 0 1 8 0v11Z"/><path d="M6 31v6m28-6v6M1 44h38"/>`,
    bakery: `<ellipse cx="20" cy="30" rx="17" ry="12" fill="#eda649"/>
      <path fill="#ffda82" d="M5 31Q9 13 28 20Q41 27 25 35Q8 41 9 29Q12 20 24 24Q31 29 20 31Q14 32 18 27" />
      <path d="M13 15q-4-4 0-8m9 8q-4-5 0-9"/>`,
    pier: `<g stroke="#266184"><path fill="white" d="M6 29V16h9v-5h10v5h9v13Z"/>
      <path d="M11 20h3m5 0h2m5 0h3M20 11V5"/>
      <path fill="#489dcc" d="M2 30l18-6 18 6-7 10H9Z"/>
      <path d="M20 25v12M2 43q5 4 9 0 5 4 9 0 5 4 9 0 5 4 9 0"/></g>`
  };
  const places = [
    [0, 38.4395, 27.1468, 'Alsancak Garı', 'gar'],
    [0, 38.41888, 27.12865, 'Saat Kulesi', 'clock'],
    [2, 38.40865, 27.1175, 'Tarihi Asansör', 'lift'],
    [1, 38.38469, 27.04653, 'Balçova Teleferik', 'cable'],
    [1, 38.40944, 27.06143, 'İnciraltı', 'grove'],
    [2, 38.41898, 27.13843, 'Agora Ören Yeri', 'agora'],
    [2, 38.427902, 27.145175, 'Kültürpark', 'park'],
    [2, 38.43574, 27.13943, 'Gündoğdu Meydanı', 'square'],
    [2, 38.41828, 27.13227, 'Kemeraltı Çarşısı', 'bazaar'],
    [13, 38.4328, 27.1366, 'Kordon', 'kordon'],
    [2, 38.43921, 27.14384, 'Dostlar Fırını', 'bakery'],
    [13, 38.45234, 27.09743, 'Bostanlı', 'pier'],
    [14, 38.45528, 27.12035, 'Karşıyaka', 'pier'],
    [15, 38.41878, 27.12513, 'Konak', 'pier'],
    [15, 38.43898, 27.14071, 'Alsancak', 'pier'],
    [14, 38.42876, 27.13234, 'Pasaport', 'pier'],
    [13, 38.40579, 27.07019, 'Üçkuyular', 'pier'],
    [14, 38.39967, 27.08348, 'Göztepe', 'pier'],
    [14, 38.40859, 27.10632, 'Karantina', 'pier'],
    [10, 38.43, 27.415, 'Kemalpaşa'],
    [10, 38.21, 27.647, 'Bayındır'],
    [9, 38.51, 26.81, 'İzmir Körfezi', 'gulf'],
    [12, 38.432, 27.061, 'İzmir Körfezi', 'gulf'],
    [9, 38.46, 27.235, 'Bornova'],
    [9, 38.37, 27.197, 'Buca'],
    [9, 38.67, 26.755, 'Foça'],
    [9, 38.322, 26.76, 'Urla'],
    [10, 38.389, 27.045, 'Balçova'],
    [10, 38.25, 27.094, 'Menderes'],
    [10, 38.09, 27.735, 'Tire'],
    [10, 38.23, 27.97, 'Ödemiş'],
    [10, 38.36, 26.31, 'Çeşme'],
    [10, 38.196, 26.84, 'Seferihisar'],
    [10, 39.12, 27.18, 'Bergama'],
    [10, 38.637, 26.51, 'Karaburun'],
    [11, 38.399, 27.002, 'Narlıdere'],
    [11, 38.473, 27.159, 'Bayraklı'],
    [11, 38.41, 27.147, 'Konak'],
    [12, 38.499, 27.038, 'Çiğli'],
    [12, 38.468, 27.108, 'Karşıyaka'],
    [12, 38.33, 27.126, 'Gaziemir']
  ];

  const openingZoom = map.getZoom();
  const initialZoom = openingZoom - 2;
  const labels = new Map();
  const fixedTypes = new Set(['gar', 'clock', 'park', 'square']);
  const fixedMarkers = new Map();

  let ferryMode = false;
  function pinLandmarks(z, used, all) {
    const sizes = new Map();
    // Reserve the exact coordinates of fixed landmarks before arranging nearby icons.
    const symbols = places.filter(p => drawings[p[4]]);
    symbols.sort((a, b) => Number(fixedTypes.has(b[4])) - Number(fixedTypes.has(a[4])));
    for (const place of symbols) {
      const [min, lat, lon, name, type] = place;
      const fixed = fixedTypes.has(type);
      const existing = fixedMarkers.get(place);
      if (ferryMode && type === 'pier') {
        existing?.remove();
        fixedMarkers.delete(place);
        continue;
      }
      const p = map.project([lat, lon], z);
      const size = Math.min(type === 'pier' ? 21 : 38, Math.max(7, Math.round(16 * 2 ** ((z - 10) / (z < 10 ? 1 : 4)))));
      const height = Math.round(size * 1.2);
      const centered = rectAt(p, size, height, 0, 0);
      if (!all && (!fixed || (min && (z + .001 < initialZoom + min || used.some(b => !b.station && overlaps(centered, b)))))) {
        existing?.remove();
        fixedMarkers.delete(place);
        continue;
      }
      const box = fixed ? centered : nearestSpace(p, size, height, used, centered);
      used.push(box);
      sizes.set(place, {
        size,
        height,
        dx: box.dx,
        dy: box.dy
      });
      const layout = [size, box.dx, box.dy].join('/');
      if (existing?.options.layout === layout) continue;
      existing?.remove();
      const icon = L.divIcon({
        className: 'city-place pinned ' + type,
        html: leader(box, size, height) + '<svg viewBox="0 0 40 48" role="img" aria-label="' + name + '">' + drawings[type] + '</svg>',
        iconSize: [size, height],
        iconAnchor: [size / 2 - box.dx, height / 2 - box.dy]
      });
      fixedMarkers.set(place, L.marker([lat, lon], {
        icon,
        layout,
        pane: 'cityNames',
        interactive: false,
        keyboard: false
      }).addTo(map));
    }
    return sizes;
  }

  function overlaps(a, b) {
    return a.l < b.r + 4 && a.r > b.l - 4 && a.t < b.b + 4 && a.b > b.t - 4
  }
  let stations = [];

  function rectAt(p, w, h, dx, dy) {
    const x = p.x + dx,
      y = p.y + dy;
    return {
      dx,
      dy,
      l: x - w / 2,
      r: x + w / 2,
      t: y - h / 2,
      b: y + h / 2
    };
  }

  function nearestSpace(p, w, h, used, preferred) {
    if (preferred && !used.some(b => overlaps(preferred, b))) return preferred;
    for (let radius = 8;; radius += 6) {
      for (let i = 0; i < 16; i++) {
        const angle = i * Math.PI / 8;
        const box = rectAt(p, w, h, Math.round(radius * Math.cos(angle)), Math.round(radius * Math.sin(angle)));
        if (!used.some(b => overlaps(box, b))) return box;
      }
    }
  }

  function leader({
    dx,
    dy
  }, w, h, gap = 0) {
    const length = Math.hypot(dx, dy);
    if (!length) return '';
    const edge = Math.min(w / 2 / Math.abs(dx || .001), h / 2 / Math.abs(dy || .001)) * length;
    if (length - edge - gap < 5) return '';
    return '<b class="place-link" style="left:' + (w / 2 - dx) + 'px;top:' + (h / 2 - dy) + 'px;width:' + (length - edge) + 'px;transform:rotate(' + Math.atan2(dy, dx) + 'rad);border-left:' + gap + 'px solid transparent"></b>';
  }
  const measure = document.createElement('canvas').getContext('2d');

  function placement(p, w, h, type, used, fixed) {
    const above = [0, -h / 2 - 3],
      below = [0, h / 2 + 5],
      left = [-w / 2 - 9, 0],
      right = [w / 2 + 9, 0];
    const choices = {
      lift: [below, left, above, right, [left[0], 36],
        [right[0], 36]
      ]
    };
    const positions = fixed ? [
        [0, (h + fixed.height) / 2 + 5],
        [(w + fixed.size) / 2 + 5, 0],
        [0, -(h + fixed.height) / 2 - 5],
        [-(w + fixed.size) / 2 - 5, 0]
      ] :
      choices[type] || (drawings[type] ? [above, below, left, right] : [
        [0, 0]
      ]);
    const candidates = positions.map(([dx, dy]) => rectAt(p, w, h, dx, dy));
    const clear = candidates.find(a => !used.some(b => overlaps(a, b)));
    if (clear || !choices[type]) return clear;
    // Give the lift a second placement pass around station labels.
    return candidates.find(a => !used.some(b => !b.station && overlaps(a, b)));
  }

  function showPlaces() {
    const z = map.getZoom(),
      used = [];
    for (const marker of stations) {
      const {
        x,
        y
      } = map.project(marker.getLatLng(), z);
      const radius = marker.options.endpoint ? 15 : 8;
      used.push({
        station: true,
        l: x - radius,
        r: x + radius,
        t: y - radius,
        b: y + radius
      });
      if (marker.getTooltip()?.options.permanent) {
        const width = marker.options.title.length * 8 + 24;
        const above = marker.options.side === 'top';
        const l = above ? x - width / 2 : marker.options.side === 'left' ? x - width - 16 : x + 16;
        used.push({
          station: true,
          l,
          r: l + width,
          t: above ? y - 61 : y - 16,
          b: above ? y - 16 : y + 16
        });
      }
    }
    const all = z + .001 >= openingZoom;
    const pins = pinLandmarks(z, used, all);
    const visible = new Set();
    for (const place of places) {
      const [min, lat, lon, name, type] = place;
      if (ferryMode && type === 'pier') continue;
      const picture = drawings[type],
        pier = type === 'pier',
        gulf = type === 'gulf';
      const fixed = pins.get(place);
      if (fixedTypes.has(type) && !fixed) continue;
      const overview = !picture && min <= 10;
      const threshold = picture && !pier ? (min === 0 ? 0 : initialZoom + min) : min;
      if (gulf && min === 9 && z >= 12) continue;
      if (!all && ((!overview && z + .001 < threshold) || (!picture && z > min + 4))) continue;
      if (all && gulf && min === 12 && z < 12) continue;
      const point = map.project([lat, lon], z);
      const p = fixed ? point.add([fixed.dx, fixed.dy]) : point;
      const title = pier ? name + ' İskelesi' : name;
      const compact = picture && !fixed && !pier && z < 13;
      measure.font = picture ? '650 11px system-ui' : '600 14px system-ui';
      const w = Math.ceil(measure.measureText(title).width) + (picture ? 8 : 20);
      const h = fixed ? 18 : picture ? (pier ? 43 : compact ? 48 : 64) : 22;
      let box = placement(p, w, h, type, used, fixed);
      if (!box && all) box = nearestSpace(p, w, h, used);
      if (!box) continue;
      used.push(box);
      visible.add(place);
      const key = [box.dx, box.dy, h, fixed?.dx, fixed?.dy, fixed?.size].join('/');
      if (labels.get(place)?.options.layout === key) continue;
      labels.get(place)?.remove();
      const svg = picture && !fixed ? '<svg viewBox="0 0 40 48" aria-hidden="true">' + picture + '</svg>' : '';
      const anchor = [w / 2 - box.dx - (fixed?.dx || 0), h / 2 - box.dy - (fixed?.dy || 0)];
      const dot = svg ? '<i style="left:' + anchor[0] + 'px;top:' + anchor[1] + 'px"></i>' : '';
      const icon = L.divIcon({
        className: 'city-place ' + (compact ? 'compact ' : '') + (picture ? 'landmark ' + type : gulf ? 'gulf' : type === 'kordon' ? 'kordon' : 'district'),
        html: (all ? leader(box, w, h, (fixed?.height || 0) / 2) : '') + dot + svg + '<span>' + title + '</span>',
        iconSize: [w, h],
        iconAnchor: anchor
      });
      labels.set(place, L.marker([lat, lon], {
        icon,
        layout: key,
        pane: 'cityNames',
        interactive: false,
        keyboard: false
      }).addTo(map));
    }
    for (const [place, marker] of labels) {
      if (visible.has(place)) continue;
      marker.remove();
      labels.delete(place);
    }
  }
  map.on('zoomend', () => requestAnimationFrame(showPlaces));
  showPlaces();
  return {
    setStations(markers, ferry = false) {
      ferryMode = ferry;
      stations = markers;
      showPlaces()
    }
  };
}
