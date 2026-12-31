// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import { catalog, journeys, visiblePlans } from './journeys.js?v=18';
import { planClock, timePicker } from './plan-time.js';
import { journeyData, permittedPosition } from './stop-search.js';
import { locateDevice } from './locations.js?v=9';
import { accessWarning, walkingService } from './walking.js?v=16';
import { journeyGuide, pointName } from './journey-guide.js?v=17';
import { getTrack } from './track.js';
import { today } from './clock.js';
import { accessMinutes, minute, locationIssue } from './advice.js?v=13';

const colors={metro:'#cf2544',izban:'#0965df',tramvay:'#ac145b',eshot:'#087952',izdeniz:'#007f86'};
const device={name:'Konumum',gps:true};
const duration=ms=>Math.ceil(ms/minute)+' dk';
const node=(tag,text)=>{
  const el=document.createElement(tag);
  el.textContent=text;
  return el;
};

async function geometry(ride,ctx) {
  const {pattern,i,j,mode}=ride;
  if (pattern.bus) {
    const {number,codes}=pattern.bus;
    const line=await ctx.getBus(number);
    const path=line.patterns.find(p=>p.cuts && p.codes.join()===codes.join());
    return path?.segments.slice(i,j).flatMap(s=>s.geometry.coordinates.map(([x,y])=>[y,x])) ?? [];
  }
  let path=pattern.path.slice(i,j+1).map(s=>({id:s.code}));
  let features=ctx.lines[mode]?.features;
  if (pattern.tram) {
    const tram=ctx.trams.get(pattern.tram).patterns.find(p=>p.stops.length===pattern.path.length &&
      p.stops.every((s,n)=>s.station.id===pattern.path[n].code));
    features=tram.segments;
    path=tram.stops.slice(i,j+1);
  }
  if (mode==='izdeniz' && ride.ids?.length) path=ride.ids.map(id=>({id}));
  return getTrack(path,features ?? [])?.coordinates.map(p=>[p.lat,p.lon]) ?? [];
}

// Keep the optional transfer index only while this planner session is open.
function localFallback() {
  let search, loadedBuses;
  return async (origin,starts,ends,input)=>{
    if (!search || loadedBuses!==input.buses) {
      try {
        const {loadPilot}=await import('./raptor.js?v=18');
        search=await loadPilot(input);
        loadedBuses=input.buses;
      } catch (error) {
        input.signal.throwIfAborted();
        throw Error('Aktarma verileri yüklenemedi. Bağlantını kontrol edip yeniden dene.',{cause:error});
      }
    }
    return search(origin,starts,ends,input);
  };
}

export function createPlanner(map,bounds,context,onClose) {
  const $=id=>document.getElementById(id);
  const panel=$('planner'), main=document.querySelector('main'), status=$('plan-status');
  const fields=[$('plan-from'),$('plan-to')], matches=$('plan-matches'), results=$('plan-results');
  const order=$('plan-order'), actions=$('plan-actions'), gps=$('plan-gps');
  const more=$('plan-more');
  const layer=L.layerGroup();
  const walking=walkingService($('plan-stairs'),()=>{
    showAccess();
    if (points.every(Boolean) && !picking) plan();
  });
  function showAccess() {
    $('plan-access').hidden=!walking.avoidStairs;
    $('plan-access').textContent='İşaretli merdivenler dışlanır. '+accessWarning;
  }
  let active=1,points,plans=[],preference,saved,ctx,search,job,view=0,picking=false,position,chosen;
  let when;
  const clock=ms=>planClock(ms,when.date);
  const picker=timePicker(()=>{
    preference='fast';
    if (points.every(Boolean)) plan();
  });
  const guide=journeyGuide({
    draw(step) {
      panel.scrollTop=0;
      map.invalidateSize({pan:false});
      draw(chosen,step);
    },
    exit() {
      map.invalidateSize({pan:false});
      render();
      const start=results.querySelector('.guide-start');
      start.focus({preventScroll:true});
      start.scrollIntoView({block:'nearest'});
    },
    replan() {
      picker.reset();
      preference='fast';
      points[0]=null;
      fields[0].value='';
      map.invalidateSize({pan:false});
      fields[0].focus();
    }
  });
  function cancel() {
    job?.abort();
    more.hidden=true;
    more.onclick=null;
    job=null;
    chosen=null;
    view++;
    layer.clearLayers();
    picking=false;
    main.classList.remove('picking');
  }
  function close() {
    if (panel.hidden) return;
    guide.reset();
    cancel();
    walking.close();
    layer.remove();
    panel.hidden=true;
    main.classList.remove('planning');
    map.invalidateSize({pan:false});
    map.setView(saved.center,saved.zoom,{animate:false});
    plans=[];
    points=ctx=search=null;
    results.replaceChildren();
    matches.replaceChildren();
    fields.forEach(input=>input.value='');
    onClose();
  }
  function showMatches() {
    if (!search || picking || actions.hidden) return;
    const entries=search(fields[active].value,{position,from:active===0,other:points[1-active]});
    matches.replaceChildren(...entries.map(({point,detail})=>{
      const button=node('button',point.name);
      button.append(node('small',detail));
      button.onclick=()=>choose(point);
      return button;
    }));
    status.textContent=entries.length ? fields[active].value ? 'Eşleşen noktalar' : 'İzmir’den öne çıkanlar' : 'Eşleşme yok. Haritadan bir nokta seçebilirsin.';
  }
  function edit(i) {
    cancel();
    active=i;
    panel.scrollTop=0;
    actions.hidden=false;
    gps.hidden=i!==0;
    order.hidden=true;
    results.replaceChildren();
    matches.replaceChildren();
    $('plan-go').textContent='Planla';
    $('plan-pick').textContent=i ? 'Varışı haritadan seç' : 'Başlangıcı haritadan seç';
    showMatches();
  }
  function choose(point) {
    points[active]=point;
    fields[active].value=pointName(point);
    fields[active].blur();
    if (points.every(Boolean)) plan();
    else {
      const i=points[0] ? 1 : 0;
      edit(i);
      fields[i].focus();
    }
  }
  fields.forEach((input,i)=>{
    input.onfocus=()=>{
      edit(i);
      input.select();
    };
    input.oninput=()=>{
      points[i]=null;
      edit(i);
    };
    input.onkeydown=e=>{
      if (e.key==='Enter') matches.firstElementChild?.click();
    };
  });
  $('plan-pick').onclick=()=>{
    picking=!picking;
    main.classList.toggle('picking',picking);
    if (!picking) return edit(active);
    matches.replaceChildren();
    status.textContent=active ? 'Haritada varış noktasına dokun.' : 'Haritada başlangıç noktasına dokun.';
    $('plan-pick').textContent='Vazgeç';
  };
  map.on('click',({latlng})=>{
    if (picking) choose({lat:latlng.lat,lng:latlng.lng,name:active ? 'Varış noktası' : 'Başlangıç noktası'});
  });
  gps.onclick=()=>choose(device);
  $('plan-swap').onclick=()=>{
    if (points.every(Boolean)) {
      points.reverse();
      if (points[0].name==='Varış noktası') points[0].name='Başlangıç noktası';
      if (points[1].name==='Başlangıç noktası') points[1].name='Varış noktası';
      fields.forEach((input,i)=>input.value=pointName(points[i]));
      plan();
    } else fields[points[0] ? 1 : 0].focus();
  };
  $('plan-close').onclick=close;
  $('plan-go').onclick=plan;
  panel.onkeydown=e=>{ if (e.key==='Escape') guide.active ? guide.leave() : close(); };
  for (const button of order.children) button.onclick=()=>{
    preference=button.value;
    chosen=null;
    render();
  };

  function fit(area,maxZoom) {
    const rect=panel.getBoundingClientRect();
    map.fitBounds(area,{paddingTopLeft:[rect.width<map.getSize().x ? rect.right+45 : 42,55],
      paddingBottomRight:[55,45],maxZoom,animate:false});
  }
  async function draw(plan,step) {
    const id=++view;
    layer.clearLayers();
    const ends=step ? [step.from,step.to] : points;
    const area=L.latLngBounds(ends);
    function drawLine(path,color,walk=false) {
      if (path.length<2) return;
      const opts={interactive:false,lineCap:'round',lineJoin:'round'};
      L.polyline(path,{...opts,color:'white',weight:9}).addTo(layer);
      L.polyline(path,{...opts,color,weight:6,dashArray:walk ? '1 10' : null}).addTo(layer);
      area.extend(L.latLngBounds(path));
    }
    const rides=step ? step.walk ? [] : [step.ride] : plan.rides;
    const paths=await Promise.all(rides.map(r=>geometry(r,ctx).catch(()=>[])));
    if (id!==view) return;
    rides.forEach((r,i)=>{
      drawLine(paths[i],colors[r.mode]);
      if (step) return;
      for (const stop of [r.from,r.to]) {
        area.extend(stop);
        L.circleMarker(stop,{color:colors[r.mode],weight:3,radius:6,fillColor:'#fff',fillOpacity:1})
          .bindTooltip(node('b',stop.name)).addTo(layer);
      }
    });
    const walks=step ? [step.walk] : [plan.start,plan.finish,...(plan.transfers ?? [plan.transfer])];
    for (const walk of walks) if (walk) drawLine(walk.points,'#344c72',true);
    for (const [i,p] of ends.entries()) {
      L.circleMarker(p,{color:'#fff',weight:3,radius:9,fillColor:i ? '#182b47' : '#0965df',fillOpacity:1})
        .bindTooltip(node('b',p.name),{permanent:!step || i===(step.kind==='board' ? 0 : 1),
          direction:'top',offset:[0,-8]}).addTo(layer);
    }
    fit(area,step?.walk ? 17 : 16);
    const warning=' Bazı hat çizimleri eksik.';
    status.textContent=status.textContent.replace(warning,'')+(paths.some(path=>!path.length) ? warning : '');
  }

  function details(plan) {
    const box=node('div','');
    box.className='plan-steps';
    function walk(route,end) {
      if (!route.seconds) return;
      const text=duration(route.seconds*1000)+' yürü · '+route.distance+' m'+(route.steps ? ' · Merdiven' : '')+' → '+end;
      const step=node(route.points.length>1 ? 'button' : 'p',text);
      if (route.points.length>1) {
        step.setAttribute('aria-label',text+' · Haritada göster');
        step.onclick=()=>fit(L.latLngBounds(route.points),17);
      }
      box.append(step);
    }
    if (plan.latest) {
      const first=plan.rides[0];
      box.append(node('small','Yola çıkış · '+clock(plan.at)+' · Biniş payı '+accessMinutes(first.mode,first.car)+' dk'));
    }
    walk(plan.start,plan.rides[0].from.name);
    for (const [i,r] of plan.rides.entries()) {
      if (i) {
        box.append(node('small','Aktarma için '+duration(r.depart-plan.rides[i-1].arrive)));
        walk(plan.transfers?.[i-1] ?? plan.transfer,pointName(r.from));
      }
      const ride=node('div','');
      ride.style.borderColor=colors[r.mode];
      ride.append(node('b',r.title+(r.car ? ' · Arabalı' : '')+' · '+clock(r.depart)+' – '+clock(r.arrive)),
        node('p',pointName(r.from)+' → '+pointName(r.to)));
      box.append(ride);
    }
    walk(plan.finish,points[1].name);
    const start=node('button','Yolculuğu başlat');
    start.className='guide-start';
    start.onclick=()=>{
      chosen=plan;
      guide.start(plan,points,when.date,walking.avoidStairs);
    };
    box.append(start);
    if (plan.previous) {
      const earlier=node('details',''), previous=plan.previous;
      earlier.append(node('summary','Bir önceki seçenek · '+clock(previous.at)+' çıkış'));
      for (const r of previous.rides) {
        earlier.append(node('p',r.title+(r.car ? ' · Arabalı' : '')+' · '+clock(r.depart)+' – '+clock(r.arrive)+
          ' · '+r.from.name+' → '+r.to.name));
      }
      earlier.append(node('p','Tahmini varış · '+clock(previous.arrival)));
      box.append(earlier);
    }
    for (const p of points) if (p.offset) box.append(node('small',p.name+' için simgeye yaklaşık '+p.offset+' m uzaklıktaki yol noktası kullanıldı.'));
    return box;
  }
  function render(preserve=false) {
    // Municipal responses can arrive after the passenger starts a local plan.
    if (guide.active) return;
    for (const button of order.children) button.setAttribute('aria-pressed',String(button.value===preference));
    const list=visiblePlans(plans,preference,chosen);
    const selected=Math.max(0,list.indexOf(chosen));
    const prior=results.querySelector('[aria-expanded=true]');
    const previousOpen=preserve && results.querySelector('details[open]');
    const anchor=preserve && chosen && prior ? prior.offsetTop-panel.scrollTop : null;
    const refocus=prior && document.activeElement===prior;
    results.replaceChildren();
    for (const [i,plan] of list.entries()) {
      const button=node('button','');
      const summary=node('span',plan.rides.map(r=>r.title).join(' → '));
      if (plan.latest) summary.append(node('small',clock(plan.at)+' çıkış · '+clock(plan.arrival)+' varış'));
      summary.append(node('small',(plan.latest ? '' : clock(plan.arrival)+' varış · ')+plan.walk+' m yürüme · '+
        (plan.rides.length===1 ? 'Direkt' : (plan.rides.length-1)+' aktarma')));
      button.append(summary,node('strong',duration(plan.arrival-plan.at)));
      button.setAttribute('aria-expanded',String(i===selected));
      button.onclick=()=>{ chosen=plan; render(); };
      results.append(button);
      if (i===selected) {
        const steps=details(plan);
        const earlier=steps.querySelector('details');
        if (earlier) {
          if (previousOpen && chosen===plan) earlier.open=true;
          earlier.ontoggle=()=>{ if (earlier.open && steps.isConnected) chosen=plan; };
        }
        results.append(steps);
      }
    }
    const scope=list[0]?.transfers ? 'Yerel tarifelerde iki aktarmaya kadar arandı. ' :
      'Doğrudan ve tek aktarmalı seçenekler incelenir. ';
    results.append(node('p','Tarife tahminidir. Toplam süreye bekleme ve yürüyüş dahildir. '+scope+
      (when.kind==='last' ? 'Her güzergâh için bulunan en geç çıkış gösterilir. Daha geç bir sefer olabilir.' : 'Tüm seferler karşılaştırılamayabilir.')));
    if (list.length) {
      const button=results.querySelector('[aria-expanded=true]');
      if (refocus || (chosen && !preserve)) button.focus({preventScroll:true});
      if (anchor!=null) {
        panel.scrollTop=button.offsetTop-anchor;
        return;
      }
      panel.scrollTop=selected ? button.offsetTop-55 : 0;
      draw(list[selected]);
    }
  }

  async function plan() {
    if (!search) return;
    if (!points.every(Boolean)) return fields[points[0] ? 1 : 0].focus();
    cancel();
    const controller=job=new AbortController(), signal=controller.signal;
    const progress=text=>{ if (!signal.aborted) status.textContent=text; };
    panel.scrollTop=0;
    actions.hidden=order.hidden=true;
    matches.replaceChildren();
    results.replaceChildren();
    $('plan-go').textContent='Yenile';
    let timer;
    try {
      if (points.some(p=>p.gps)) {
        progress('Konum alınıyor…');
        const location=await locateDevice();
        signal.throwIfAborted();
        if (locationIssue(location)) throw Error('Konum yeterince hassas değil. Haritadan seçin.');
        points=points.map(p=>p.gps ? {...device,...location} : p);
      }
      if (!points.every(p=>bounds.contains(p))) throw Error('İzmir içinde bir nokta seçin.');
      if (map.distance(points[0],points[1])<5) throw Error('Başlangıç ve varış noktaları aynı.');
      when=picker.read();
      const {date,at,current,kind}=when, missing=new Set(), gaps=new Set(), started=Date.now();
      const reverse=kind==='last' || kind==='arrive';
      order.firstElementChild.textContent=reverse ? 'En geç çıkış' : 'En hızlı';
      const scope=date!==current ? ' İZBAN ve İZDENİZ bu tarih için doğrulanamadı.' :
        kind!=='now' || at>=21*60*minute ? ' İZBAN ve İZDENİZ için yalnız bugünkü kalkışlar incelenir.' : '';
      progress('Hatlar hazırlanıyor…');
      ctx.buses ??= await journeyData();
      signal.throwIfAborted();
      timer=setTimeout(()=>controller.abort(),35000);
      let next;
      function show(found) {
        signal.throwIfAborted();
        if (current!==today()) throw Error('Gün değişti. Yeniden planlayın.');
        plans=found;
        const failed=[...missing].filter(name=>!gaps.has(name));
        const warning=(gaps.size ? ' Bu tarih için '+[...gaps].join(', ')+' tarifesi yok.' : '')+
          (failed.length ? ' Tarife alınamadı · '+failed.join(', ')+'.' : '');
        const partial=next ? ' Bazı seçenekler henüz kontrol edilmedi.' : '';
        const empty=kind==='arrive' ? 'Bu saate kadar varan uygun bir seçenek bulunamadı.' :
          'Kontrol edilen tarifelerde uygun sefer bulunamadı.';
        const title=kind==='last' ? 'Bulunan en geç çıkışlar · Tahmini' : kind==='arrive' ?
          'En geç '+clock(at)+' varış · Tahmini' : clock(at)+' çıkış · Tahmini yolculuk';
        progress((plans.length ? title : empty)+warning+partial+scope);
        more.hidden=!next;
        order.hidden=!plans.length;
        if (plans.length) render(true);
      }
      more.onclick=async ()=>{
        if (!next || more.hidden) return;
        more.hidden=true;
        if (current!==today() || Date.now()-started>5*minute) {
          progress('Arama süresi doldu. Güncel seferler için Yenile’ye dokunun.');
          return;
        }
        progress('Diğer tarifeler kontrol ediliyor…');
        try { show(await next()); }
        catch (error) { progress(error.message); }
      };
      show(await journeys(...points,{...ctx,compare:walking.compare,avoidStairs:walking.avoidStairs,signal,date,at,when,progress,missing,gaps,
        onLocal:local=>{
          if (signal.aborted || current!==today()) return;
          plans=local;
          order.hidden=false;
          progress('Yerel seçenekler hazır · Diğer tarifeler kontrol ediliyor…');
          render();
        },
        onMore:load=>{ next=load; }}));
    } catch (error) {
      if (job!==controller) return;
      status.textContent=signal.aborted ? 'Arama zaman aşımına uğradı. Yeniden deneyin.' :
        error.message==='Walking network unavailable' ? 'Yaya ağı yüklenemedi. Yeniden deneyin.' :
        error.message+(error.message.startsWith('Konum') ? ' Başlangıç alanından bir durak veya harita noktası seçebilirsin.' : '');
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    get active() { return !panel.hidden; },
    open() {
      saved={center:map.getCenter(),zoom:map.getZoom()};
      picker.reset();
      showAccess();
      points=[device,null];
      position=null;
      fields[0].value=device.name;
      preference='fast';
      panel.hidden=false;
      main.classList.add('planning');
      layer.addTo(map);
      map.invalidateSize({pan:false});
      status.textContent='Duraklar yükleniyor…';
      edit(1);
      fields[1].focus({preventScroll:true});
      const session=saved;
      permittedPosition().then(location=>{
        if (session!==saved || !location) return;
        position=location;
        showMatches();
      });
      const patterns=journeyData();
      context().then(async data=>{
        if (panel.hidden || session!==saved) return;
        const directory=catalog(data);
        ctx={...data,stops:directory.stops,fallback:localFallback()};
        search=directory.search;
        if (points.every(Boolean)) plan();
        else showMatches();
        const buses=await patterns;
        if (!buses || !data.index || panel.hidden || session!==saved) return;
        ctx.buses=buses;
        directory.setBuses(buses);
        showMatches();
      }).catch(()=>{ if (session===saved) status.textContent='Duraklar yüklenemedi. Yeniden deneyin.'; });
    }
  };
}
