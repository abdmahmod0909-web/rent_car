import { MapContainer, TileLayer, Marker, Popup, Polyline, Circle } from 'react-leaflet';
import L from 'leaflet';
import type { MapPoint } from './ui';

// Leaflet's default marker icons break under bundlers; use a simple divIcon.
const pin = L.divIcon({ className: '', html: '<div style="width:18px;height:18px;border-radius:50%;background:#0d9488;border:3px solid #fff;box-shadow:0 0 4px #0006"></div>', iconSize: [18, 18], iconAnchor: [9, 9] });

export default function MapView({ points, path, circle, height = 320, center }: { points?: MapPoint[]; path?: [number, number][]; circle?: { lat: number; lng: number; km: number }; height?: number; center?: [number, number] }) {
  const c: [number, number] = center ?? (points?.[0] ? [points[0].lat, points[0].lng] : path?.[0] ?? [31.95, 35.91]);
  return (
    <MapContainer center={c} zoom={11} style={{ height }} className="z-0 w-full rounded-xl" scrollWheelZoom>
      <TileLayer attribution="&copy; OpenStreetMap" url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" />
      {points?.map((p) => <Marker key={p.id} position={[p.lat, p.lng]} icon={pin} title={p.label ?? `${p.lat}, ${p.lng}`}>{p.label && <Popup>{p.label}</Popup>}</Marker>)}
      {path && path.length > 1 && <Polyline positions={path} color="#0d9488" />}
      {circle && <Circle center={[circle.lat, circle.lng]} radius={circle.km * 1000} pathOptions={{ color: '#f59e0b' }} />}
    </MapContainer>
  );
}
