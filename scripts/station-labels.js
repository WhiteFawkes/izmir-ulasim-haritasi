// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
// Use the same box for station collision detection and landmark placement.
export function labelPosition(point,width,height,preferred,occupied,required) {
  const choices=required ? [preferred,...['left','right','top','bottom'].filter(s=>s!==preferred)] : [preferred];
  let fallback;
  for (const direction of choices) {
    const dx=direction==='left' ? -16 : direction==='right' ? 16 : 0;
    const dy=direction==='top' ? -17 : direction==='bottom' ? 17 : 0;
    const l=dx<0 ? dx-width : dx>0 ? dx : -width/2;
    const t=dy<0 ? dy-height : dy>0 ? dy : -height/2;
    const rect={l:l+point.x,r:l+point.x+width,t:t+point.y,b:t+point.y+height};
    const layout={direction,offset:[dx,dy],box:{l,r:l+width,t,b:t+height},rect};
    fallback??=layout;
    if (!occupied.some(b=>rect.l<b.r+5 && rect.r>b.l-5 && rect.t<b.b+5 && rect.b>b.t-5)) return layout;
  }
  return required ? fallback : null;
}

let measure;
export function labelStations(map,markers,ferry) {
  const occupied=[];
  const zoom=map.getZoom(), maxWidth=Math.min(200,innerWidth*.37);
  measure??=document.createElement('canvas').getContext('2d');
  measure.font='650 13px system-ui';
  // Protect endpoint pins before placing labels in route priority order.
  for (const marker of markers) {
    if (!marker.options.endpoint) continue;
    const {x,y}=map.latLngToContainerPoint(marker.getLatLng());
    occupied.push({l:x-10,r:x+10,t:y-10,b:y+10});
  }
  for (const marker of markers) {
    const {endpoint,onRoute,name,side,label}=marker.options;
    const eligible=endpoint || (onRoute && zoom>=11) || (ferry && zoom>=13);
    let layout;
    if (eligible) {
      const width=measure.measureText(label).width+25;
      const height=(width>maxWidth ? 49 : 31)+(name.includes('<small>') ? 14 : 0);
      layout=labelPosition(map.latLngToContainerPoint(marker.getLatLng()),
        Math.min(maxWidth,width),height,side,occupied,endpoint);
    }
    if (layout) occupied.push(layout.rect);
    marker.options.labelBox=layout?.box;
    const permanent=!!layout, direction=layout?.direction ?? side;
    const previous=marker.getTooltip()?.options;
    if (previous?.permanent===permanent && previous.direction===direction) continue;
    marker.unbindTooltip().bindTooltip(name,{
      permanent,direction,offset:layout?.offset ?? (side==='top' ? [0,-17] : [side==='left' ? -16 : 16,0]),
      className:'station-tooltip'+(endpoint ? ' endpoint' : ''),opacity:1
    });
  }
}
