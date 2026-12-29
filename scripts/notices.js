// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { DAY } from './clock.js';

const url='https://raw.githubusercontent.com/WhiteFawkes/izmir-ulasim-haritasi/eshot-notices/notices.json';
const source='https://acikveri.bizizmir.com/tr/dataset/otobus-hattina-ait-duyurular';
const format=new Intl.DateTimeFormat('tr-TR',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Istanbul'});

export function activeNotices(data,now=Date.now()) {
  const lines=new Map();
  if (!Number.isSafeInteger(data?.updated) || data.updated>now || now-data.updated>=DAY ||
      !Array.isArray(data.items)) return lines;
  for (const row of data.items) {
    if (!Array.isArray(row)) continue;
    const [line,title,start,end]=row;
    if (typeof line!=='string' || !/^\d{1,4}$/.test(line) || typeof title!=='string' ||
        !title.trim() || title.length>1000 || !Number.isSafeInteger(start) || !Number.isSafeInteger(end) ||
        start>now || end<=now || end>8.64e15 || start<0) continue;
    if (!lines.has(line)) lines.set(line,[]);
    const list=lines.get(line);
    if (!list.some(n=>n.title===title && n.start===start && n.end===end)) list.push({title,start,end});
  }
  return lines;
}

// A single public feed for every line. No selected route, stop or location leaves the device.
let data,pending,refreshAt=0;
async function read() {
  if (navigator.onLine!==false && Date.now()>=refreshAt) {
    pending ??= fetch(url,{cache:'no-cache',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(7000)})
      .then(async response=>{
        if (!response.ok) throw Error();
        const updated=await response.json();
        if (!Array.isArray(updated?.items) || !Number.isSafeInteger(updated.updated)) throw Error();
        data=updated;
        refreshAt=Date.now()+15*60000;
      }).catch(()=>{ refreshAt=Date.now()+60000; }).finally(()=>{ pending=null; });
    await pending;
  }
  return {lines:activeNotices(data),updated:data?.updated};
}

export function watchNotices(render) {
  let timer,revision=0;
  async function refresh() {
    const id=++revision;
    clearTimeout(timer);
    if (document.hidden) return;
    const current=await read();
    if (id!==revision) return;
    render(current);
    timer=setTimeout(refresh,60000-Date.now()%60000);
  }
  refresh();
  document.addEventListener('visibilitychange',refresh);
  window.addEventListener('online',refresh);
  return ()=>{
    revision++;
    clearTimeout(timer);
    document.removeEventListener('visibilitychange',refresh);
    window.removeEventListener('online',refresh);
  };
}

export function lineNotices(box) {
  let line,stop,previous;
  return number=>{
    if (number===line) return;
    stop?.();
    line=number;
    previous=null;
    box.hidden=true;
    box.open=false;
    box.replaceChildren();
    if (!line) return;
    stop=watchNotices(({lines,updated})=>{
      const items=lines.get(String(line)) ?? [];
      const key=JSON.stringify([updated,items]);
      if (key===previous) return;
      previous=key;
      box.hidden=!items.length;
      box.replaceChildren();
      if (box.hidden) { box.open=false; return; }
      const summary=document.createElement('summary');
      summary.textContent=(items.length>1 ? items.length+' duyuru' : 'Duyuru')+' · '+items[0].title;
      box.append(summary);
      for (const {title,start,end} of items) {
        const text=document.createElement('p'), dates=document.createElement('small');
        text.textContent=title;
        dates.textContent=format.format(start)+' – '+format.format(end);
        box.append(text,dates);
      }
      const link=document.createElement('a');
      link.href=source;
      link.target='_blank';
      link.rel='noreferrer';
      link.textContent='İzmir Büyükşehir Belediyesi · ESHOT ↗';
      const stamp=document.createElement('small');
      stamp.textContent='Kaynak güncellemesi · '+format.format(updated);
      box.append(link,stamp);
    });
  };
}
