import { Stack, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { api, Tour } from '../../src/api';
import { Button, Card, ErrorText, H2, Input, Muted, Screen } from '../../src/components/ui';
import { getCurrentCoords } from '../../src/location';
import { useSession } from '../../src/session';
import { colors } from '../../src/theme';

type DraftStop = { title: string; description: string; time: string; lat: string; lng: string; imageUrl: string };
const emptyStop = (): DraftStop => ({ title: '', description: '', time: '', lat: '', lng: '', imageUrl: '' });

export default function NewTour() {
  const { session } = useSession();
  const router = useRouter();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [meetingPoint, setMeetingPoint] = useState('');
  const [stops, setStops] = useState<DraftStop[]>([emptyStop()]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const updateStop = (i: number, patch: Partial<DraftStop>) =>
    setStops((prev) => prev.map((s, idx) => (idx === i ? { ...s, ...patch } : s)));

  const fillMyLocation = async (i: number) => {
    try {
      const c = await getCurrentCoords();
      updateStop(i, { lat: c.lat.toFixed(6), lng: c.lng.toFixed(6) });
    } catch (e: any) {
      setError(e.message);
    }
  };

  const save = async () => {
    if (session?.role !== 'guide') return;
    setLoading(true);
    setError(null);
    try {
      const res = await api<{ tour: Tour }>('/api/tours', {
        token: session.token,
        body: { title, description, startDate, endDate, meetingPoint, stops },
      });
      router.replace({ pathname: '/guide/[id]', params: { id: res.tour.id } });
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Yeni Tur' }} />
      <Input label="Tur adı *" value={title} onChangeText={setTitle} placeholder="Kapadokya 2 Günlük Tur" />
      <Input label="Açıklama" value={description} onChangeText={setDescription} multiline style={{ minHeight: 80 }} />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Input label="Başlangıç" value={startDate} onChangeText={setStartDate} placeholder="15.11.2026" />
        </View>
        <View style={{ flex: 1 }}>
          <Input label="Bitiş" value={endDate} onChangeText={setEndDate} placeholder="16.11.2026" />
        </View>
      </View>
      <Input label="Buluşma noktası" value={meetingPoint} onChangeText={setMeetingPoint} placeholder="Otel lobisi, 08:30" />

      <H2>Duraklar / Program</H2>
      {stops.map((s, i) => (
        <Card key={i}>
          <View style={styles.row}>
            <Text style={styles.stopNo}>Durak {i + 1}</Text>
            {stops.length > 1 && (
              <Text style={{ color: colors.danger }} onPress={() => setStops(stops.filter((_, idx) => idx !== i))}>
                Sil
              </Text>
            )}
          </View>
          <Input placeholder="Durak adı (ör. Göreme Açık Hava Müzesi)" value={s.title} onChangeText={(v) => updateStop(i, { title: v })} />
          <Input placeholder="Saat (ör. 09:00)" value={s.time} onChangeText={(v) => updateStop(i, { time: v })} />
          <Input placeholder="Açıklama / tarihçe" value={s.description} multiline onChangeText={(v) => updateStop(i, { description: v })} />
          <Input placeholder="Görsel URL (isteğe bağlı)" value={s.imageUrl} autoCapitalize="none" onChangeText={(v) => updateStop(i, { imageUrl: v })} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Input placeholder="Enlem" value={s.lat} keyboardType="numeric" onChangeText={(v) => updateStop(i, { lat: v })} />
            </View>
            <View style={{ flex: 1 }}>
              <Input placeholder="Boylam" value={s.lng} keyboardType="numeric" onChangeText={(v) => updateStop(i, { lng: v })} />
            </View>
          </View>
          <Button title="📍 Şu anki konumumu kullan" variant="ghost" onPress={() => fillMyLocation(i)} />
        </Card>
      ))}
      <Button title="+ Durak Ekle" variant="secondary" onPress={() => setStops([...stops, emptyStop()])} />
      <Muted>Konum girilen duraklar için turistler hava durumu ve çevredeki tarihi yerleri görebilir.</Muted>
      <ErrorText>{error}</ErrorText>
      <Button title="Turu Oluştur ve Kod Al" big loading={loading} onPress={save} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  stopNo: { color: colors.primary, fontWeight: '800' },
});
