export interface LatLng {
  lat: number;
  lng: number;
}

export type GeoPolygon = { type: 'Polygon'; coordinates: number[][][] };
export type GeoMultiPolygon = { type: 'MultiPolygon'; coordinates: number[][][][] };
export type AreaGeometry = GeoPolygon | GeoMultiPolygon;

/** Ray casting on one ring. GeoJSON order is [lng, lat]. */
function inRing(p: LatLng, ring: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i] as [number, number];
    const [xj, yj] = ring[j] as [number, number];
    if (yi > p.lat !== yj > p.lat && p.lng < ((xj - xi) * (p.lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function inPolygon(p: LatLng, rings: number[][][]): boolean {
  const [outer, ...holes] = rings;
  if (!outer || !inRing(p, outer)) return false;
  return !holes.some((h) => inRing(p, h));
}

export function pointInArea(p: LatLng, area: AreaGeometry): boolean {
  return area.type === 'Polygon'
    ? inPolygon(p, area.coordinates)
    : area.coordinates.some((poly) => inPolygon(p, poly));
}

export function haversineKm(a: LatLng, b: LatLng): number {
  const R = 6371.0088;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export type AreaDefinition =
  | { kind: 'polygon'; geometry: AreaGeometry }
  | { kind: 'radius'; center: LatLng; radiusKm: number };

export function isInsideArea(p: LatLng, area: AreaDefinition): boolean {
  return area.kind === 'polygon' ? pointInArea(p, area.geometry) : haversineKm(p, area.center) <= area.radiusKm;
}

export type GeofenceState = 'INSIDE' | 'OUTSIDE';
export type GeofenceTransition = 'EXIT' | 'REENTRY' | null;

/** Compare previous known state with the new point to decide which event (if any) to raise. */
export function geofenceTransition(previous: GeofenceState | null, insideNow: boolean): GeofenceTransition {
  if (previous === null) return insideNow ? null : 'EXIT';
  if (previous === 'INSIDE' && !insideNow) return 'EXIT';
  if (previous === 'OUTSIDE' && insideNow) return 'REENTRY';
  return null;
}

/** True when no point has been received for more than `maxSilenceSeconds` (default 3× the interval). */
export function isTrackingLost(lastPointAt: Date | null, now: Date, intervalSeconds: number, factor = 3): boolean {
  if (!lastPointAt) return true;
  return now.getTime() - lastPointAt.getTime() > intervalSeconds * factor * 1000;
}
