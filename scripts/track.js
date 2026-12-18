// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
function distanceMeters(a, b) {
  const lat = (a.lat + b.lat) * Math.PI / 360,
    dx = (b.lon - a.lon) * 111320 * Math.cos(lat),
    dy = (b.lat - a.lat) * 110540;
  return Math.hypot(dx, dy)
}
export function getTrack(route, segments) {
  if (route.length < 2 || !segments.length) return null;
  const coordinates = [];
  let total = 0;
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1].id,
      b = route[i].id;
    const feature = segments.find(({
        properties: {
          fromId,
          toId
        }
      }) =>
      (fromId === a && toId === b) || (fromId === b && toId === a));
    if (!feature) return null;
    const part = feature.geometry.coordinates.map(([lon, lat]) => ({
      lat,
      lon
    }));
    if (feature.properties.fromId !== a) part.reverse();
    for (const point of part) {
      const length = coordinates.length ? distanceMeters(coordinates.at(-1), point) : 0;
      if (coordinates.length && length < .5) continue;
      total += length;
      coordinates.push({
        ...point,
        distance: total
      });
    }
  }
  return total ? {
    coordinates,
    total
  } : null;
}
export function interpolate({
  coordinates,
  total
}, progress) {
  const target = Math.max(0, Math.min(1, progress)) * total;
  let low = 0,
    high = coordinates.length - 1;
  while (high - low > 1) {
    const mid = Math.floor((low + high) / 2);
    if (coordinates[mid].distance < target) low = mid;
    else high = mid;
  }
  const a = coordinates[low],
    b = coordinates[high];
  const t = (target - a.distance) / (b.distance - a.distance);
  return {
    lat: a.lat + (b.lat - a.lat) * t,
    lon: a.lon + (b.lon - a.lon) * t
  };
}
