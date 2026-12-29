// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { loadData } from './data.js?v=9';
import { streetLayer } from './roads.js?v=9';

export function drawGeography(map,notify) {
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
        // Retain geographic bounds and project vertices only for visible shapes.
        let rings = polygon ? part : [part];
        let west=Infinity, east=-Infinity, south=Infinity, north=-Infinity;
        for (const ring of rings) for (const [lon,lat] of ring) {
          west=Math.min(west,lon);
          east=Math.max(east,lon);
          south=Math.min(south,lat);
          north=Math.max(north,lat);
        }
        let paths;

        function pathAt(level) {
          if (key === 'water') level = referenceZoom;
          if (!paths) {
            paths=new Map();
            rings=rings.map(ring=>ring.map(([lon,lat])=>map.project([lat,lon],referenceZoom).subtract(origin)));
          }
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
          west,east,south,north,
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
      const nw = map.unproject(pixelOrigin.add(start),z);
      const se = map.unproject(pixelOrigin.add(start).add(extent),z);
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
          if (shape.west>se.lng || shape.east<nw.lng || shape.north<se.lat || shape.south>nw.lat) continue;
          const path = shape.pathAt(Math.ceil(z));
          if (style.fillColor) ctx.fill(path, 'evenodd');
          if (style.color) ctx.stroke(path);
        }
      }
      drawStreets(z,pixelOrigin.add(start),extent,ratio);
    }
    let frame;
    function queueRedraw() {
      if (frame || document.hidden) return;
      frame=requestAnimationFrame(()=>{
        frame=null;
        redraw();
      });
    }
    map.on('move resize',queueRedraw);
    document.addEventListener('visibilitychange',queueRedraw);
    redraw();
  }).catch(() => notify('İzmir haritası yüklenemedi. Sayfayı yenileyin.'));
}
