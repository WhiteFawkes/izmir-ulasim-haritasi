// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { serviceDate } from './service-date.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { buildNetwork,pilot } from '../scripts/raptor.js';
import { journeys,scheduleOptions } from '../scripts/journeys.js';
import { guideSteps } from '../scripts/journey-guide.js';
import { clockMs,DAY } from '../scripts/clock.js';
import { context,busStops,stops } from '../tools/raptor/network.mjs';
import { footpaths } from '../tools/raptor/footpaths.mjs';

const edges=JSON.parse(gunzipSync(readFileSync(new URL('../data/transfers.bin',import.meta.url))));
const row={date:serviceDate('2027-01-09'),time:'17:45',avoidStairs:true};
const from=stops.get('eshot/12724'),to=stops.get('eshot/32265');

test('two transfers from Peker to Ulucak keep separate walking routes, times and guide steps',async()=>{
  const ctx={...context(row),busStops};
  assert.deepEqual(await journeys(from,to,ctx),[]);
  const fallback=pilot(buildNetwork(ctx,edges));
  const [plan]=await journeys(from,to,{...ctx,fallback});
  assert.deepEqual(plan.rides.map(r=>[r.title,r.from.code,r.to.code]),[
    ['ESHOT 157',12724,10010],['Metro',2,12],['ESHOT 966',31778,32265]
  ]);
  assert.deepEqual(plan.transfers.map(t=>t.distance),[240,68]);
  assert.equal(plan.walk,308);
  assert.equal(plan.arrival,clockMs('19:41:39'));
  for (const [i,leg] of plan.transfers.entries()) {
    assert.ok(leg.points.length>1 && !leg.steps);
    const wait=plan.rides[i+1].depart-plan.rides[i].arrive-leg.seconds*1000;
    assert.ok(wait>=(i ? 60000 : 120000) && wait<=5400000);
  }
  const steps=guideSteps(plan,[from,to]);
  assert.deepEqual(steps.map(s=>s.kind),['board','ride','walk','board','ride','walk','board','ride']);
  assert.equal(steps[2].walk,plan.transfers[0]);
  assert.equal(steps[5].walk,plan.transfers[1]);
});

test('existing options and reverse searches bypass the pilot',async()=>{
  const ctx={...context(row),busStops,fallback:()=>assert.fail('unexpected pilot')};
  assert.ok((await journeys(stops.get('metro/6'),stops.get('metro/2'),ctx)).length);
  for (const kind of ['arrive','last']) {
    await journeys(from,to,{...ctx,when:{...ctx.when,kind,earliest:0}});
  }
  const unavailable={...ctx,index:null,metro:null,trams:null,buses:null};
  assert.deepEqual(await journeys(from,to,unavailable),[]);
  for (const bus of ctx.buses) for (const code of bus.codes) {
    assert.ok(busStops.linesByStop.get(code).includes(bus.number));
  }
});

test('the same-day planner can use the local pilot without any remote timetable',async()=>{
  const ctx=context(row);
  ctx.when={kind:'now',date:row.date,current:row.date,at:ctx.at};
  const [plan]=await journeys(from,to,{...ctx,busStops,fallback:pilot(buildNetwork(ctx,edges))});
  assert.equal(plan.rides.length,3);
  assert.equal(plan.transfers.length,2);
});

test('pilot waits for the last municipal batch and respects a late success',async t=>{
  const ctx=context(row);
  let more,calls=0;
  ctx.onMore=load=>{more=load;};
  t.mock.method(globalThis,'fetch',async url=>Response.json(url.endsWith('/412/450')
    ? [{HareketSaati:'18:00',VarisSaati:'18:30'}] : []));
  for (const offset of [300,400]) {
    const zero={seconds:0,distance:0};
    const options=Array.from({length:13},(_,i)=>({start:zero,finish:zero,
      rides:[{mode:'izban',key:'i'+i,from:{code:offset+i},to:{code:450}}]}));
    assert.deepEqual(await scheduleOptions(options,{},ctx,()=>{calls++;return [];}),[]);
    assert.equal(calls,offset===300 ? 0 : 1);
    const plans=await more();
    assert.equal(plans.length,offset===300 ? 0 : 1);
    assert.equal(calls,1);
  }
});

const zero={seconds:0,distance:0,points:[]};

test('a missing tram feed does not suppress a valid bus/Metro/bus connection',async()=>{
  const ctx={...context(row),busStops,trams:null,gaps:new Set()};
  const [plan]=await journeys(from,to,{...ctx,fallback:pilot(buildNetwork(ctx,edges))});
  assert.deepEqual(plan.rides.map(r=>r.mode),['eshot','metro','eshot']);
  assert.deepEqual([...ctx.missing],['Tramvay']);
  assert.equal(ctx.gaps.size,0);
});

test('an ESHOT calendar gap allows a rail-only pilot and never borrows the following day',async()=>{
  const ctx={...context({...row,date:'2027-02-08'}),busStops,gaps:new Set()};
  // Freeze the service boundary independently of future feed renewals.
  ctx.index={calendar:[{service_id:'sun',start_date:'20270207',end_date:'20270207',sunday:'1'}]};
  let called=false;
  const fallback=pilot(buildNetwork(ctx,edges));
  await journeys(from,to,{...ctx,fallback:async (...args)=>{
    called=true;
    return fallback(...args);
  }});
  assert.ok(called);
  assert.deepEqual([...ctx.gaps],['ESHOT']);
  const point=code=>({key:'eshot/'+code,code});
  const stops=new Map([1,2].map(i=>[point(i).key,point(i)]));
  const index={calendar:[...ctx.index.calendar,
    {service_id:'tue',start_date:'20270209',end_date:'20270209',tuesday:'1'}]};
  const buses=[{number:'1',codes:[1,2],starts:{sun:[86460],tue:[60]},offsets:[0,600]}];
  const search=pilot(buildNetwork({stops,index,buses},{}));
  const query=at=>search({},new Map([['eshot/1',zero]]),new Map([['eshot/2',zero]]),{...ctx,at});
  assert.equal((await query(0))[0].arrival,660000);
  assert.deepEqual(await query(DAY-60000),[]);
});
function run({first=[60],middle=[720],last=[1400],at=0,avoidStairs=false,edges={},verify=()=>[],signal,
              origin={},extra=[]}={}) {
  const index={calendar:[{service_id:'s',start_date:'20270104',end_date:'20270104',monday:'1'}]};
  const line=(number,codes,times)=>({number,codes,starts:{s:times},offsets:[0,600]});
  const buses=[line('1',[1,2],first),line('2',[edges['eshot/2'] ? 5 : 2,3],middle),
    line('3',[3,4],last),...extra];
  const points=new Map([1,2,3,4,5].map(code=>['eshot/'+code,{key:'eshot/'+code,code}]));
  const network=buildNetwork({stops:points,buses,index,metro:{feed:{patterns:[],trips:[]}},trams:new Map()},edges);
  const ctx={at,date:'2027-01-04',signal:signal ?? new AbortController().signal,avoidStairs,compare:verify};
  return pilot(network)(origin,new Map([['eshot/1',zero]]),new Map([['eshot/4',zero]]),ctx);
}

test('later runs survive both 90-minute limits and the two transfer buffers are independent',async()=>{
  assert.equal((await run()).length,1);
  assert.deepEqual(await run({first:[49]}),[]);
  assert.deepEqual(await run({middle:[709]}),[]);
  assert.deepEqual(await run({last:[1369]}),[]);
  assert.deepEqual(await run({middle:[6051],last:[6800]}),[]);
  const [plan]=await run({first:[60,120],middle:[6110,6210],last:[12100]});
  assert.equal(plan.rides[0].depart,130000);
  assert.equal(plan.rides[1].depart,6120000);
  assert.deepEqual(await run({origin:{accuracy:51,measured:Date.now()}}),[]);
  await assert.rejects(run({signal:AbortSignal.abort()}),{name:'AbortError'});
});

test('only verified directed walks with matching stair preference can appear',async()=>{
  const options={edges:{'eshot/2':[['eshot/5',10,12,30,36]]},middle:[740]};
  const route={code:'eshot/5',duration:10,distance:12,originGap:0,stopGap:0,steps:true};
  const verify=()=>[route];
  assert.equal((await run({...options,verify})).length,1);
  assert.deepEqual(await run(options),[]);
  assert.deepEqual(await run({...options,verify,avoidStairs:true}),[]);
  assert.deepEqual(await run({...options,verify,avoidStairs:true,middle:[739]}),[]);
  const level=()=>[{...route,duration:30,distance:36,steps:false}];
  assert.equal((await run({...options,verify:level,avoidStairs:true})).length,1);
  assert.deepEqual(await run({...options,verify:level,avoidStairs:true,edges:{'eshot/2':[['eshot/5',10,12,null]]}}),[]);
});

test('after-midnight service offsets are retained and fewer transfers win before arrival time',async()=>{
  const [late]=await run({at:DAY-60000,first:[86400],middle:[87050],last:[87700]});
  assert.equal(late.arrival,DAY+1900000);
  const direct={number:'4',codes:[1,4],starts:{s:[1800,1200]},offsets:[0,1800]};
  const [plan]=await run({extra:[direct]});
  assert.equal(plan.rides.length,1);
  assert.equal(plan.arrival,3000000);
});

if (process.env.WALKING_AUDIT==='1') {
  test('the transfer index matches the walking graph for both preferences',()=>{
    assert.deepEqual(footpaths(),edges);
  });
}
