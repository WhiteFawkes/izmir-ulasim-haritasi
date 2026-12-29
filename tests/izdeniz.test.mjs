// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ferrySchedule, ferryPoint, matchFerries, piers, pierDepartures } from '../scripts/izdeniz.js';
import { clockMs, DAY } from '../scripts/clock.js';
import { getTrack } from '../scripts/track.js';

const features = JSON.parse(readFileSync(new URL('../data/izdeniz-track.geojson', import.meta.url))).features;
const ports = piers(features);
const pier = id => ports.find(p => p.id === id);
const sailing = (start,end,props={}) => [{seferSatirlari: [{
  seferSaatleri: [{KalkisSaati:start}, {VarisSaati:end}], ...props
}]}];
const entry = (start,ids,car=false) => ({
  KalkisSaati:start, VarisYerleri:ids.map(id => ({iskeleAdi:pier(id).name})), arabaliVapurSeferi:car
});
const board = [entry('07:20',[1]),entry('07:20',[7],true),entry('07:20',[4,5])];
test('Sunday evening pier lookup continues with the Monday timetable', async () => {
  const trips=await pierDepartures(3,ports,'2026-12-20',clockMs('23:55'),
    async path=>({seferler:path.endsWith('/1') ? [entry('06:10',[1])] : board}));
  assert.equal(trips[0].depart,DAY+clockMs('06:10'));
});
test('nearby pier board excludes stale and cancelled trips and labels car ferries', async () => {
  const trips=await pierDepartures(3,ports,'2026-12-21',clockMs('07:19'),async path=>{
    assert.equal(path,'iskelesefersaatleri/3/1');
    return {seferler:[...board,entry('06:15',[1]),{...entry('07:40',[1]),IptalMi:true}]};
  });
  assert.deepEqual(trips.map(r=>r.to),[1,7,5]);
  assert.match(trips[1].title,/Arabalı/);
});
const pair = sailing('07:20','07:45');
const fixture = {
  'iskelesefersaatleri/3/1': {seferler:board},
  'vapursaatleri/3/5/1/0':pair, 'vapursaatleri/3/7/1/0':pair,
  'vapursaatleri/3/4/1/0':sailing('07:20','07:35')
};
const load = (a,b,at,data=fixture) => ferrySchedule(pier(a),pier(b),ports,features,
  '2026-12-21',clockMs(at),false,async path => data[path] ?? {seferler:[]});

test('Same-time departures use their own destination, vehicle and landing', async () => {
  const [boat] = (await load(3,5,'07:29')).trips;
  const [car] = (await load(3,7,'07:29')).trips;
  assert.deepEqual(boat.ids,[3,4,5]);
  assert.deepEqual(boat.via,['Pasaport']);
  assert.equal(boat.car,false);
  assert.equal(car.car,true);
  assert.notEqual(car.legs[0].track.coordinates[0].lon,boat.legs[0].track.coordinates[0].lon);
  const point = ferryPoint(boat,clockMs('07:35'));
  assert.equal(point.lon,pier(4).lon);
  assert.ok(Number.isFinite(point.heading));
  assert.equal(ferryPoint(boat,clockMs('07:45')),null);
});

test('Cancellation from either source prevents position estimates', async () => {
  for (const data of [
    {...fixture,'vapursaatleri/3/5/1/0':sailing('07:20',null,{IptalMi:true,IptalAciklama:'Fırtına'})},
    {...fixture,'iskelesefersaatleri/3/1':{seferler:[{...board[2],IptalMi:true,IptalAciklama:'Fırtına'}]}}
  ]) {
    const [trip] = (await load(3,5,'07:28',data)).trips;
    assert.equal(trip.reason,'Fırtına');
    assert.ok(trip.cancelled);
    assert.equal(ferryPoint(trip,clockMs('07:28')),null);
  }
});

test('Conflicting matches do not invent intermediate stops or positions', () => {
  const [trip] = matchFerries(pier(3),pier(5),ports,[...board,entry('07:20',[5])],pair);
  assert.deepEqual(trip.ids,[]);
  assert.equal(ferryPoint(trip,clockMs('07:28')),null);
});

test('Previous Sunday arrivals and next Tuesday departures straddle Monday', async () => {
  const {trips} = await load(3,7,'00:02',{
    'iskelesefersaatleri/3/7':{seferler:[entry('23:50',[7],true)]},
    'vapursaatleri/3/7/7/0':sailing('23:50','00:15'),
    'iskelesefersaatleri/3/2':{seferler:board},
    'vapursaatleri/3/7/2/0':pair
  });
  assert.equal(trips[0].arrive,clockMs('00:15'));
  assert.ok(ferryPoint(trips[0],clockMs('00:02')));
  assert.equal(trips[1].depart,DAY+clockMs('07:20'));
});

test('Approaching boat requires a matching upstream sailing and arrival', async () => {
  const data = {...fixture,'iskelesefersaatleri/4/1':{seferler:[entry('07:35',[5])]},
    'vapursaatleri/4/5/1/0':sailing('07:35','07:45')};
  const [trip] = (await load(4,5,'07:29',data)).trips;
  assert.ok(ferryPoint(trip,clockMs('07:29')));
  const [other] = (await load(4,5,'07:29',{...data,'vapursaatleri/4/5/1/0':sailing('07:35','07:50')})).trips;
  assert.equal(ferryPoint(other,clockMs('07:29')),null);
});

test('Car ferry and passenger routes are reversible and inactive piers are omitted', () => {
  assert.equal(piers(features,[{IskeleId:11,AktifMi:false}]).some(p => p.id === 11),false);
  for (const {properties:{fromId,toId}} of features) {
    assert.ok(getTrack([pier(toId),pier(fromId)],features).total > 0);
  }
});

test('A cancellation remains visible even when omitted from pair times', () => {
  const [trip] = matchFerries(pier(3),pier(7),ports,[{...board[1],IptalMi:true}],[]);
  assert.equal(trip.depart,clockMs('07:20'));
  assert.equal(trip.cancelled,true);
});

test('An unavailable pier board does not turn a multi-stop route into a direct service', async () => {
  const {trips,partial} = await ferrySchedule(pier(3),pier(5),ports,features,
    '2026-12-21',clockMs('07:29'),false,async path => {
      if (path.startsWith('iskelesefersaatleri')) throw Error('Unavailable');
      return pair;
    });
  assert.ok(partial);
  assert.deepEqual(trips[0].ids,[]);
  assert.equal(ferryPoint(trips[0],clockMs('07:29')),null);
});

test('a late sailing does not conceal the next sailing after midnight',async()=>{
  const trips=await pierDepartures(3,ports,'2026-12-20',clockMs('23:57'),
    async path=>({seferler:[entry(path.endsWith('/7') ? '23:58' : '00:12',[1])]}));
  assert.deepEqual(trips.map(t=>t.depart),[clockMs('23:58'),DAY+clockMs('00:12')]);
  const partial=await pierDepartures(3,ports,'2026-12-20',clockMs('23:57'),async path=>{
    if (path.endsWith('/1')) throw Error('offline');
    return {seferler:[entry('23:58',[1])]};
  });
  assert.deepEqual(partial,[trips[0]]);
});

test('a destination may be an intermediate pier and the search can continue tomorrow',async()=>{
  const trips=await pierDepartures(3,ports,'2026-12-21',clockMs('22:00'),async path=>({
    seferler:path.endsWith('/1') ? [entry('22:10',[5])] : [entry('06:20',[1,5])]
  }),1);
  assert.deepEqual(trips.map(r=>[r.to,r.depart]),[[1,DAY+clockMs('06:20')]]);
});

test('a conflicting pier cancellation wins over duplicate departures', async () => {
  const same=entry('09:10',[1]);
  const trips=await pierDepartures(3,ports,'2026-12-21',clockMs('09:00'),async()=>({
    seferler:[same,{...same,IptalMi:true},same,entry('09:20',[1])]
  }));
  assert.deepEqual(trips.map(t=>t.depart),[clockMs('09:20')]);
});

test('Pier selection and timetables work without the ferry map layer', async () => {
  const local = piers();
  assert.deepEqual(local, ports);
  const {trips} = await ferrySchedule(local.find(p => p.id === 3), local.find(p => p.id === 5),
    local, [], '2026-12-21', clockMs('07:29'), false, async path => fixture[path] ?? {seferler:[]});
  assert.equal(trips[0].arrive, clockMs('07:45'));
  assert.equal(ferryPoint(trips[0], clockMs('07:29')), null);
});

test('At 18:34 only the 18:15 and 18:30 car ferries are still sailing', async () => {
  const times = [['12:30','13:55'],['15:40','15:05'],['18:00','18:25'],
    ['18:15','18:40'],['18:30','18:55'],['18:30','18:55'],['18:45','19:10']];
  const data = {
    'iskelesefersaatleri/3/1':{seferler:times.filter((r,i) => i !== 5).map(([a]) => entry(a,[7],false))},
    'vapursaatleri/3/7/1/0':times.flatMap(([a,b]) => sailing(a,b))
  };
  const {trips} = await load(3,7,'18:34',data);
  assert.deepEqual(trips.slice(0,2).map(t => t.arrive),[null,null]);
  assert.ok(trips.every(t => t.car));
  const moving = trips.filter(t => ferryPoint(t,clockMs('18:34')));
  assert.deepEqual(moving.map(t => t.depart),['18:15','18:30'].map(clockMs));
  assert.equal(ferryPoint(moving[0],clockMs('18:40')),null);
});

test('Invalid times cannot create a crossing without board confirmation', () => {
  for (const end of ['15:05','15:40','25:00',null]) {
    assert.deepEqual(matchFerries(pier(1),pier(2),ports,[],sailing('15:40',end)),[]);
  }
  const [night] = matchFerries(pier(1),pier(2),ports,[],sailing('23:55','00:10'));
  assert.equal(night.arrive,DAY+clockMs('00:10'));
});

test('Conflicting duplicate cancellation suppresses the active crossing', async () => {
  const data = {...fixture, 'vapursaatleri/3/7/1/0':[
    ...pair, ...sailing('07:20',null,{IptalMi:true}), ...pair
  ]};
  const {trips} = await load(3,7,'07:29',data);
  assert.equal(trips.length,1);
  assert.equal(trips[0].cancelled,true);
  assert.equal(ferryPoint(trips[0],clockMs('07:29')),null);
});
