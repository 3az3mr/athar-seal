import type { GeoPoint } from '../types/trace.ts';

const EARTH_RADIUS_METERS = 6_371_000;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Great-circle Haversine distance in meters between two WGS84 coordinates.
 */
export function calculateDistanceMeters(a: GeoPoint, b: GeoPoint): number {
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);

  const sinHalfLat = Math.sin(dLat / 2);
  const sinHalfLng = Math.sin(dLng / 2);
  const h =
    sinHalfLat * sinHalfLat +
    Math.cos(lat1) * Math.cos(lat2) * sinHalfLng * sinHalfLng;
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
  return Math.round(EARTH_RADIUS_METERS * c);
}

/**
 * Checks whether a user stands inside the geo-fence unlock radius.
 * Accounts for optional GPS accuracy bounds so weak signals do not falsely unlock far-away traces.
 */
export function canUnlockAtDistance(
  distanceMeters: number,
  unlockRadiusMeters: number,
  accuracyMeters = 10,
): boolean {
  if (!Number.isFinite(distanceMeters) || distanceMeters < 0) return false;
  if (accuracyMeters > unlockRadiusMeters * 2) return false;
  return distanceMeters <= unlockRadiusMeters;
}

export function formatDistanceArabic(meters: number): string {
  if (!Number.isFinite(meters) || meters < 0) return 'غير معروف';
  if (meters < 1000) return `${Math.round(meters)} م`;
  const tenths = Math.round(meters / 100);
  return `${(tenths / 10).toFixed(1)} كم`;
}

/**
 * Moves a coordinate north/east by a meter offset (used by preview walk mode & tests).
 */
export function offsetGeoPoint(origin: GeoPoint, northMeters: number, eastMeters: number): GeoPoint {
  const dLat = northMeters / EARTH_RADIUS_METERS;
  const cosLat = Math.max(0.01, Math.cos(toRadians(origin.lat)));
  const dLng = eastMeters / (EARTH_RADIUS_METERS * cosLat);
  return {
    lat: Number((origin.lat + (dLat * 180) / Math.PI).toFixed(6)),
    lng: Number((origin.lng + (dLng * 180) / Math.PI).toFixed(6)),
    accuracyMeters: origin.accuracyMeters ?? 8,
  };
}
