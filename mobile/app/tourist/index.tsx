import { Redirect, Stack, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Text } from 'react-native';
import { api, Tour } from '../../src/api';
import { NearbyHistory } from '../../src/components/NearbyHistory';
import { StopList } from '../../src/components/StopList';
import { TouristListener } from '../../src/components/TouristListener';
import { Button, Card, ErrorText, H1, Muted, Screen, Tabs } from '../../src/components/ui';
import { WeatherCard } from '../../src/components/WeatherCard';
import { useLocation } from '../../src/location';
import { useSession } from '../../src/session';
import { colors } from '../../src/theme';

type Tab = 'program' | 'weather' | 'nearby';

export default function TouristHome() {
  const { session, setSession } = useSession();
  const router = useRouter();
  const [tour, setTour] = useState<Tour | null>(null);
  const [tab, setTab] = useState<Tab>('program');
  const [error, setError] = useState<string | null>(null);
  const tourist = session?.role === 'tourist' ? session : null;

  const load = useCallback(async () => {
    if (!tourist) return;
    try {
      const res = await api<{ tour: Tour }>(`/api/tours/${tourist.tourId}`, { token: tourist.token });
      setTour(res.tour);
      setError(null);
    } catch (e: any) {
      if (e.status === 401 || e.status === 404) {
        await setSession(null);
        Alert.alert('Tur sona erdi', e.message);
      } else setError(e.message);
    }
  }, [tourist?.token]);

  // Yayın durumunu ve program değişikliklerini düzenli kontrol et
  // (sonraki adım: WebSocket/push bildirimi ile anlık güncelleme)
  useEffect(() => {
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [load]);

  const fallback = useMemo(() => {
    const s = tour?.stops.find((x) => x.lat !== null && x.lng !== null);
    return s ? { lat: s.lat as number, lng: s.lng as number } : null;
  }, [tour?.stops]);
  const loc = useLocation(fallback);

  if (!tourist) return <Redirect href="/" />;
  if (!tour) return <Screen>{error ? <ErrorText>{error}</ErrorText> : <ActivityIndicator color={colors.primary} />}</Screen>;

  const leave = () =>
    Alert.alert('Turdan ayrıl', 'Tekrar katılmak için kod gerekecek.', [
      { text: 'Vazgeç', style: 'cancel' },
      { text: 'Ayrıl', style: 'destructive', onPress: () => setSession(null).then(() => router.replace('/')) },
    ]);

  const locationLabel = loc.source === 'device' ? '📍 Bulunduğunuz konum' : '📍 Tur durağı konumu (konum izni yok)';

  return (
    <Screen>
      <Stack.Screen
        options={{
          title: 'Turum',
          headerRight: () => (
            <Text style={{ color: colors.muted }} onPress={leave}>
              Ayrıl
            </Text>
          ),
        }}
      />
      <H1>{tour.title}</H1>
      <Muted>
        Rehber: {tour.guideName}
        {tour.startDate ? ` · ${[tour.startDate, tour.endDate].filter(Boolean).join(' – ')}` : ''}
      </Muted>

      <TouristListener tourId={tour.id} token={tourist.token} live={tour.live.active} />

      <Tabs
        value={tab}
        onChange={setTab}
        options={[
          { key: 'program', label: 'Program' },
          { key: 'weather', label: 'Hava' },
          { key: 'nearby', label: 'Çevremde' },
        ]}
      />

      {tab === 'program' && (
        <>
          {tour.description ? (
            <Card>
              <Muted>{tour.description}</Muted>
            </Card>
          ) : null}
          {tour.meetingPoint ? <Muted>📌 Buluşma: {tour.meetingPoint}</Muted> : null}
          <StopList stops={tour.stops} />
        </>
      )}

      {tab !== 'program' && loc.loading && <ActivityIndicator color={colors.primary} />}
      {tab !== 'program' && !loc.loading && !loc.coords && (
        <Card>
          <ErrorText>{loc.error}</ErrorText>
          <Button title="Tekrar dene" variant="secondary" onPress={loc.refresh} />
        </Card>
      )}
      {tab === 'weather' && loc.coords && <WeatherCard coords={loc.coords} label={locationLabel} />}
      {tab === 'nearby' && loc.coords && (
        <>
          <Muted>{locationLabel} çevresindeki tarihi ve kültürel yerler</Muted>
          <NearbyHistory coords={loc.coords} />
          <Button title="Konumu yenile" variant="ghost" onPress={loc.refresh} />
        </>
      )}
    </Screen>
  );
}
