// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
// Same centimetre grid and direction bits as tools/update_walking.py.
const FORWARD = 1, BACKWARD = 2, SLOW = 4, STAIRS = 8, CROSSING = 16, GRADE = 32;
import { walkingSpeed as speed, maxWalkSeconds } from './walking-limits.js';
const reachFor = seconds => speed*seconds*100 + 4000;
const project = ({lat,lng}) => [(lng-27)*8716000,(lat-38.5)*11119500];
const coordinates = ({x,y}) => [38.5+y/11119500,27+x/8716000];

export function tilesFor(index,origin,seconds=maxWalkSeconds) {
  const reach=reachFor(seconds);
  const [x,y] = project(origin);
  const files = [];
  for (let i=Math.floor((x-reach)/index.size); i<=Math.floor((x+reach)/index.size); i++) {
    for (let j=Math.floor((y-reach)/index.size); j<=Math.floor((y+reach)/index.size); j++) {
      const file = index.tiles[i+'_'+j];
      if (file) files.push(file);
    }
  }
  return files;
}

function addEdge(a,b,flags) {
  const length = Math.hypot(b.x-a.x,b.y-a.y)/100;
  const pace = flags & STAIRS ? .6 : flags & SLOW ? .95 : flags & CROSSING ? 1 : speed;
  if (flags & FORWARD) a.edges.push({to:b,length,time:length/pace,flags});
  if (flags & BACKWARD) b.edges.push({to:a,length,time:length/pace,flags});
}

function graph(tiles,origin,reach) {
  const nodes = new Map();
  function node(id,x,y) {
    if (!nodes.has(id)) nodes.set(id,{id,x,y,edges:[],time:Infinity});
    return nodes.get(id);
  }
  const [x,y] = project(origin);
  let snap;
  for (const data of tiles) {
    if (data.length%7) throw Error('Invalid walking tile');
    for (let i=0;i<data.length;i+=7) {
      const ax=data[i+1], ay=data[i+2], bx=data[i+4], by=data[i+5], flags=data[i+6];
      if (Math.min(ax,bx)>x+reach || Math.max(ax,bx)<x-reach ||
          Math.min(ay,by)>y+reach || Math.max(ay,by)<y-reach) continue;
      const a = node(data[i],ax,ay), b = node(data[i+3],bx,by);
      // Seam segments may be repeated. Never join different IDs at a crossing.
      if ((flags & FORWARD ? a.edges : b.edges).some(e => e.to === (flags & FORWARD ? b : a) && e.flags === flags)) continue;
      addEdge(a,b,flags);
      if (origin.nodeId!=null || Math.min(ax,bx)>x+4000 || Math.max(ax,bx)<x-4000 ||
          Math.min(ay,by)>y+4000 || Math.max(ay,by)<y-4000) continue;
      const dx=bx-ax, dy=by-ay;
      const t=Math.max(0,Math.min(1,((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy || 1)));
      const px=ax+t*dx, py=ay+t*dy, gap=Math.hypot(x-px,y-py);
      if (gap > (flags & GRADE ? 600 : 4000) || (snap && gap >= snap.gap)) continue;
      snap={a,b,flags,gap,x:px,y:py,t};
    }
  }
  // A transfer starts at the exact arrival node, even at a grade-separated crossing.
  if (origin.nodeId!=null) {
    const start=nodes.get(origin.nodeId);
    return start ? {nodes,start,gap:0} : null;
  }
  if (!snap) return null;
  const {a,b,t,flags} = snap;
  // A start on a one-way segment may only leave in the permitted direction.
  const start = t === 0 ? a : t === 1 ? b : {...snap,edges:[]};
  if (start !== a && start !== b) {
    if (flags & FORWARD) addEdge(start,b,flags & ~BACKWARD);
    if (flags & BACKWARD) addEdge(a,start,flags & ~FORWARD);
  }
  return {nodes,start,gap:snap.gap/100};
}

function push(heap,node) {
  let i=heap.length;
  while (i>0) {
    const p=(i-1)>>1;
    if (heap[p].time<=node.time) break;
    heap[i]=heap[p];
    i=p;
  }
  heap[i]={time:node.time,node};
}

function pop(heap) {
  const first=heap[0], tail=heap.pop();
  if (heap.length) {
    let i=0;
    while (2*i+1<heap.length) {
      let child=2*i+1;
      if (child+1<heap.length && heap[child+1].time<heap[child].time) child++;
      if (tail.time<=heap[child].time) break;
      heap[i]=heap[child];
      i=child;
    }
    heap[i]=tail;
  }
  return first;
}

// One bounded Dijkstra search for every candidate, including shared platform nodes.
export function routeStops(index,tiles,origin,codes,limit=maxWalkSeconds) {
  const net=graph(tiles,origin,reachFor(limit));
  if (!net) return [];
  const targets = new Map(), remaining = new Set();
  for (const code of codes) {
    const access = index.access?.[code];
    const bus = index.stops[String(code).replace(/^eshot\//,'')];
    for (const [id,gap] of access?.links ?? (bus ? [bus] : [])) {
      const node=net.nodes.get(id);
      if (!node) continue;
      if (!targets.has(node)) targets.set(node,[]);
      targets.get(node).push({code,stopGap:gap/100,entrance:!!access?.entrance});
      remaining.add(code);
    }
  }
  const heap=[], routes=[];
  net.start.time=net.start.distance=0;
  push(heap,net.start);
  while (heap.length && remaining.size) {
    const {time,node}=pop(heap);
    if (time!==node.time) continue;
    if (targets.has(node)) {
      const points=[];
      for (let p=node;p;p=p.previous) points.push(coordinates(p));
      points.reverse();
      for (const target of targets.get(node)) {
        // The first settled entrance is the quickest reachable one.
        if (!remaining.delete(target.code)) continue;
        routes.push({...target,nodeId:node.id,points,duration:time,distance:node.distance,
          originGap:net.gap,steps:!!node.steps});
      }
      targets.delete(node);
    }
    for (const edge of node.edges) {
      const arrival=time+edge.time, next=edge.to;
      if (arrival>limit || arrival>=next.time) continue;
      next.time=arrival;
      next.distance=node.distance+edge.length;
      next.previous=node;
      next.steps=node.steps || !!(edge.flags & STAIRS);
      push(heap,next);
    }
  }
  return routes.sort((a,b) => a.duration-b.duration || a.distance-b.distance);
}
