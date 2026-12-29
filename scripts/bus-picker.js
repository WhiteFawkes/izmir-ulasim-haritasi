// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { createBus } from './eshot.js';
import { busSearch, distanceLabel, journeyData, permittedPosition } from './stop-search.js';
import { loadData } from './data.js?v=9';
import { sharedRequests } from './requests.js';

// Reuse the compact planner index when a line's detailed geometry has never been visited.
export function scheduledBus(number,index,locations,journeys,connections) {
  const [,title,codes]=index.lines.find(([id])=>String(id)===number);
  const stops={};
  for (const id of codes) stops[id]=[index.names[id],...locations.get(id)];
  const patterns=journeys.filter(p=>String(p.number)===number);
  const line=createBus({number,title,stops,patterns},index,connections);
  return {...line,scheduleOnly:true};
}

export function busPicker(connections, select, notify) {
  const dialog = document.querySelector('#bus-picker');
  const input = dialog.querySelector('input');
  const results = dialog.querySelector('.bus-results');
  const trigger = document.querySelector('#bus-line');
  let index, search, version = 0, locations, position,ready=false;

  function render() {
    const matches = search(input.value,position);
    results.replaceChildren();
    appendResults(matches,0);
    results.scrollTop = 0;
  }

  function appendResults(matches,offset) {
    const fragment = document.createDocumentFragment();
    const end=offset+60;
    for (const {number,title,code,hint,distance} of matches.slice(offset,end)) {
      const button = document.createElement('button');
      const badge = document.createElement('b');
      badge.textContent = number;
      const name = document.createElement('span');
      name.textContent = code ? index.names[code] : title;
      button.append(badge,name);
      if (code) {
        const small = document.createElement('small');
        small.textContent = (hint?.direction ?? title)+' · '+code+distanceLabel(distance);
        name.append(small);
      }
      button.onclick = () => openLine(number,code,hint?.pattern);
      fragment.append(button);
    }
    if (end<matches.length) {
      const more=document.createElement('button');
      more.textContent='Daha fazla göster';
      more.onclick=()=>{
        more.remove();
        appendResults(matches,end);
        results.children[end].focus({preventScroll:true});
      };
      fragment.append(more);
    }
    if (!matches.length) fragment.append('Bu aramayla eşleşen hat bulunamadı.');
    results.append(fragment);
  }

  const readLine=sharedRequests(async number=>{
    const raw=await loadData('eshot/'+number+'.json');
    return createBus(raw,index,connections());
  },120000,8);

  async function getLine(number) {
    index ??= await loadData('eshot/index.json');
    if (!index.lines.some(([id])=>String(id)===String(number))) return null;
    let line;
    try {
      line=await readLine(String(number));
    } catch {
      locations ??= new Map((await loadData('eshot/locations.json')).map(([id,y,x])=>[id,[y,x]]));
      line=scheduledBus(String(number),index,locations,await journeyData(),connections());
    }
    // Keep the active selection out of the shared timetable cache.
    return {...line,selection:[...line.selection]};
  }

  function activate(line) {
    trigger.querySelector('b').textContent=line.number;
    trigger.querySelector('span').textContent=line.title;
    select(line);
  }

  async function openLine(number, code, pattern) {
    const id = ++version;
    trigger.setAttribute('aria-busy','true');
    dialog.setAttribute('aria-busy','true');
    try {
      const line=await getLine(number);
      if (id !== version) return;
      if (!line) throw Error('Unknown bus line');
      const stops = line.patterns.find(p => pattern ? p.codes.join()===pattern.codes.join() : p.codes.includes(code))?.stops;
      if (stops) {
        const stop = stops.find(s => s.id === code);
        line.selection = [stop === stops.at(-1) ? stops[0].key : stop.key,stops.at(-1).key].map(String);
      }
      dialog.close();
      activate(line);
    } catch {
      if (id !== version) return;
      dialog.close();
      notify('Otobüs hattı yüklenemedi. Tekrar deneyin.');
    } finally {
      if (id === version) clearBusy();
    }
  }

  function clearBusy() {
    trigger.removeAttribute('aria-busy');
    dialog.removeAttribute('aria-busy');
  }
  function cancel() {
    version++;
    clearBusy();
  }
  trigger.onclick = async () => {
    const id=++version;
    position=null;
    search ??= busSearch(index);
    input.value = '';
    render();
    dialog.showModal();
    input.focus();
    const locate=permittedPosition();
    if (!ready) {
      const [patterns,rows]=await Promise.all([journeyData(),loadData('eshot/locations.json').catch(()=>[])]);
      if (id!==version || !dialog.open) return;
      const points=new Map(rows.map(([code,lat,lng])=>[code,{lat,lng}]));
      search=busSearch(index,patterns,points);
      ready=!!patterns && points.size>0;
      if (input.value) render();
    }
    const point=await locate;
    if (id!==version || !dialog.open || !point) return;
    position=point;
    if (input.value) render();
  };
  dialog.oncancel = cancel;
  dialog.querySelector('.bus-close').onclick = () => {
    cancel();
    dialog.close();
  };
  input.oninput = render;
  input.onkeydown = event => {
    if (event.key === 'Enter') results.querySelector('button')?.click();
  };
  return {openLine,getLine,activate,cancel,async directory() {
    return index ??= await loadData('eshot/index.json');
  }};
}
