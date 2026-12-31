// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.

import { serviceDate } from './service-date.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { boarding, minute, rankOptions, transferOptions } from '../scripts/advice.js';
import { calendarStatus, invalidFeed } from '../scripts/reliability.js';
import { departures, journeyOption } from '../scripts/near-departures.js';
import { createBus, planBus } from '../scripts/eshot.js';

const data=name=>JSON.parse(readFileSync(new URL('../data/eshot/'+name+'.json',import.meta.url)));
const index=data('index');
const route={duration:120,originGap:0,stopGap:0};

test('calendar follows each service day, including exceptions and partial expiration',()=>{
  const partial={calendar:[
    {service_id:'weekday',start_date:'20261201',end_date:'20270207',monday:'1'},
    {service_id:'weekend',start_date:'20261201',end_date:'20270213',sunday:'1'}
  ]};
  assert.equal(calendarStatus(partial,'2027-02-08'),'no-service');
  assert.equal(calendarStatus(partial,'2027-02-14'),'expired');
  const calendar=[{service_id:'s',start_date:'20261221',end_date:'20261222',monday:'1'}];
  const exceptions=[{date:'20261221',exception_type:'2',service_id:'s'},
    {date:'20261222',exception_type:'1',service_id:'s'}];
  assert.equal(calendarStatus({calendar,exceptions},'2026-12-21'),'no-service');
  assert.equal(calendarStatus({calendar,exceptions},'2026-12-22'),'valid');
  assert.equal(calendarStatus({calendar},'2026-12-20'),'future');
  assert.equal(calendarStatus(null),'missing');
});

test('boarding includes approach, entrance and mode allowances with a two-minute comfort threshold',()=>{
  const result=(mode,m,car)=>boarding(mode,route,{},[m*minute],0,car);
  assert.equal(result('metro',4).status,'tight');
  assert.equal(result('metro',6).status,'likely');
  assert.equal(result('izban',4).status,'late');
  assert.equal(result('izdeniz',6).status,'tight');
  assert.equal(result('izdeniz',6,true).status,'late');
  assert.equal(result('tramvay',3).status,'tight');
  assert.equal(result('eshot',3).status,'tight');
  assert.equal(result('eshot',91),null);
  const gps={accuracy:10,measured:Date.now()};
  assert.equal(boarding('metro',{...route,stopGap:10,originGap:5},gps,[4*minute],0).ready,260000);
});

test('unreliable GPS and disconnected endpoints never qualify for ranking',()=>{
  for (const [path,gps] of [[route,{accuracy:51,measured:Date.now()}],
    [route,{accuracy:5,measured:Date.now()-301000}],[null,{}],[{...route,stopGap:26},{}]]) {
    const advice=boarding('metro',path,gps,[10*minute],0);
    assert.equal(advice.status,'unknown');
    assert.deepEqual(rankOptions([{advice}]),[]);
  }
});

test('a missed departure can point to tomorrow but never to a distant morning service',()=>{
  const at=1439*minute;
  const advice=boarding('metro',route,{},[at-minute,at+minute,at+7*minute],at);
  assert.equal(advice.status,'late');
  assert.match(advice.label,/Yarın 00:06/);
  assert.equal(advice.eligible,at+7*minute);
  assert.equal(boarding('metro',route,{},[at,at+91*minute],at).eligible,undefined);
  const rows=[{key:'a',walk:90,advice},{key:'b',walk:60,advice},
    {key:'c',walk:100,advice:{eligible:at+6*minute}}];
  assert.deepEqual(rankOptions(rows).map(r=>r.key),['c','b','a']);
});

test('journey options exclude unrelated modes, destinations, opposite directions and transfers',()=>{
  const stations=[1,2,3,4].map(id=>({id,order:id}));
  const ctx={mode:'metro',from:stations[0],to:stations[2],lines:{metro:{stations}}};
  assert.equal(journeyOption({mode:'metro',code:2},ctx).to,3);
  for (const stop of [{mode:'metro',code:3},{mode:'metro',code:4},{mode:'izban',code:2}]) {
    assert.equal(journeyOption(stop,ctx),null);
  }
  assert.equal(journeyOption({mode:'tramvay',code:2},{...ctx,mode:'tramvay',tramPlan:{change:true}}),null);
});

test('446 uses the actual boarding platform and GTFS seconds, without any live stop-count conversion',async()=>{
  const date=serviceDate('2026-12-21'), line=createBus(data(446),index);
  const busPlan=planBus(line,21056,20027,date);
  const ctx={mode:'eshot',from:{id:21056},to:{id:20027},busPlan,lines:{eshot:line}};
  const stop={mode:'eshot',code:busPlan.pattern.stops[1].id};
  const choice=journeyOption(stop,ctx);
  assert.equal(choice.board,1);
  const at=540*minute;
  const [row]=await departures(stop,ctx,at,date,choice);
  const plan=planBus(line,choice.from,choice.to,date);
  assert.equal(row.depart,plan.trips.find(t=>t.depart>=at).depart);
  assert.equal(journeyOption({...stop,code:busPlan.pattern.stops[busPlan.exit].id},ctx),null);
  assert.equal(journeyOption({...stop,code:-1},ctx),null);
  await assert.rejects(departures(stop,ctx,at,'2099-02-08',choice),{message:invalidFeed});
});

test('transfer list only includes the quickest connected stop per mode within twelve minutes',()=>{
  const stops=['metro','metro','eshot','izdeniz','izban'].map((mode,key)=>({mode,key}));
  const rows=[120,90,720,721,12].map((duration,code)=>({code,duration,stopGap:code===4 ? 26 : 0}));
  assert.deepEqual(transferOptions(stops,rows).map(r=>r.stop.key),[1,2]);
});
