// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { guideSteps, guideText } from '../scripts/journey-guide.js';
import { DAY, clockMs } from '../scripts/clock.js';

const origin={name:'Ev'}, destination={name:'Okul'};
const bus={mode:'eshot',title:'ESHOT 446',from:{mode:'eshot',name:'İlkevler',code:21056},
  to:{name:'Bostanlı İskele'},depart:clockMs('23:30'),arrive:clockMs('23:55')};
const ferry={title:'İZDENİZ',mode:'izdeniz',from:{name:'Bostanlı'},to:{name:'Üçkuyular'},car:true,
  depart:DAY+clockMs('00:10'),arrive:DAY+clockMs('00:35')};
const walk={seconds:130,distance:145}, empty={seconds:0};
const text=(step,now='2026-12-31T23:00:00+03:00')=>guideText(step,'2026-12-31',true,new Date(now));

test('manual guide orders all three walks, boardings and exits with physical bus stop codes',()=>{
  const steps=guideSteps({start:walk,transfer:{...walk,steps:true},finish:walk,rides:[bus,ferry]},[origin,destination]);
  assert.deepEqual(steps.map(s=>s.kind),['walk','board','ride','walk','board','ride','walk']);
  assert.deepEqual(steps.map(s=>text(s).action),['Durağa geldim','Bindim','İndim','Durağa geldim','Bindim','İndim','Vardım']);
  assert.match(text(steps[0]).title,/İlkevler · 21056/);
  assert.match(text(steps[0]).note,/doğrulanamadı/);
  assert.match(text(steps[1]).detail,/21056 → Bostanlı İskele/);
  assert.equal(steps[3].from,bus.to);
  assert.equal(steps[3].to,ferry.from);
  assert.match(text(steps[3]).note,/Merdiven var/);
  assert.match(text(steps[4]).title,/Arabalı/);
  assert.equal(steps[6].to,destination);
  assert.match(text(steps[6]).detail,/3 dk · 145 m/);
});

test('no synthetic walking step at a shared stop or a direct station pair',()=>{
  const rail={...bus,mode:'izban',title:'İZBAN'};
  const steps=guideSteps({start:empty,finish:empty,rides:[rail]},[rail.from,rail.to]);
  assert.deepEqual(steps.map(s=>s.kind),['board','ride']);
  assert.match(text(steps[1]).note,/turuncu/);
  const connection=guideSteps({start:empty,transfer:empty,finish:empty,rides:[bus,ferry]},[bus.from,ferry.to]);
  assert.deepEqual(connection.map(s=>s.kind),['board','ride','board','ride']);
});

test('missed boarding advice respects İzmir midnight and never advances an onboard passenger',()=>{
  const [walkStep,board,ride]=guideSteps({start:walk,finish:empty,rides:[ferry]},[origin,ferry.to]);
  assert.match(text(board).title,/1 Oca.*00:10/);
  const before='2026-12-31T21:09:59Z',after='2026-12-31T21:10:01Z';
  for (const step of [walkStep,board]) {
    assert.doesNotMatch(text(step,before).note,/geçti/);
    assert.match(text(step,after).note,/yeniden planla/);
  }
  assert.doesNotMatch(text(ride,after).note,/geçti/);
  assert.match(text(ride,after).title,/Üçkuyular/);
  assert.equal(text(ride,after).action,'İndim');
});
