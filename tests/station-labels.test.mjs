// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { labelPosition } from '../scripts/station-labels.js';

test('station labels use the same footprint for collisions and landmark placement',()=>{
  const occupied=[{l:0,r:90,t:30,b:70}];
  const point={x:100,y:50};
  assert.equal(labelPosition(point,80,30,'left',occupied,false),null);
  const chosen=labelPosition(point,80,30,'left',occupied,true);
  assert.equal(chosen.direction,'right');
  assert.equal(chosen.rect.l,point.x+chosen.box.l);
  assert.equal(chosen.rect.t,point.y+chosen.box.t);
  assert.equal(chosen.rect.r-chosen.rect.l,80);
});
