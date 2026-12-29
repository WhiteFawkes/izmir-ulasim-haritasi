// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { sharedRequests } from './requests.js';

export const loadData = sharedRequests(read);
// Counterpart of tools/pack_map.py. No coordinate quantization or geometry simplification.
export function decodeRoads(bytes) {
  if (bytes[0]!==82 || bytes[1]!==68 || bytes[2]!==49) throw Error('Invalid road header');
  let cursor=3;
  function unsigned() {
    let n=0;
    for (let shift=0;shift<=14 && cursor<bytes.length;shift+=7) {
      const byte=bytes[cursor++];
      n|=(byte&127)<<shift;
      if (byte<128) return n;
    }
    throw Error('Invalid road record');
  }
  const groups=[];
  for (let i=0;i<5;i++) {
    const lines=[];
    for (let count=unsigned();count>0;count--) {
      const size=unsigned()*2;
      if (size<4 || size>bytes.length-cursor) throw Error('Invalid road length');
      const line=[];
      for (let j=0;j<size;j++) {
        const n=unsigned();
        const value=(j<2 ? 0 : line[j-2])+((n>>>1)^-(n&1));
        if (value < -1 || value > 32769) throw Error('Invalid road coordinate');
        line.push(value);
      }
      lines.push(line);
    }
    groups.push(lines);
  }
  if (cursor!==bytes.length) throw Error('Trailing road data');
  return groups;
}

export function packedName(filename) {
  const key=filename.replace(/\.(geo)?json$/,'');
  return key.replace(/^roads\//,'').replace('/','-');
}

let packed;
async function read(filename) {
  const road=/^roads\/\d+-\d+\.json$/.test(filename);
  const directory=['eshot/index.json','eshot/locations.json','walking/index.json'].includes(filename);
  if (typeof DecompressionStream === 'function' && (filename==='izmir-map.geojson' || road || directory)) {
    packed ??= loadData('packed/index.json?v=9').then(names=>new Set(names)).catch(()=>new Set());
    if ((await packed).has(filename)) {
      try {
        const name = packedName(filename);
        const response = await fetch(new URL('../data/packed/'+name+'.bin?v=9',import.meta.url));
        if (response.ok) {
          const stream = response.body.pipeThrough(new DecompressionStream('gzip'));
          const body=new Response(stream);
          return road ? decodeRoads(new Uint8Array(await body.arrayBuffer())) : await body.json();
        }
      } catch {
        // The original layer is still usable if a cached or partial deployment lacks a tile.
      }
    }
  }
  const response = await fetch(new URL('../data/' + filename, import.meta.url));
  if (!response.ok) throw new Error(filename + ' HTTP ' + response.status);
  return response.json();
}
