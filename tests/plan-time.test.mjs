// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connect, ranked, busTrips } from '../scripts/journeys.js';
import { searchTime, planClock, shiftDay } from '../scripts/plan-time.js';
import { clockMs, DAY } from '../scripts/clock.js';
import { minute } from '../scripts/advice.js';
import { piers, sailingTimes } from '../scripts/izdeniz.js';

const now=new Date('2026-12-30T20:30:00Z'); // 23:30 İzmir
const date='2026-12-31';
const when=(kind,time)=>searchTime({kind,date,time},now);
const walk=seconds=>({seconds,distance:seconds*1.25});
const metro={mode:'metro',key:'m',title:'Metro'};
const bus={mode:'eshot',key:'b',title:'ESHOT 446'};
const route={start:walk(60),finish:walk(120),transfer:walk(180),rides:[metro,bus]};
const ride=(a,b,extra={})=>({depart:clockMs(a),arrive:clockMs(b),...extra});
const plan=(candidate,first,second,query,origin={})=>connect(candidate,
  new Map([['m',first],['b',second]]),query.at,origin,query);

test('İzmir time validation stays independent of the browser timezone at midnight',()=>{
  assert.equal(searchTime({},now).at,clockMs('23:30'));
  assert.equal(when('arrive','00:12').earliest,-30*minute);
  assert.equal(shiftDay(date,1),'2027-01-01');
  assert.match(planClock(-minute,date),/30 .*23:59/);
  assert.match(planClock(DAY+10000,date),/1 .*00:00:10/);
  assert.equal(planClock(8*minute,date),'00:08');
  assert.throws(()=>searchTime({kind:'depart',date:'2026-12-30',time:'23:29'},now),/geçti/);
  assert.throws(()=>searchTime({kind:'last',date:'2027-02-29'},now),/tarih/);
  assert.throws(()=>when('arrive','24:00'),/saat/);
});

test('arrival deadline includes both walks, exact transfer cutoff and a reachable fallback',()=>{
  const first=[ride('08:10','08:30'),ride('08:15','08:34'),ride('08:20','08:35')];
  const second=[ride('08:38','08:58'),ride('08:39','08:58:01')];
  const result=plan(route,first,second,when('arrive','09:00'));
  assert.equal(result.at,clockMs('08:12'));
  assert.equal(result.arrival,clockMs('09:00'));
  assert.equal(result.previous.at,clockMs('08:07'));
  assert.equal(plan(route,first,second,when('arrive','08:59')),null);
  const gps={accuracy:45,measured:Date.now()};
  assert.equal(plan(route,first,second,when('arrive','09:00'),gps).at,clockMs('08:11:24'));
  assert.equal(plan(route,first,second,when('arrive','09:00'),{...gps,accuracy:51}),null);
});

test('last service respects GTFS 24:xx, a missed final transfer and next-day continuation',()=>{
  const first=[ride('23:40','23:55'),ride('24:03','24:11',{serviceOffset:0}),
    ride('24:05','24:15',{serviceOffset:0}),ride('24:07','24:12',{serviceOffset:1})];
  const second=[ride('24:15','24:30',{serviceOffset:1})];
  const result=plan(route,first,second,when('last'));
  assert.equal(result.at,DAY);
  assert.equal(result.arrival,clockMs('24:32'));
  assert.equal(result.previous.at,clockMs('23:37'));
  assert.equal(plan(route,first.slice(2),second,when('last')),null);
});

test('arrive by midnight may start the day before, but a missed trip is never revived',()=>{
  const direct={start:walk(60),finish:walk(60),rides:[metro]};
  const previous={depart:-15*minute,arrive:9*minute,serviceOffset:-1};
  const result=plan(direct,[previous],[],when('arrive','00:10'));
  assert.equal(result.at,-18*minute);
  assert.equal(plan(direct,[{...previous,depart:-28*minute}],[],when('arrive','00:10')),null);
  assert.equal(plan(direct,[previous],[],when('last')),null);
});

test('latest leave time accounts for car ferry access, not just the last published departure',()=>{
  const direct={start:walk(0),finish:walk(0),rides:[{...metro,mode:'izdeniz'}]};
  const first=[ride('20:20','20:50',{car:true}),ride('20:19','20:49')];
  assert.equal(plan(direct,first,[],when('last')).at,clockMs('20:16'));
  const options=[{at:10,latest:true,arrival:12,walk:0,rides:[metro]},
    {at:11,latest:true,arrival:14,walk:10,rides:[bus]}];
  assert.equal(ranked(options,'fast')[0].at,11);
  assert.equal(ranked(options,'walk')[0].at,10);
});

test('regular departure search retains the 90 minute limit while last service searches the day',()=>{
  const direct={start:walk(0),finish:walk(0),rides:[metro]};
  const trips=[ride('06:00','06:20'),ride('20:30','20:50')];
  assert.equal(plan(direct,trips,[],when('depart','16:00')),null);
  assert.equal(plan(direct,trips,[],when('depart','19:00')).rides[0].depart,clockMs('20:30'));
  assert.equal(plan(direct,trips,[],when('last')).rides[0].depart,clockMs('20:30'));
});

test('holiday replacements and weekend service use only the selected GTFS service day',()=>{
  const feed={calendar:[
    {service_id:'normal',start_date:'20261201',end_date:'20270131',friday:'1'},
    {service_id:'weekend',start_date:'20261201',end_date:'20270131',saturday:'1'}
  ],exceptions:[{date:'20270101',service_id:'normal',exception_type:'2'},
                {date:'20270101',service_id:'holiday',exception_type:'1'}]};
  const starts={normal:[80000],holiday:[70000],weekend:[60000]};
  const first={...bus,pattern:{bus:{offsets:[0,600],starts}},i:0,j:1};
  for (const [date,seconds] of [['2027-01-01',70000],['2027-01-02',60000],['2027-01-08',80000]]) {
    const query=searchTime({kind:'last',date},now);
    const result=connect({start:walk(0),finish:walk(0),rides:[first]},
      new Map([['b',busTrips(first,feed,date)]]),query.at,{},query);
    assert.equal(result.rides[0].depart,(seconds+10)*1000);
  }
});

test('planned ferry journeys reject ambiguous cancellations, unconfirmed arrivals and wrong weekdays',async()=>{
  const seferler=['08:00','09:00','10:00','11:00'].map(KalkisSaati=>({KalkisSaati,VarisYerleri:[{iskeleAdi:'Konak'}]}));
  seferler[1].IptalMi=true;
  const rows=seferler.map((e,i)=>({IptalMi:i===2 ? null : false,
    seferSaatleri:[e,{VarisSaati:['08:20','09:20','10:20',null][i]}]}));
  let incomplete=false,gunId=4;
  const run=()=>sailingTimes({id:3},{id:1},piers(),date,async path=>
    path.startsWith('iskelesefersaatleri') ? {gunId,seferler} : [{seferSatirlari:rows}],()=>{incomplete=true;});
  assert.deepEqual((await run()).map(r=>r.depart),[clockMs('08:00')]);
  assert.ok(incomplete);
  gunId=3;
  await assert.rejects(run(),/day/);
});
