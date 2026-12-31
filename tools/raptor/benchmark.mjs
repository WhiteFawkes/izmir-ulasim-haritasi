// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { performance } from 'node:perf_hooks';
import { context,stops,walk,nearby,busStops } from './network.mjs';
import { journeys,busTrips,walkLeg } from '../../scripts/journeys.js';
import { accessMinutes,maxWait,minute } from '../../scripts/advice.js';
import { planTram } from '../../scripts/tramvay.js';
import { buildNetwork,pilot } from '../../scripts/raptor.js';
import { transferSeconds } from '../../scripts/walking-limits.js';

const sample=JSON.parse(readFileSync(new URL('sample.json',import.meta.url)));
const misses=sample.filter(r=>!r.baseline);
assert.equal(misses.length,100);

// Replay a winner with the original timetable readers and a fresh graph
// search for each walk, independently of the pilot's transfer table.
function validate(plan,row,ctx) {
  const {rides,start,finish,transfers}=plan;
  assert.ok(rides.length>=1 && rides.length<=3);
  assert.equal(transfers.length,rides.length-1);
  function verify(from,to,leg,transfer=false,reverse=false) {
    if (from.key===to.key) {
      assert.equal(leg.seconds+leg.distance,0);
      return;
    }
    assert.ok(nearby(from,transfer ? 450 : 1000).some(s=>s.key===to.key));
    const [path]=walk({...from,transfer,reverse},[to.key],row.avoidStairs);
    assert.deepEqual(leg,walkLeg(path));
    assert.ok(leg.seconds<=(transfer ? transferSeconds : 1200));
    if (row.avoidStairs) assert.ok(!leg.steps);
  }
  verify(stops.get(row.from),rides[0].from,start);
  verify(stops.get(row.to),rides.at(-1).to,finish,false,true);
  for (const [i,r] of rides.entries()) {
    const {mode,from,to}=r;
    assert.ok(['metro','tramvay','eshot'].includes(mode));
    const times=mode==='metro' ? ctx.metro.departures({id:from.code},{id:to.code},row.date) :
      mode==='tramvay' ? planTram(ctx.trams.get(r.pattern.tram),from.code,to.code,row.date).trips :
        busTrips(r,ctx.index,row.date);
    assert.ok(times.some(t=>r.depart===t.depart && r.arrive===t.arrive),r.title);
    const prev=rides[i-1],walk=i ? transfers[i-1] : start;
    if (prev) verify(prev.to,from,walk,true);
    const base=prev?.arrive ?? ctx.at;
    assert.ok(r.depart>=base+walk.seconds*1000+accessMinutes(mode)*minute);
    assert.ok(r.depart<=base+(i ? walk.seconds*1000 : 0)+maxWait);
  }
  assert.equal(plan.arrival,rides.at(-1).arrive+finish.seconds*1000);
  assert.equal(plan.walk,[start,finish,...transfers].reduce((total,w)=>total+w.distance,0));
}

const summary=plans=>plans.map(p=>[p.at,p.arrival,p.walk,p.rides.map(r=>[r.title,r.from.key,r.to.key,r.depart,r.arrive])]);
const percentile=times=>times.slice().sort((a,b)=>a-b)[Math.ceil(times.length*.75)-1];
const results=[[],[]],counts=[0,0,0,0],examples=[];
// Alternate which planner runs first. Include lazy index setup once per
// pass. Input data is local, so the numbers exclude HTTP and map rendering.
for (let pass=0;pass<3;pass++) {
  let search;
  function fallback(...args) {
    if (!search) {
      const bytes=readFileSync(new URL('../../data/transfers.bin',import.meta.url));
      search=pilot(buildNetwork(args[3],JSON.parse(gunzipSync(bytes))));
    }
    return search(...args);
  }
  for (const [i,row] of sample.entries()) {
    const from=stops.get(row.from),to=stops.get(row.to),plans=[];
    const ctx=context(row);
    for (const version of (i+pass)%2 ? [0,1] : [1,0]) {
      // Without linesByStop the original planner processes every bus pattern.
      const input=version ? {...ctx,busStops,fallback} : ctx;
      const then=performance.now();
      plans[version]=await journeys(from,to,input);
      if (!row.baseline) results[version].push(performance.now()-then);
      assert.equal(input.missing.size,0);
    }
    assert.equal(plans[0].length,row.baseline,'Baseline changed at sample '+i);
    if (row.baseline) assert.deepEqual(summary(plans[1]),summary(plans[0]));
    else if (!pass) {
      const [best]=plans[1];
      counts[best?.rides.length ?? 0]++;
      if (best) {
        validate(best,row,ctx);
        examples.push({...row,plan:summary([best])[0]});
      }
    }
  }
}
if (process.argv.includes('--details')) for (const item of examples) console.log(JSON.stringify(item));
const [baseline,candidate]=results.map(percentile);
const accepted=counts[3]>=10 && candidate<=baseline*1.2;
console.log({unresolved:counts[0],direct:counts[1],oneChange:counts[2],twoChanges:counts[3],
  unchanged:sample.length-misses.length,baselineP75ms:baseline,pilotP75ms:candidate,
  changePercent:(candidate/baseline-1)*100,accepted});
if (!accepted) process.exitCode=1;
