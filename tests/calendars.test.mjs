// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { directions, inspect, severity } from '../tools/check_calendars.mjs';
import { serviceDate } from './service-date.mjs';

const start='2026-12-30';
const daily={service_id:'daily',start_date:'20261201',end_date:'20270401',
  monday:'1',tuesday:'1',wednesday:'1',thursday:'1',friday:'1',saturday:'1',sunday:'1'};
const weekly={...daily,service_id:'weekly',saturday:'0',sunday:'0',end_date:'20270207'};
const feed={calendar:[daily,weekly],lines:[['1'],['2']]};
const buses=[{number:'1',index:0,starts:{daily:[0]}},{number:'2',index:1,starts:{weekly:[3600]}}];
const rows=directions(feed,buses);

test('dated regression examples follow a replacement calendar without extending it',()=>{
  assert.equal(serviceDate('2026-12-21',[feed]),'2026-12-21');
  const next={calendar:[{...daily,start_date:'20270208'}]};
  assert.equal(serviceDate('2026-12-21',[feed,next]),'2027-02-15');
  assert.throws(()=>serviceDate('2027-06-01',[feed]),/No shared/);
});

test('detect partial weekday expiry even when another line still runs',()=>{
  assert.deepEqual(inspect(feed,rows,start),{
    days:40,date:'2027-02-08',status:'direction coverage loss',lost:['2/1']
  });
  assert.deepEqual(inspect(feed,rows,'2026-12-25'),{days:45});
  assert.deepEqual(inspect(feed,rows,'2026-12-26').days,44);
  assert.throws(()=>inspect(feed,rows,'2027-02-29'),/YYYY-MM-DD/);
});

test('honor service exceptions, weekends and replacement calendars without mutating the feed',()=>{
  const exceptions=[{service_id:'weekly',date:'20270208',exception_type:'1'},
    {service_id:'weekly',date:'20270209',exception_type:'2'}];
  assert.equal(inspect({...feed,exceptions},rows,start).date,'2027-02-10');
  const replacement={...weekly,start_date:'20270208',end_date:'20270401',service_id:'new'};
  const updated={...feed,calendar:[daily,weekly,replacement]};
  const active=directions(updated,[buses[0],{...buses[1],starts:{weekly:[0],new:[0]}}]);
  assert.deepEqual(inspect(updated,active,start),{days:45});
  assert.equal(feed.calendar[1].end_date,'20270207');
});

test('spot a missing bus line and orphaned rail directions, including empty departures',()=>{
  assert.deepEqual(inspect(feed,directions(feed,[buses[0]]),start).lost,['2']);
  const metro={calendar:[daily],patterns:[[[1],[2]],[[2],[1]]],trips:[['daily',0,0]]};
  assert.deepEqual(inspect(metro,directions(metro),start).lost,['M1 2→1']);
  const tram={calendar:[daily],directions:[{line:'KONAK',id:1,starts:{daily:[],unknown:[1]}}]};
  assert.deepEqual(inspect(tram,directions(tram),start).lost,['KONAK/1']);
  assert.equal(inspect(feed,[rows[1]],'2027-01-02').status,'no departures');
});

test('calendar alerts escalate at 30, 14 and 7 days, including a complete service gap',()=>{
  assert.deepEqual([31,30,15,14,8,7,0].map(severity),
    ['notice','warning','warning','error','error','critical','critical']);
  const coverage=inspect({calendar:[{...daily,end_date:'20270207'}]},[rows[0]],'2027-02-06');
  assert.deepEqual(coverage,{days:2,date:'2027-02-08',status:'expired'});
});
