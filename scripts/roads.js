// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { loadData } from './data.js?v=9';

// Order matches tools/update_roads.py. Widths are CSS pixels, independent of screen density.
export function roadWidths(zoom) {
  const detail = zoom-13;
  return [
    2.65 + detail*.95,
    1.8 + detail*.75,
    .75 + detail*.68,
    Math.max(0, Math.min(2.35, (detail-.5)*.8)),
    Math.max(0, Math.min(1.55, (detail-1.4)*.7))
  ];
}

export function visibleTiles(index, zoom, left, top, width, height) {
  const span = 256 * 2 ** (zoom-index.zoom);
  const visible = [];
  for (let x = Math.floor(left/span); x < (left+width)/span; x++) {
    for (let y = Math.floor(top/span); y < (top+height)/span; y++) {
      const key = x+'-'+y;
      if (!index.tiles.has(key)) continue;
      const dx = x*span-left, dy = y*span-top;
      visible.push({key,dx,dy,scale:span/index.extent,
        priority:Math.hypot(dx+(span-width)/2,dy+(span-height)/2)});
    }
  }
  return visible.sort((a,b) => a.priority-b.priority);
}

function compile(groups) {
  return groups.map(lines => {
    const path = new Path2D();
    for (const line of lines) {
      path.moveTo(line[0],line[1]);
      for (let i=2; i<line.length; i+=2) path.lineTo(line[i],line[i+1]);
    }
    return path;
  });
}

export function streetLayer(ctx,notify) {
  const cache = new Map(), loading = new Set();
  let index, view, notified = false;

  function paint(tile,paths) {
    const {ratio,widths} = view;
    const {scale,dx,dy} = tile;
    ctx.save();
    ctx.setTransform(scale*ratio,0,0,scale*ratio,dx*ratio,dy*ratio);
    ctx.strokeStyle = '#fff';
    ctx.lineCap = ctx.lineJoin = 'round';
    paths.forEach((path,i) => {
      if (!widths[i]) return;
      ctx.lineWidth = widths[i]/scale;
      ctx.stroke(path);
    });
    ctx.restore();
  }

  function pump() {
    while (!document.hidden && view?.queue.length && loading.size < 4) {
      const key = view.queue.shift();
      if (loading.has(key) || cache.has(key)) continue;
      loading.add(key);
      loadData('roads/'+key+'.json').then(compile).then(paths => {
        cache.set(key,paths);
        if (cache.size > 48) cache.delete(cache.keys().next().value);
        // A pan or zoom may have replaced the canvas contents during the fetch.
        const tile = view?.tiles.get(key);
        if (tile) paint(tile,paths);
      }).catch(unavailable).finally(() => {
        loading.delete(key);
        pump();
      });
    }
  }

  function unavailable() {
    if (!navigator.onLine) return;
    if (!notified) notify('Bazı sokaklar yüklenemedi. Ana yollar gösteriliyor.');
    notified = true;
  }

  function render() {
    if (!view || !index) return;
    const tiles = visibleTiles(index,...view.bounds);
    view.tiles = new Map(tiles.map(t => [t.key,t]));
    for (const tile of tiles) {
      const paths = cache.get(tile.key);
      if (!paths) view.queue.push(tile.key);
      else {
        cache.delete(tile.key);
        cache.set(tile.key,paths);
        paint(tile,paths);
      }
    }
    pump();
  }

  document.addEventListener('visibilitychange',pump);
  window.addEventListener('online',render);
  loadData('roads/index.json').then(data => {
    index = {...data,tiles:new Set(data.tiles)};
    render();
  }).catch(unavailable);

  return (zoom,start,size,ratio) => {
    view = zoom < 12.5 ? null : {
      bounds:[zoom,start.x,start.y,size.x,size.y],ratio,widths:roadWidths(zoom),queue:[]
    };
    render();
  };
}
