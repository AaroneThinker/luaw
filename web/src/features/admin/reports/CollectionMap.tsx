import 'leaflet/dist/leaflet.css';
import { latLngBounds } from 'leaflet';
import { useEffect } from 'react';
import {
  CircleMarker,
  MapContainer,
  Popup,
  TileLayer,
  useMap,
} from 'react-leaflet';
import { Link } from 'react-router';
import { dateTime } from '@/lib/dates';
import type { MapPoint } from './api';

/** Kampala, for when there is nothing to show. */
const HOME: [number, number] = [0.3476, 32.5825];

/** Zooms to take in every point whenever the points change. */
function FitToPoints({ points }: { points: MapPoint[] }) {
  const map = useMap();
  useEffect(() => {
    if (points.length === 0) return;
    map.fitBounds(latLngBounds(points.map((p) => [p.latitude, p.longitude])), {
      padding: [32, 32],
      maxZoom: 16,
    });
  }, [map, points]);
  return null;
}

/**
 * Where collections were made: green when approved, amber while waiting
 * for approval. Loaded on its own (React.lazy) so Leaflet isn't in the
 * first download. Map tiles come from OpenStreetMap.
 */
export default function CollectionMap({ points }: { points: MapPoint[] }) {
  return (
    <MapContainer
      center={HOME}
      zoom={12}
      scrollWheelZoom={false}
      className="z-0 h-[28rem] w-full rounded-lg border"
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <FitToPoints points={points} />
      {points.map((p) => {
        const waiting = p.status === 'PENDING';
        return (
          <CircleMarker
            key={p.id}
            center={[p.latitude, p.longitude]}
            radius={7}
            pathOptions={{
              color: waiting ? '#b45309' : '#047857',
              fillColor: waiting ? '#f59e0b' : '#10b981',
              fillOpacity: 0.8,
              weight: 1.5,
            }}
          >
            <Popup>
              <div className="space-y-0.5 text-sm">
                <div className="font-semibold">
                  {p.currency} {p.amountFormatted}
                  {waiting && ' (waiting for approval)'}
                </div>
                <div>
                  {p.saver.fullName}
                  {p.saver.area && `, ${p.saver.area}`}
                </div>
                <div className="text-muted-foreground">
                  {dateTime(p.collectedAt)} by {p.agent.fullName ?? '—'}
                </div>
                <Link to={`/admin/collections/${p.id}`}>
                  Receipt {p.receiptNumber ?? ''}
                </Link>
              </div>
            </Popup>
          </CircleMarker>
        );
      })}
    </MapContainer>
  );
}
