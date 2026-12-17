// Static İzmir background. Coordinates in the place list are latitude, longitude.
function addIzmirMap(map, notify) {
  map.attributionControl.setPrefix(false);
  map.attributionControl.addAttribution('© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>');
  map.createPane('geography').style.zIndex=220;
  map.createPane('cityNames').style.zIndex=320;
  const referenceZoom=17;
  const origin=map.project([38.43,27.18],referenceZoom);
  const water={fillColor:'#b7e0f4',color:'#98cde5',weight:1};
  const styles={
    sea:water,water,
    green:{fillColor:'#dcebd9',stroke:false},
    road:{color:'#fff',weight:2.6},
    minor:{color:'#fff',weight:1.6}
  };
  fetch('izmir-map.geojson').then(r=>r.json()).then(data=>{
    // Project each vertex once. Keep the paths in local pixel coordinates.
    const groups=[];
    for(const f of data.features){
      const key=f.properties.kind;
      const polygon=f.geometry.type==='MultiPolygon';
      const shapes=f.geometry.coordinates.map(part=>{
        const bounds=L.bounds([]);
        const rings=(polygon?part:[part]).map(line=>line.map(([lon,lat])=>{
          const point=map.project([lat,lon],referenceZoom).subtract(origin);
          bounds.extend(point);
          return point;
        }));
        const paths=new Map();
        function pathAt(level){
          if(paths.has(level))return paths.get(level);
          const path=new Path2D();
          for(const ring of rings){
            const points=L.LineUtil.simplify(ring,.4*2**(referenceZoom-level));
            if(points.length<(polygon?4:2))continue;
            path.moveTo(points[0].x,points[0].y);
            for(let i=1;i<points.length;i++)path.lineTo(points[i].x,points[i].y);
            if(polygon)path.closePath();
          }
          paths.set(level,path);
          return path;
        }
        return {bounds,pathAt};
      });
      groups.push({key,style:styles[key],shapes,min:key==='minor'?13:0});
    }
    const canvas=L.DomUtil.create('canvas','leaflet-layer',map.getPane('geography'));
    const ctx=canvas.getContext('2d');
    let lastZoom,coverage,lastOrigin;
    function redraw(){
      const z=map.getZoom(),size=map.getSize();
      const top=map.containerPointToLayerPoint([0,0]).round();
      const view=L.bounds(top,top.add(size));
      const pixelOrigin=map.getPixelOrigin();
      if(lastZoom===z&&lastOrigin.equals(pixelOrigin)&&coverage.contains(view))return;
      lastZoom=z;
      lastOrigin=pixelOrigin.clone();
      const extra=size.multiplyBy(.15).round();
      const start=top.subtract(extra),extent=size.add(extra.multiplyBy(2));
      coverage=L.bounds(start,start.add(extent));
      L.DomUtil.setPosition(canvas,start);
      const ratio=Math.min(devicePixelRatio||1,2);
      const width=Math.ceil(extent.x*ratio),height=Math.ceil(extent.y*ratio);
      if(canvas.width!==width||canvas.height!==height){
        canvas.width=width;canvas.height=height;
        canvas.style.width=extent.x+'px';canvas.style.height=extent.y+'px';
      }
      ctx.resetTransform();
      ctx.clearRect(0,0,width,height);
      const scale=map.getZoomScale(z,referenceZoom);
      const offset=origin.multiplyBy(scale).subtract(pixelOrigin).subtract(start);
      const clip=L.bounds(offset.divideBy(-scale),extent.subtract(offset).divideBy(scale));
      ctx.setTransform(ratio*scale,0,0,ratio*scale,ratio*offset.x,ratio*offset.y);
      ctx.lineJoin=ctx.lineCap='round';
      for(const {key,style,shapes,min} of groups){
        if(z<min)continue;
        if(style.fillColor)ctx.fillStyle=style.fillColor;
        const weight=key==='road'?Math.min(style.weight,Math.max(.75,1.2+(z-10)*.7)):style.weight;
        if(style.color){ctx.strokeStyle=style.color;ctx.lineWidth=weight/scale}
        for(const shape of shapes){
          if(!clip.intersects(shape.bounds))continue;
          const path=shape.pathAt(Math.ceil(z));
          if(style.fillColor)ctx.fill(path,'evenodd');
          if(style.color)ctx.stroke(path);
        }
      }
    }
    map.on('move resize',redraw);
    redraw();
  }).catch(()=>notify('İzmir haritası yüklenemedi. Sayfayı yenileyin.'));

  const drawings={
    clock:`<path fill="#f4cc8b" d="M6 45v-9l7-5v-5h2V14h-2v-3h3V7l4-6 4 6v4h3v3h-2v12h2v5l7 5v9z"/>
      <path d="M10 34h20M13 27h14M13 14h14M20 18v6M4 45h32"/>
      <circle fill="white" cx="20" cy="10" r="4"/><path d="M20 8v2l2 1"/>
      <path fill="#966242" d="M17 45v-6q3-5 6 0v6M9 44v-5q2-4 4 0v5M27 44v-5q2-4 4 0v5"/> `,
    lift:`<path fill="#d38161" d="M7 45V33h4V12h18v21h4v12Z"/>
      <path fill="#fee4b8" d="M7 8h26v7H7zM9 7l4-4h14l4 4Z"/>
      <path d="M5 15h30M8 33h24M15 19v10m5-10v10m5-10v10M13 9v4m7-4v4m7-4v4"/>
      <path fill="#644439" d="M16 45v-6a4 4 0 0 1 8 0v6Z"/>`,
    gar:`<path fill="#ffe1a8" d="M2 44V26h36v18Z"/><path fill="#c87352" d="M1 26l5-6h28l5 6z"/>
      <path fill="#fff0cc" d="M11 44V21l9-9 9 9v23Z"/><circle cx="20" cy="22" r="3" fill="white"/>
      <path fill="#456888" d="M16 44V33a4 4 0 0 1 8 0v11Z"/><path d="M6 31v6m28-6v6M1 44h38"/>`,
    bakery:`<ellipse cx="20" cy="30" rx="17" ry="12" fill="#eda649"/>
      <path fill="#ffda82" d="M5 31Q9 13 28 20Q41 27 25 35Q8 41 9 29Q12 20 24 24Q31 29 20 31Q14 32 18 27" />
      <path d="M13 15q-4-4 0-8m9 8q-4-5 0-9"/>`,
    pier:`<g stroke="#266184"><path fill="white" d="M6 29V16h9v-5h10v5h9v13Z"/>
      <path d="M11 20h3m5 0h2m5 0h3M20 11V5"/>
      <path fill="#489dcc" d="M2 30l18-6 18 6-7 10H9Z"/>
      <path d="M20 25v12M2 43q5 4 9 0 5 4 9 0 5 4 9 0 5 4 9 0"/></g>`
  };
  const places=[
    [10,38.41888,27.12865,'Saat Kulesi','clock'],
    [13,38.40865,27.1175,'Tarihi Asansör','lift'],
    [13,38.4395,27.1468,'Alsancak Garı','gar'],
    [15,38.43921,27.14384,'Dostlar Fırını','bakery'],
    [13,38.45234,27.09743,'Bostanlı','pier'],
    [14,38.45528,27.12035,'Karşıyaka','pier'],
    [15,38.41878,27.12513,'Konak','pier'],
    [15,38.43898,27.14071,'Alsancak','pier'],
    [14,38.42876,27.13234,'Pasaport','pier'],
    [13,38.40579,27.07019,'Üçkuyular','pier'],
    [14,38.39967,27.08348,'Göztepe','pier'],
    [14,38.40859,27.10632,'Karantina','pier'],
    [10,38.43,27.415,'Kemalpaşa'],[10,38.21,27.647,'Bayındır'],
    [9,38.51,26.81,'İzmir Körfezi','gulf'],
    [12,38.432,27.061,'İzmir Körfezi','gulf'],
    [9,38.46,27.235,'Bornova'],[9,38.37,27.197,'Buca'],
    [9,38.67,26.755,'Foça'],[9,38.322,26.76,'Urla'],
    [10,38.389,27.045,'Balçova'],[10,38.25,27.094,'Menderes'],
    [10,38.09,27.735,'Tire'],[10,38.23,27.97,'Ödemiş'],
    [10,38.36,26.31,'Çeşme'],[10,38.196,26.84,'Seferihisar'],
    [10,39.12,27.18,'Bergama'],[10,38.637,26.51,'Karaburun'],
    [11,38.399,27.002,'Narlıdere'],
    [11,38.473,27.159,'Bayraklı'],[11,38.41,27.147,'Konak'],
    [12,38.499,27.038,'Çiğli'],[12,38.468,27.108,'Karşıyaka'],
    [12,38.33,27.126,'Gaziemir'],[14,38.43,27.144,'Kültürpark']
  ];

  const labels=new Map();
  function showPlaces(){
    const z=map.getZoom(),used=[];
    const visible=new Set();
    for(const place of places){
      const [min,lat,lon,name,type]=place;
      const picture=drawings[type],pier=type==='pier',gulf=type==='gulf';
      const overview=!picture&&min<=10;
      if((!overview&&z<min)||(!picture&&z>min+4)||(gulf&&min===9&&z>=12))continue;
      const p=map.project([lat,lon],z);
      const title=pier?name+' İskelesi':name;
      const w=Math.max(60,title.length*(picture?6.4:9)),h=picture?(pier?43:64):22;
      const anchor=type==='gar'?-13:picture?h-18:h/2;
      const box={l:p.x-w/2,r:p.x+w/2,t:p.y-anchor,b:p.y-anchor+h};
      if(used.some(b=>box.l<b.r+4&&box.r>b.l-4&&box.t<b.b+4&&box.b>b.t-4))continue;
      used.push(box);
      visible.add(place);
      if(labels.has(place))continue;
      const svg=picture?'<svg viewBox="0 0 40 48" aria-hidden="true">'+picture+'</svg>':'';
      const icon=L.divIcon({className:'city-place '+(picture?'landmark '+type:gulf?'gulf':'district'),
        html:svg+'<span>'+title+'</span>',iconSize:[w,h],iconAnchor:[w/2,anchor]});
      labels.set(place,L.marker([lat,lon],{icon,pane:'cityNames',interactive:false,keyboard:false}).addTo(map));
    }
    for(const [place,marker] of labels){
      if(visible.has(place))continue;
      marker.remove();
      labels.delete(place);
    }
  }
  map.on('zoomend',showPlaces);
  showPlaces();
}
