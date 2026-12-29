// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { locateDevice } from './locations.js?v=9';
import { loadData } from './data.js?v=9';

export const fold=text=>text.toLocaleLowerCase('tr').replaceAll('ı','i').normalize('NFD').replace(/\p{M}/gu,'').trim();

// Never request a new permission just because a search box opened.
export async function permittedPosition() {
  try {
    if ((await navigator.permissions.query({name:'geolocation'})).state!=='granted') return null;
    const point=await locateDevice();
    return point.accuracy>0 && point.accuracy<=50 ? point : null;
  } catch { return null; }
}

export function distanceTo(origin,point) {
  return origin ? Math.round(Math.hypot((origin.lat-point.lat)*111000,(origin.lng-point.lng)*87000)) : null;
}

export function distanceLabel(meters) {
  if (meters==null) return '';
  return ' · ≈ '+(meters<1000 ? meters+' m' : (meters/1000).toLocaleString('tr-TR',{maximumFractionDigits:1})+' km');
}

let pending;
export function journeyData() {
  return pending ??= loadData('journeys.json').catch(()=>{ pending=null; return null; });
}

// Keep physical platforms separate even when their names match.
export function platformIndex(buses) {
  const platforms=new Map();
  for (const pattern of buses ?? []) {
    pattern.codes.forEach((code,i)=>{
      if (!platforms.has(code)) platforms.set(code,[]);
      platforms.get(code).push({pattern,i});
    });
  }
  return platforms;
}

export function platformHint(rows,names,{preferred,other,from=true}={}) {
  if (!rows?.length) return null;
  let best;
  for (const {pattern,i} of rows) {
    const {codes,number}=pattern;
    const end=i===codes.length-1;
    const compatible=other!=null && (from ? codes.lastIndexOf(other)>i : codes.includes(other) && codes.indexOf(other)<i);
    const usable=from ? !end : i>0;
    const rank=(compatible ? 8 : 0)+(usable ? 4 : 0)+(String(number)===String(preferred) ? 2 : 0);
    if (best && best.rank>=rank) continue;
    const destination=names[codes.at(-1)];
    const direction=end ? names[codes[0]]+' → Son durak' : '→ '+destination;
    best={number,rank,direction,compatible,pattern};
  }
  return best;
}

export function busSearch(index,buses,locations) {
  const names=Object.entries(index.names).map(([id,name])=>[Number(id),fold(name)]);
  const lines=index.lines.map(([number,title,codes])=>({number,title,codes,key:fold(title)}));
  const numbers=new Set(lines.map(line=>line.number));
  const platforms=platformIndex(buses);
  return (input,origin)=>{
    const text=fold(input);
    if (!text) return lines;
    const [prefix,...words]=text.split(/\s+/);
    const requested=words.length && numbers.has(prefix) ? prefix : null;
    const q=requested ? words.join(' ') : text;
    const matches=new Map();
    for (const [id,name] of names) {
      if (String(id)===q) matches.set(id,0);
      else if (q.length>=2 && name.includes(q)) matches.set(id,name===q ? 2 : 5);
    }
    const results=[];
    for (const line of lines) {
      if (requested && line.number!==requested) continue;
      const rank=line.number===q ? 1 : line.number.startsWith(q) ? 3 : line.key.includes(q) ? 4 : 6;
      const codes=line.codes.filter(code=>matches.has(code));
      if (!codes.length || rank===1) {
        if (rank<6) results.push({...line,rank});
        continue;
      }
      for (const code of codes) {
        const rows=platforms.get(code)?.filter(row=>row.pattern.number===line.number);
        const hint=platformHint(rows,index.names);
        const point=locations?.get(code);
        results.push({...line,rank:matches.get(code),code,hint,distance:point ? distanceTo(origin,point) : null});
      }
    }
    return results.sort((a,b)=>a.rank-b.rank || a.distance-b.distance);
  };
}
