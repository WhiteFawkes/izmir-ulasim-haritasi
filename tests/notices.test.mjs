// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DAY } from '../scripts/clock.js';
import { activeNotices } from '../scripts/notices.js';

const now=Date.parse('2026-12-30T09:00:00+03:00');
const row=['446','Geçici durak',now,now+60000];

test('notices match exact lines, deduplicate and respect inclusive start and exclusive end instants',()=>{
  const data={updated:now-30000,items:[row,[...row],['44','Başka hat',now-1,now+1],
    ['446','Henüz başlamadı',now+1,now+10],['446','Sona erdi',now-10,now]]};
  assert.deepEqual(activeNotices(data,now).get('446'),[{title:row[1],start:now,end:now+60000}]);
  assert.equal(activeNotices(data,now).has('46'),false);
  assert.equal(activeNotices(data,now+60000).size,0);
});

test('stale, future-dated or malformed notice snapshots cannot appear as current',()=>{
  for (const updated of [now-DAY,now+1,undefined,'bad']) {
    assert.equal(activeNotices({updated,items:[row]},now).size,0);
  }
  assert.equal(activeNotices({updated:now-DAY+1,items:[row]},now).size,1);
  const items=[null,{},[],[446,'Test',now,now+1],['446','',now,now+1],['446','Test','x',now+1]];
  assert.equal(activeNotices({updated:now,items},now).size,0);
});
