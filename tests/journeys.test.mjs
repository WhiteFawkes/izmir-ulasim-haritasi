// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { serviceDate } from './service-date.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { busTrips, catalog, connect, journeys, ranked, scheduleOptions, visiblePlans, walkLeg } from '../scripts/journeys.js';
import { busSearch } from '../scripts/stop-search.js';
import { localStations } from '../scripts/izban.js';
import { piers, sailingTimes } from '../scripts/izdeniz.js';
import { createBus, planBus } from '../scripts/eshot.js';
import { createMetro } from '../scripts/metro.js';
import { createTram } from '../scripts/tramvay.js';
import { clockMs, DAY } from '../scripts/clock.js';
import { searchTime } from '../scripts/plan-time.js';
import { boarding, minute } from '../scripts/advice.js';
import { transportLocations } from '../scripts/locations.js';
import { routeStops, tilesFor } from '../scripts/walking-engine.js';

const read=name=>readFileSync(new URL('../data/'+name,import.meta.url));
const data=name=>JSON.parse(read(name));
const date=serviceDate('2026-12-21'),at=clockMs('09:00');
const index=data('eshot/index.json'),buses=data('journeys.json');
const metro=createMetro(data('metro-schedule.json'),data('metro-track.geojson').features);
const trams=createTram(data('tramvay-schedule.json'),data('tramvay-track.geojson').features);
const networks=transportLocations(async name=>data(name));
const lines={izban:{stations:localStations()},izdeniz:{stations:piers()},metro};
for (const [mode,line] of Object.entries(lines)) networks.register(mode,line.stations);
networks.register('tramvay',[...trams.values()].flatMap(t=>t.stations));
const busStops=await networks.buses(index);
const tower={name:'Saat Kulesi',lat:38.418970,lng:27.128228};
const {stops,search}=catalog({lines,trams,busStops,places:[tower]});
const graph=data('walking/index.json');
const cache=new Map();
function tile(name) {
  if (!cache.has(name)) {
    const bytes=gunzipSync(read('walking/'+name));
    cache.set(name,new Int32Array(bytes.buffer,bytes.byteOffset,bytes.length/4));
  }
  return cache.get(name);
}
function context() {
  return {date,at,metro,trams,index,buses,lines,stops,nearby:networks.nearby,
    signal:new AbortController().signal,missing:new Set(),progress:()=>{},
    compare:(origin,codes)=>{
      const limit=origin.transfer ? 720 : 2000;
      return routeStops(graph,tilesFor(graph,origin,limit).map(tile),origin,codes,limit);
    }};
}

test('search accepts Turkish names, landmarks, modes and physical stop codes',()=>{
  assert.equal(search('konak saat kulesi')[0].point,tower);
  assert.equal(search('halkapinar metro')[0].point.key,'metro/6');
  assert.equal(search('21056')[0].point.key,'eshot/21056');
  assert.equal(search('bostanli iskelesi')[0].point.key,'izdeniz/3');
});

test('at least 20 distinct opposing platform pairs expose the correct line, code and terminal',()=>{
  const directory=catalog({lines,trams,busStops,index,buses,places:[]});
  const picker=busSearch(index,buses,busStops.byCode);
  const pairs=new Set();
  for (const [number] of index.lines) {
    const [a,b]=buses.filter(p=>p.number===number);
    if (!b || a.codes.at(-1)===b.codes.at(-1)) continue;
    const code=a.codes.slice(1,-1).find(id=>b.codes.slice(1,-1).some(c=>c!==id && index.names[id]===index.names[c]));
    if (!code) continue;
    const name=index.names[code];
    const opposite=b.codes.find(id=>index.names[id]===name && id!==code);
    if (pairs.has(name)) continue;
    const matches=directory.search(number+' '+name);
    const buttons=picker(name);
    for (const [id,pattern] of [[code,a],[opposite,b]]) {
      const item=matches.find(e=>e.point.code===id);
      assert.ok(item?.detail.startsWith(number+' → '+index.names[pattern.codes.at(-1)]+' · '+id),number+' · '+name);
      assert.equal(buttons.find(r=>r.number===number && r.code===id).hint.pattern,pattern);
    }
    pairs.add(name);
    if (pairs.size===20) break;
  }
  assert.equal(pairs.size,20);
});

test('search prioritizes stop codes, compatible directions and proximity without demanding GPS',()=>{
  const directory=catalog({lines,trams,busStops,index,places:[],preferredLine:'446'});
  assert.equal(directory.search('21056')[0].point.code,21056);
  directory.setBuses(buses);
  const position=busStops.byCode.get(21055);
  const picker=busSearch(index,buses,busStops.byCode);
  const results=picker('446 İlkevler',position);
  assert.ok(results.every(row=>row.number==='446'));
  assert.equal(results[0].code,21055);
  assert.equal(results[0].distance,0);
  assert.equal(directory.search('ilkevler',{position})[0].point.code,21055);
  assert.match(directory.search('ilkevler',{position})[0].detail,/446 → İzkent Son Durak · 21055 · ≈ 0 m/);
  const other=busStops.byCode.get(20027);
  assert.equal(directory.search('ilkevler',{position,other})[0].point.code,21056);
  assert.equal(directory.search('21055',{other})[0].point.code,21055);
  assert.match(directory.search('21056')[0].detail,/446 → Bostanlı İskele · 21056$/);
  assert.equal(directory.search('halkapınar metro')[0].point.key,'metro/6');
});

test('journey index reproduces all bus patterns and stop offsets without map geometry',()=>{
  let n=0;
  for (const [number] of index.lines) {
    const raw=data('eshot/'+number+'.json');
    for (const [i,{codes,starts,offsets}] of raw.patterns.entries()) {
      assert.deepEqual(buses[n++],{number,index:i,codes,offsets,starts});
    }
  }
  assert.equal(n,buses.length);
  const bus=buses.find(b=>b.number==='446');
  const full=createBus(data('eshot/446.json'),index);
  const plan=planBus(full,bus.codes[3],bus.codes[6],date);
  const trips=busTrips({pattern:{bus},i:3,j:6},index,date);
  assert.deepEqual(trips.map(t=>t.depart).sort((a,b)=>a-b),plan.trips.map(t=>t.depart));
});

test('reverse egress follows one-way links in the passenger direction',()=>{
  const graph={stops:{1:[1,0],2:[2,0]}};
  const tiles=[[1,0,0,2,5000,0,1]];
  const origin={lat:38.5,lng:27,reverse:true};
  const [route]=routeStops(graph,tiles,{...origin,key:'eshot/2'},['eshot/1']);
  assert.equal(route.distance,50);
  assert.ok(route.points[0][1]<route.points.at(-1)[1]);
  assert.deepEqual(routeStops(graph,tiles,{...origin,key:'eshot/1'},['eshot/2']),[]);
  assert.equal(walkLeg({...route,stopGap:26}),null);
});

test('a late transfer skips missed departures and includes egress past midnight',()=>{
  const start={distance:75,seconds:60},transfer={distance:150,seconds:120},finish={distance:45,seconds:40};
  const route={start,transfer,finish,rides:[{mode:'izban',key:'a'},{mode:'metro',key:'b'}]};
  const schedules=new Map([
    ['a',[{depart:clockMs('23:55'),arrive:DAY}]],
    ['b',[{depart:DAY+180000,arrive:DAY+480000}]]
  ]);
  assert.equal(connect(route,schedules,clockMs('23:50')),null);
  schedules.get('b').push({depart:DAY+300000,arrive:DAY+600000});
  const plan=connect(route,schedules,clockMs('23:50'));
  assert.equal(plan.arrival,DAY+640000);
  assert.equal(plan.walk,270);
  assert.equal(connect(route,schedules,clockMs('23:52')),null);
});

test('planner agrees with nearby departures on location accuracy, gaps and the first boarding horizon',()=>{
  const start=walkLeg({duration:60,distance:75,originGap:0,stopGap:0});
  const candidate={start,finish:{seconds:0,distance:0},rides:[{mode:'metro',key:'m'}]};
  const departures=[at+190000,at+216000,at+220000];
  for (const accuracy of [undefined,0,45,50,51]) {
    const location={accuracy,measured:Date.now()};
    for (const times of [departures,[at+90*minute],[at+91*minute]]) {
      const schedules=new Map([['m',times.map(depart=>({depart,arrive:depart+minute}))]]);
      const result=connect(candidate,schedules,at,location);
      const advice=boarding('metro',start,location,times,at);
      assert.equal(result?.rides[0].depart,advice?.eligible,'accuracy '+accuracy);
    }
  }
  const route=walkLeg({...start,originGap:2.3,stopGap:3.5});
  const gps={accuracy:45,measured:Date.now()};
  const ready=boarding('metro',route,gps,[at+4*minute],at).ready;
  const schedules=new Map([['m',[ready-1,ready].map(depart=>({depart,arrive:depart+minute}))]]);
  assert.equal(connect({...candidate,start:route},schedules,at,gps).rides[0].depart,ready);
});

test('a later first ride rescues a transfer beyond the maximum wait, even overnight',()=>{
  const zero={seconds:0,distance:0};
  const candidate={start:zero,finish:zero,rides:[{mode:'metro',key:'m'},{mode:'eshot',key:'b'}]};
  for (const base of [at,clockMs('23:40')]) {
    const ride=(d,a)=>({depart:base+d*minute,arrive:base+a*minute});
    const schedules=new Map([['m',[ride(5,15),ride(20,30)]],['b',[ride(110,120)]]]);
    const result=connect(candidate,schedules,base);
    assert.equal(result?.arrival,base+120*minute);
    assert.equal(result.rides[0].depart,base+20*minute);
    for (const wait of [89,90,91]) {
      schedules.set('b',[ride(30+wait,130)]);
      assert.equal(Boolean(connect(candidate,schedules,base)),wait<=90);
    }
  }
});

test('compare connections against exhaustive search with mixed ferry margins and unordered trips',()=>{
  const start=walkLeg({duration:60,distance:75,originGap:0,stopGap:0});
  const candidate={start,finish:{seconds:0,distance:0},transfer:start,
    rides:[{mode:'metro',key:'m'},{mode:'izdeniz',key:'f'}]};
  const location={accuracy:45,measured:Date.now()};
  const ride=(d,a,car=false)=>({depart:at+d*minute,arrive:at+a*minute,car});
  const first=[ride(20,32),ride(3,9),ride(5,15),ride(25,30),ride(89,98)];
  for (let i=0;i<=200;i++) {
    const second=[ride(i+4,i+8,true),ride(i,i+20),ride(i+3,i+12)];
    const valid=first.flatMap(a=>second.filter(b=>a.depart>=at+216000 &&
      b.depart-a.arrive>=(1+(b.car ? 5 : 3))*minute && b.depart-a.arrive<=91*minute));
    const result=connect(candidate,new Map([['m',first],['f',second]]),at,location);
    assert.equal(result?.arrival,valid.length ? Math.min(...valid.map(b=>b.arrive)) : undefined);
  }
});

test('ranking changes with walking distance, arrival time and transfers',()=>{
  const a={arrival:5,walk:40,rides:[{title:'A'},{title:'B'}]};
  const b={arrival:10,walk:10,rides:[{title:'C'},{title:'D'}]};
  const c={arrival:20,walk:75,rides:[{title:'E'}]};
  assert.deepEqual(['fast','walk','changes'].map(key=>ranked([a,b,c],key)[0]),[a,b,c]);
});

test('a cancelled sailing or one without arrival cannot anchor a connection',async()=>{
  const entry=KalkisSaati=>({KalkisSaati,VarisYerleri:[{iskeleAdi:'Konak'}]});
  const board=[{...entry('09:10'),IptalMi:true},entry('09:20'),entry('09:30')];
  const rows=board.map((e,i)=>({seferSaatleri:[e,{VarisSaati:['09:25',null,'09:45'][i]}]}));
  const trips=await sailingTimes({id:3},{id:1},piers(),date,async path=>
    path.startsWith('iskelesefersaatleri') ? {seferler:board} : [{seferSatirlari:rows}]);
  assert.deepEqual(trips.map(t=>t.depart),[clockMs('09:30')]);
});

test('Nergiz to the clock tower combines İZBAN, a real Halkapınar walk, Metro and final walk',async t=>{
  t.mock.method(globalThis,'fetch',async url=>Response.json(url.endsWith('/14/21')
    ? [{HareketSaati:'09:08',VarisSaati:'09:18'}] : url.includes('izdeniz') ? {seferler:[]} : []));
  const plans=await journeys(stops.get('izban/14'),tower,context());
  const plan=plans.find(p=>p.rides.map(r=>r.mode).join()==='izban,metro');
  assert.deepEqual(plan.rides.map(r=>[r.from.code,r.to.code]),[[14,21],[6,2]]);
  assert.ok(plan.transfer.points.length>1 && plan.finish.points.length>1);
  assert.ok(plan.rides[1].depart>=plan.rides[0].arrive+(plan.transfer.seconds+120)*1000);
  assert.ok(plan.arrival>plan.rides[1].arrive);
});

test('municipal failures leave local Metro options usable and cancellation stops a search',async t=>{
  t.mock.method(globalThis,'fetch',async ()=>{ throw Error('offline'); });
  const ctx=context(), from=stops.get('metro/6'), to=stops.get('metro/2');
  const plans=await journeys(from,to,ctx);
  assert.ok(plans.some(p=>p.rides.length===1 && p.rides[0].mode==='metro'));
  assert.ok(ctx.missing.size);
  await assert.rejects(journeys(from,to,{...ctx,signal:AbortSignal.abort()}),{name:'AbortError'});
});

test('local options are interactive before remote timetables and keep their identity on completion',async t=>{
  let release;
  const pending=new Promise(resolve=>{release=resolve;});
  t.mock.method(globalThis,'fetch',async ()=>pending);
  const ctx=context(),zero={seconds:0,distance:0};
  const options=['metro','izban'].map(mode=>({start:zero,finish:zero,
    rides:[{mode,title:mode,from:{code:mode==='metro' ? 6 : 160},to:{code:mode==='metro' ? 2 : 161},key:mode}]}));
  let local;
  ctx.onLocal=plans=>{ local=plans; };
  const all=scheduleOptions(options,{},ctx);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(local.length,1);
  assert.equal(local[0].rides[0].mode,'metro');
  release(Response.json([{HareketSaati:'09:05',VarisSaati:'09:20'}]));
  const final=await all;
  assert.equal(final.length,2);
  assert.ok(final.includes(local[0]));
  assert.equal(local.length,1);
});

test('an explicitly selected route survives faster arrivals, duplicate titles and the five-result limit',()=>{
  const route=(title,arrival)=>({rides:[{title}],arrival,walk:0});
  const selected=route('metro',99);
  const options=[selected,route('metro',1),...Array.from({length:6},(_,i)=>route('bus'+i,i+2))];
  const visible=visiblePlans(options,'fast',selected);
  assert.equal(visible.length,5);
  assert.ok(visible.includes(selected));
  assert.equal(new Set(visible.map(p=>p.rides[0].title)).size,5);
  assert.equal(visiblePlans(options,'fast')[0].arrival,1);
});

test('the thirteenth remote leg is announced and fetched only on demand without repeating the first batch',async t=>{
  const calls=[];
  t.mock.method(globalThis,'fetch',async url=>{
    calls.push(url);
    return Response.json([{HareketSaati:'09:05',VarisSaati:'09:20'}]);
  });
  const ctx=context(),zero={seconds:0,distance:0};
  const options=Array.from({length:13},(_,i)=>({start:zero,finish:zero,
    rides:[{mode:'izban',from:{code:100+i},to:{code:150},key:'r'+i}]}));
  let more;
  ctx.onMore=next=>{more=next;};
  const plans=await scheduleOptions(options,{},ctx);
  assert.equal(plans.length,12);
  assert.equal(calls.length,12);
  assert.equal(typeof more,'function');
  assert.equal((await more()).length,13);
  assert.equal(more,null);
  assert.equal(calls.length,13);
  assert.equal(new Set(calls).size,13);
  assert.equal(ctx.missing.size,0);
});

test('future journeys use dated local schedules and never replay municipal responses',async t=>{
  const request=t.mock.method(globalThis,'fetch',async ()=>{ throw Error('unexpected remote call'); });
  const now=new Date('2026-12-18T10:00:00Z');
  const origin=stops.get('metro/6'), destination=stops.get('metro/2');
  for (const kind of ['depart','arrive','last']) {
    const when=searchTime({kind,date,time:'09:00'},now);
    const ctx={...context(),at:when.at,when};
    const plans=await journeys(origin,destination,ctx);
    assert.equal(ctx.missing.size,0);
    const direct=plans.find(p=>p.rides.length===1 && p.rides[0].mode==='metro');
    assert.ok(direct);
    if (kind==='depart') assert.ok(direct.rides[0].depart>=when.at+2*minute);
    if (kind==='arrive') assert.ok(direct.arrival<=when.at);
    if (kind==='last') {
      const expected=metro.departures({id:6},{id:2},date).filter(r=>r.serviceOffset===0);
      assert.equal(direct.rides[0].depart,expected.at(-1).depart);
      assert.equal(direct.previous.rides[0].depart,expected.at(-2).depart);
    }
  }
  const when=searchTime({kind:'last',date:'2099-09-01'},now);
  const ctx={...context(),date:when.date,at:when.at,when};
  assert.deepEqual(await journeys(origin,destination,ctx),[]);
  assert.deepEqual(ctx.missing,new Set(['Metro','Tramvay','ESHOT']));
  assert.equal(request.mock.callCount(),0);
});

test('late scheduled departure never copies an undated İZBAN trip into tomorrow',async t=>{
  t.mock.method(globalThis,'fetch',async ()=>Response.json([{HareketSaati:'00:15',VarisSaati:'00:40'}]));
  const when=searchTime({kind:'depart',date,time:'23:50'},new Date(date+'T15:00:00Z'));
  const ctx={...context(),at:when.at,when};
  const zero={seconds:0,distance:0};
  const options=[{start:zero,finish:zero,rides:[{mode:'izban',key:'late',from:{code:201},to:{code:202}}]}];
  assert.deepEqual(await scheduleOptions(options,{},ctx),[]);
  ctx.when.kind='now';
  assert.deepEqual(await scheduleOptions(options,{},ctx),[]);
});

test('a confirmed late departure may arrive after midnight on Friday and at year end',async t=>{
  t.mock.method(globalThis,'fetch',async ()=>Response.json([
    {HareketSaati:'23:56',VarisSaati:'00:21'}, {HareketSaati:'00:05',VarisSaati:'00:30'}
  ]));
  const zero={seconds:0,distance:0};
  const options=[{start:zero,finish:zero,rides:[{mode:'izban',key:'late',from:{code:203},to:{code:204}}]}];
  for (const date of ['2026-12-31','2027-01-01']) for (const kind of ['now','depart']) {
    const when=searchTime({kind,date,time:'23:50'},new Date(date+'T20:50:00Z'));
    const [plan]=await scheduleOptions(options,{},{...context(),when,at:when.at,date});
    assert.equal(plan.rides[0].depart,clockMs('23:56'));
    assert.equal(plan.arrival,DAY+21*minute);
  }
});
