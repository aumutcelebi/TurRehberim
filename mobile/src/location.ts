import * as Location from 'expo-location';
import { useCallback, useEffect, useState } from 'react';

export type Coords = { lat: number; lng: number };

export async function getCurrentCoords(): Promise<Coords> {
  const { status } = await Location.requestForegroundPermissionsAsync();
  if (status !== 'granted') throw new Error('Konum izni verilmedi');
  const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
  return { lat: pos.coords.latitude, lng: pos.coords.longitude };
}

/** Cihazın konumunu alır; izin yoksa `fallback` (ör. turun sıradaki durağı) kullanılır. */
export function useLocation(fallback: Coords | null) {
  const [coords, setCoords] = useState<Coords | null>(null);
  const [source, setSource] = useState<'device' | 'tour' | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setCoords(await getCurrentCoords());
      setSource('device');
    } catch (e: any) {
      if (fallback) {
        setCoords(fallback);
        setSource('tour');
      } else {
        setError(e?.message ?? 'Konum alınamadı');
      }
    } finally {
      setLoading(false);
    }
  }, [fallback?.lat, fallback?.lng]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return { coords, source, loading, error, refresh };
}

export function distanceKm(a: Coords, b: Coords) {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
