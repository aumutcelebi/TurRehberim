import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Share, StyleSheet, Text, View } from 'react-native';
import { api, Participant, Tour } from '../../src/api';
import { GuideBroadcast } from '../../src/components/GuideBroadcast';
import { StopList } from '../../src/components/StopList';
import { Button, Card, ErrorText, H1, H2, Muted, Screen } from '../../src/components/ui';
import { useSession } from '../../src/session';
import { colors } from '../../src/theme';

export default function GuideTour() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session } = useSession();
  const router = useRouter();
  const token = session?.role === 'guide' ? session.token : '';
  const [tour, setTour] = useState<Tour | null>(null);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [t, p] = await Promise.all([
        api<{ tour: Tour }>(`/api/tours/${id}`, { token }),
        api<{ participants: Participant[] }>(`/api/tours/${id}/participants`, { token }),
      ]);
      setTour(t.tour);
      setParticipants(p.participants);
    } catch (e: any) {
      setError(e.message);
    }
  }, [id, token]);

  useEffect(() => {
    load();
    const timer = setInterval(load, 10000); // katılımcı listesini tazele
    return () => clearInterval(timer);
  }, [load]);

  if (!tour) return <Screen>{error ? <ErrorText>{error}</ErrorText> : <ActivityIndicator color={colors.primary} />}</Screen>;

  const shareCode = () =>
    Share.share({
      message: `"${tour.title}" turuna katılmak için Tur Rehberim uygulamasını açıp bu kodu girin: ${tour.code}`,
    });

  const remove = (p: Participant) =>
    Alert.alert('Katılımcıyı çıkar', `${p.name} turdan çıkarılsın mı?`, [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'Çıkar',
        style: 'destructive',
        onPress: () => api(`/api/tours/${id}/participants/${p.id}`, { method: 'DELETE', token }).then(load),
      },
    ]);

  const deleteTour = () =>
    Alert.alert('Turu sil', 'Bu tur ve tüm katılımcıları silinecek. Emin misiniz?', [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'Sil',
        style: 'destructive',
        onPress: async () => {
          await api(`/api/tours/${id}`, { method: 'DELETE', token });
          router.back();
        },
      },
    ]);

  return (
    <Screen>
      <Stack.Screen options={{ title: tour.title }} />
      <H1>{tour.title}</H1>
      {tour.description ? <Muted>{tour.description}</Muted> : null}

      <Card style={{ alignItems: 'center' }}>
        <Muted>Turistlere verilecek katılım kodu</Muted>
        <Text style={styles.code}>{tour.code}</Text>
        <View style={{ flexDirection: 'row', gap: 10, alignSelf: 'stretch' }}>
          <View style={{ flex: 1 }}>
            <Button title="Paylaş" onPress={shareCode} />
          </View>
          <View style={{ flex: 1 }}>
            <Button
              title="Yeni Kod"
              variant="secondary"
              onPress={() => api<{ tour: Tour }>(`/api/tours/${id}/regenerate-code`, { method: 'POST', token }).then((r) => setTour(r.tour))}
            />
          </View>
        </View>
      </Card>

      <GuideBroadcast tourId={tour.id} token={token} onChange={load} />

      <H2>Katılımcılar ({participants.length})</H2>
      <Card>
        {participants.length === 0 && <Muted>Henüz kimse katılmadı. Kodu paylaşın.</Muted>}
        {participants.map((p) => (
          <View key={p.id} style={styles.participant}>
            <Text style={{ color: colors.text, fontSize: 15 }}>👤 {p.name}</Text>
            <Text style={{ color: colors.muted }} onPress={() => remove(p)}>
              Çıkar
            </Text>
          </View>
        ))}
      </Card>

      <H2>Program</H2>
      {tour.meetingPoint ? <Muted>📌 Buluşma: {tour.meetingPoint}</Muted> : null}
      <StopList stops={tour.stops} />

      <Button title="Turu Sil" variant="ghost" onPress={deleteTour} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  code: { color: colors.primary, fontSize: 40, fontWeight: '900', letterSpacing: 6, marginVertical: 6 },
  participant: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6 },
});
