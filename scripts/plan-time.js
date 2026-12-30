// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { DAY, clockMs, nowMs, today } from './clock.js';
import { minute } from './advice.js?v=13';

const dayLabel=new Intl.DateTimeFormat('tr-TR',{day:'numeric',month:'short',timeZone:'UTC'});

export function shiftDay(date,days) {
  return new Date(Date.parse(date)+days*DAY).toISOString().slice(0,10);
}

// Timetable times are signed offsets from midnight on the selected İzmir date.
// Keep the actual search time separate for refresh and expiry checks.
export function searchTime({kind='now',date,time}={},now=new Date()) {
  const current=today(now), clock=nowMs(now);
  if (kind==='now') return {kind,date:current,at:clock,current};
  if (!['depart','arrive','last'].includes(kind) || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(Date.parse(date)) || shiftDay(date,0)!==date || date<current) {
    throw Error('Bugünü veya ileri bir tarihi seçin.');
  }
  const earliest=clock+Date.parse(current)-Date.parse(date);
  let at=DAY;
  if (kind!=='last') {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw Error('Geçerli bir saat seçin.');
    at=clockMs(time);
    if (at<earliest) throw Error('Seçilen saat geçti. Daha ileri bir saat seçin.');
  }
  return {kind,date,at,current,earliest};
}

export function planClock(ms,date) {
  const day=Math.floor(ms/DAY);
  const within=ms-day*DAY;
  const clock=new Date(within).toISOString().slice(11,within%minute ? 19 : 16);
  return (day ? dayLabel.format(Date.parse(date)+day*DAY)+' ' : '')+clock;
}

function timeTitle({kind,date,time}) {
  if (kind==='now') return 'Şimdi';
  const day=date===today() ? 'Bugün' : dayLabel.format(Date.parse(date))+
    (date.slice(0,4)===today().slice(0,4) ? '' : ' '+date.slice(0,4));
  return day+' · '+(kind==='last' ? 'Son sefer' : time+(kind==='arrive' ? ' varış' : ' çıkış'));
}

export function timePicker(onChange) {
  const $=id=>document.getElementById(id);
  const dialog=$('plan-time'), trigger=$('plan-when'), form=dialog.querySelector('form');
  const kind=$('time-kind'), date=$('time-date'), time=$('time-clock'), error=$('time-error');
  let value={kind:'now'},dateEdited=false;
  function fields() {
    error.textContent='';
    date.disabled=kind.value==='now';
    time.disabled=date.disabled || kind.value==='last';
    date.parentElement.hidden=date.disabled;
    time.parentElement.hidden=time.disabled;
    $('time-hint').textContent={
      now:'Güncel saate göre planla.',
      depart:'Bu saatte yola çıktığınızda yetişebileceğiniz seferleri karşılaştırın.',
      arrive:'Son yürüyüş dahil, hedefe bu saate kadar varmak için en geç ne zaman çıkabileceğinizi görün.',
      last:'Seçilen hizmet gününde ilk araca en geç binebileceğiniz seçenekler aranır. Bazı seferler gece yarısını aşar.'
    }[kind.value];
  }
  trigger.onclick=()=>{
    const now=new Date();
    const soon=new Date(now.getTime()+15*minute);
    dateEdited=false;
    kind.value=value.kind;
    date.min=today(now);
    date.value=value.date ?? today(now);
    time.value=value.time ?? planClock(Math.floor(nowMs(soon)/minute)*minute,today(soon));
    fields();
    dialog.showModal();
  };
  kind.onchange=()=>{
    if (value.kind==='now' && !dateEdited) {
      date.value=kind.value==='last' ? today() : today(new Date(Date.now()+15*minute));
    }
    fields();
  };
  date.onchange=()=>{ dateEdited=true; };
  form.oninput=()=>{ error.textContent=''; };
  $('time-cancel').onclick=()=>dialog.close();
  form.onsubmit=event=>{
    event.preventDefault();
    const selection={kind:kind.value,date:date.value,time:time.value};
    try { searchTime(selection); }
    catch (e) { error.textContent=e.message; return; }
    dialog.close();
    value=selection.kind==='now' ? {kind:'now'} : selection;
    trigger.querySelector('span').textContent=timeTitle(value);
    onChange();
  };
  return {
    read:()=>searchTime(value),
    reset() {
      value={kind:'now'};
      trigger.querySelector('span').textContent='Şimdi';
    }
  };
}
