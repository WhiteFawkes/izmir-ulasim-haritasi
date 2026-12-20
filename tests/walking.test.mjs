// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import test from 'node:test';
import assert from 'node:assert/strict';
import { localHost, walkingService, walkingRoute, rankWalks, walkingLabel } from '../scripts/walking.js';

const origin = {lat:38.515,lng:27.0534};
const stops = [
  {code:21062,lat:38.515433,lng:27.051964},
  {code:21053,lat:38.5159,lng:27.0546}
];
const snap = {distance:1};
const matrix = {code:'Ok',sources:[snap],destinations:[snap,snap],
  distances:[[265.3,150.8]],durations:[[212.2,120.4]]};
const geometry = {type:'LineString',coordinates:[[27.053408,38.514995],[27.051969,38.51543]]};
const route = {code:'Ok',waypoints:[snap,snap],routes:[{geometry,distance:265.3,duration:212.2}]};

test('İlkevler walking times change the order without losing platform codes', () => {
  const ranked = rankWalks(stops,matrix);
  assert.deepEqual(ranked.map(item => item.code),[21053,21062]);
  assert.equal(walkingLabel(ranked[0]),'≈ 2 dk · 151 m');
  assert.equal(walkingLabel(ranked[1]),'≈ 4 dk · 265 m');
  assert.equal(walkingLabel({distance:14.1,duration:11.3}),'≈ 11 sn · 14 m');
});

test('Missing routes and distant snaps never become zero-minute shortcuts', () => {
  assert.deepEqual(rankWalks(stops,{...matrix,durations:[[null,0]],distances:[[null,0]]}),
    [{code:21053,distance:0,duration:0}]);
  assert.equal(rankWalks(stops,{...matrix,destinations:[snap,{distance:41}]}).length,1);
  assert.throws(() => rankWalks(stops,{...matrix,sources:[{distance:41}]}));
  assert.throws(() => rankWalks(stops,{...matrix,durations:[[1]]}));
  assert.throws(() => walkingRoute({...route,waypoints:[{distance:90},snap]}));
  assert.throws(() => walkingRoute({code:'NoRoute'}));
  assert.throws(() => walkingRoute({...route,routes:[{...route.routes[0],geometry:{...geometry,coordinates:[[0,0],[1,1]]}}]}));
  assert.deepEqual(walkingRoute(route).points[0],[38.514995,27.053408]);
});

test('The public site cannot send coordinates to the local test provider', async () => {
  for (const host of ['localhost','127.0.0.1','[::1]','192.168.1.20','10.2.0.3','172.31.1.5']) assert.ok(localHost(host));
  for (const host of ['whitefawkes.github.io','localhost.example.org','172.32.1.3','192.168.0.1.example.org']) {
    let called = false;
    const service = walkingService(host,() => { called = true; });
    await assert.rejects(service.compare(origin,stops,new AbortController().signal),/Local testing only/);
    assert.equal(called,false);
  }
});

test('One walking matrix is limited to five stops and route requests are paced and cancellable', async t => {
  t.mock.timers.enable({apis:['Date','setTimeout'],now:1000});
  const calls = [];
  const service = walkingService('localhost',async (url,options) => {
    calls.push(url);
    assert.equal(options.credentials,'omit');
    if (url.includes('/table/')) return Response.json({...matrix,destinations:Array(5).fill(snap),
      durations:[[0,1,2,3,4]],distances:[[0,1,2,3,4]]});
    return Response.json(route);
  });
  const signal = new AbortController().signal;
  await service.compare(origin,[...stops,...stops,...stops],signal);
  assert.ok(calls[0].includes('/routed-foot/table/v1/foot/27.053400,38.515000;'));
  assert.ok(calls[0].includes('sources=0&destinations=1;2;3;4;5&annotations=distance,duration'));
  const cancelled = new AbortController();
  const pending = service.route(origin,stops[1],cancelled.signal);
  cancelled.abort();
  await assert.rejects(pending,{name:'AbortError'});
  const result = service.route(origin,stops[0],signal);
  t.mock.timers.tick(1099);
  assert.equal(calls.length,1);
  t.mock.timers.tick(1);
  assert.equal((await result).distance,265.3);
  assert.ok(calls[1].includes('/routed-foot/route/v1/foot/27.053400,38.515000;27.051964,38.515433?'));
});
