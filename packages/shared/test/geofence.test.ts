import { describe, expect, it } from 'vitest';
import { geofenceTransition, haversineKm, isInsideArea, isTrackingLost, pointInArea, type AreaGeometry } from '../src';

// Rough box around central Amman; has a hole to test holes.
const amman: AreaGeometry = {
  type: 'Polygon',
  coordinates: [
    [[35.8, 31.85], [36.05, 31.85], [36.05, 32.05], [35.8, 32.05], [35.8, 31.85]],
    [[35.9, 31.9], [35.95, 31.9], [35.95, 31.95], [35.9, 31.95], [35.9, 31.9]],
  ],
};

describe('geofence', () => {
  it('inside / outside polygon', () => {
    expect(pointInArea({ lat: 31.99, lng: 35.93 }, amman)).toBe(true);
    expect(pointInArea({ lat: 32.07, lng: 36.09 }, amman)).toBe(false); // Zarqa direction
  });
  it('holes are excluded', () => {
    expect(pointInArea({ lat: 31.92, lng: 35.92 }, amman)).toBe(false);
  });
  it('multipolygon', () => {
    const mp: AreaGeometry = { type: 'MultiPolygon', coordinates: [amman.type === 'Polygon' ? amman.coordinates : []] };
    expect(pointInArea({ lat: 31.99, lng: 35.93 }, mp)).toBe(true);
  });
  it('radius area', () => {
    const area = { kind: 'radius' as const, center: { lat: 31.95, lng: 35.93 }, radiusKm: 10 };
    expect(isInsideArea({ lat: 31.96, lng: 35.94 }, area)).toBe(true);
    expect(isInsideArea({ lat: 32.07, lng: 36.09 }, area)).toBe(false);
    expect(haversineKm({ lat: 0, lng: 0 }, { lat: 0, lng: 1 })).toBeCloseTo(111.19, 1);
  });
  it('transitions', () => {
    expect(geofenceTransition(null, true)).toBeNull();
    expect(geofenceTransition(null, false)).toBe('EXIT');
    expect(geofenceTransition('INSIDE', false)).toBe('EXIT');
    expect(geofenceTransition('OUTSIDE', false)).toBeNull();
    expect(geofenceTransition('OUTSIDE', true)).toBe('REENTRY');
  });
  it('tracking lost', () => {
    const now = new Date('2026-06-01T10:10:00Z');
    expect(isTrackingLost(new Date('2026-06-01T10:08:00Z'), now, 120)).toBe(false);
    expect(isTrackingLost(new Date('2026-06-01T10:00:00Z'), now, 120)).toBe(true);
    expect(isTrackingLost(null, now, 120)).toBe(true);
  });
});
