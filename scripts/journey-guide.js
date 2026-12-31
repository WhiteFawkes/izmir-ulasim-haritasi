// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { nowMs, today } from './clock.js';
import { planClock } from './plan-time.js';
import { accessWarning } from './walking.js?v=16';

export const pointName=point=>point.mode==='eshot' ? point.name+' · '+point.code : point.name;

// Boarding is an explicit passenger action. A scheduled departure alone never
// means that the passenger got on the vehicle or reached the next stop.
export function guideSteps(plan,[origin,destination]) {
  const steps=[];
  let from=origin;
  for (const [i,ride] of plan.rides.entries()) {
    const walk=i ? plan.transfers?.[i-1] ?? plan.transfer : plan.start;
    if (walk.seconds) steps.push({kind:'walk',from,to:ride.from,walk,ride});
    steps.push({kind:'board',ride,from:ride.from,to:ride.to},
      {kind:'ride',ride,from:ride.from,to:ride.to});
    from=ride.to;
  }
  if (plan.finish.seconds) steps.push({kind:'walk',from,to:destination,walk:plan.finish});
  return steps;
}

export function guideText(step,date,avoidStairs,now=new Date()) {
  const {kind,ride,walk,from,to}=step;
  const current=today(now),offset=Date.parse(date)-Date.parse(current);
  const clock=ms=>planClock(ms+offset,current);
  const missed=ride && kind!=='ride' && ride.depart+offset<nowMs(now);
  const line=ride && ride.title+(ride.car ? ' · Arabalı' : '');
  const warning=missed ? 'Tarifedeki kalkış saati geçti. Aracı kaçırdıysan yeniden planla.' : '';
  if (walk) {
    const approach=ride ? ' · '+clock(ride.depart)+' '+line : '';
    return {title:pointName(to)+' yönüne yürü',
      detail:Math.ceil(walk.seconds/60)+' dk · '+walk.distance+' m'+approach,
      note:[warning,walk.steps ? 'Merdiven var.' : avoidStairs ? accessWarning : 'Yürüyüş süresi tahminidir.'].filter(Boolean).join(' '),
      action:ride ? 'Durağa geldim' : 'Vardım'};
  }
  if (kind==='board') {
    return {title:'Biniş · '+line+' · '+clock(ride.depart),detail:pointName(from)+' → '+pointName(to),
      note:warning || 'Kalkış saati tarifeye göre tahminidir.',action:'Bindim'};
  }
  return {title:'İniş · '+pointName(to),detail:line+' · Tahmini varış '+clock(ride.arrive),
    note:ride.mode==='izban' ? 'İnişte kartını turuncu iade cihazına okut.' : 'İndiğinde onayla.',
    action:'İndim'};
}

export function journeyGuide({draw,exit,replan}) {
  const $=id=>document.getElementById(id);
  const panel=$('journey-guide'), title=$('guide-title'), back=$('guide-back'), next=$('guide-next');
  let steps,index,date,avoidStairs,timer;
  function reset() {
    clearInterval(timer);
    document.removeEventListener('visibilitychange',visibility);
    panel.hidden=true;
    steps=null;
  }
  function update() {
    const text=guideText(steps[index],date,avoidStairs);
    for (const [key,value] of Object.entries(text)) {
      const el=key==='action' ? next : $('guide-'+key);
      if (el.textContent!==value) el.textContent=value;
    }
  }
  function visibility() {
    clearInterval(timer);
    if (!document.hidden) {
      update();
      timer=setInterval(update,15000);
    }
  }
  function show(i) {
    index=i;
    $('guide-count').textContent=(i+1)+' / '+steps.length;
    back.hidden=!i;
    update();
    title.focus({preventScroll:true});
    draw(steps[i]);
  }
  function leave() {
    reset();
    exit();
  }
  $('guide-exit').onclick=leave;
  $('guide-replan').onclick=()=>{
    reset();
    replan();
  };
  back.onclick=()=>show(index-1);
  next.onclick=()=>index+1===steps.length ? leave() : show(index+1);
  return {
    get active() { return !panel.hidden; },
    start(plan,points,day,avoid) {
      steps=guideSteps(plan,points);
      date=day;
      avoidStairs=avoid;
      panel.hidden=false;
      show(0);
      document.addEventListener('visibilitychange',visibility);
      visibility();
    },
    leave,reset
  };
}
