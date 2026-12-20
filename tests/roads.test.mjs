// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { visibleTiles, roadWidths } from '../scripts/roads.js';

const read = name => JSON.parse(readFileSync(new URL('../data/'+name+'.json',import.meta.url)));
const index = read('roads/index');

test('Street width and visibility follow the road hierarchy', () => {
  assert.equal(roadWidths(13)[4],0);
  for (const zoom of [12.5,13,14,15,16,17]) {
    const widths = roadWidths(zoom);
    assert.ok(widths.every((value,i) => value >= 0 && (!i || widths[i-1] >= value)));
    if (zoom >= 15) assert.ok(widths.every(width => width > 0));
  }
});

test('Fractional zoom and tile seams preserve road coordinates', () => {
  const tiles = new Set(['0-0','1-0','2-0']);
  const zoom = index.zoom+.7;
  const span = 256*2**(zoom-index.zoom);
  const visible = visibleTiles({...index,tiles},zoom,span-10,0,50,90);
  assert.deepEqual(visible.map(tile => tile.key),['1-0','0-0']);
  const [right,left] = visible;
  assert.ok(Math.abs(left.dx+index.extent*left.scale-right.dx)<1e-8);
});

test('Every indexed tile is readable and all ESHOT platforms have a road within 100 m', () => {
  const {extent,zoom} = index;
  const world = extent * 2**zoom;
  const stops = read('eshot/locations').map(([code,lat,lon]) => {
    const phi = lat*Math.PI/180;
    const x = world*(lon+180)/360;
    const y = world*(1-Math.asinh(Math.tan(phi))/Math.PI)/2;
    const radius = world*100/(40075017*Math.cos(phi));
    return {code,x,y,radius,found:false};
  });
  for (const key of index.tiles) {
    const [x,y] = key.split('-').map(n => Number(n)*extent);
    const nearby = stops.filter(s => !s.found && s.x >= x-s.radius && s.x <= x+extent+s.radius &&
      s.y >= y-s.radius && s.y <= y+extent+s.radius);
    const groups = read('roads/'+key);
    assert.equal(groups.length,roadWidths(17).length);
    for (const group of groups) for (const line of group) {
      assert.ok(line.length >= 4 && line.length%2 === 0);
      assert.ok(line.every(n => Number.isInteger(n) && n>=-1 && n<=extent+1));
    }
    for (const stop of nearby) {
      const px = stop.x-x, py = stop.y-y, r = stop.radius;
      stop.found = groups.some(group => group.some(line => {
        for (let i=2; i<line.length; i+=2) {
          const ax=line[i-2], ay=line[i-1], bx=line[i], by=line[i+1];
          if (px+r < Math.min(ax,bx) || px-r > Math.max(ax,bx) ||
              py+r < Math.min(ay,by) || py-r > Math.max(ay,by)) continue;
          const dx = bx-ax, dy = by-ay;
          const t = Math.max(0,Math.min(1,((px-ax)*dx+(py-ay)*dy)/(dx*dx+dy*dy || 1)));
          if (Math.hypot(px-ax-t*dx,py-ay-t*dy) <= r) return true;
        }
        return false;
      }));
    }
  }
  assert.deepEqual(stops.filter(s => !s.found).map(s => s.code),[]);
});
