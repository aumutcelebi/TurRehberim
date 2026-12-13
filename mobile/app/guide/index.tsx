import { Redirect, Stack, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { api, Tour } from '../../src/api';
import { Button, Card, ErrorText, H1, Muted } from '../../src/components/ui';
import { useSession } from '../../src/session';
import { colors } from '../../src/theme';

export default function GuideHome() {
  const { session, setSession } = useSession();
  const router = useRouter();
  const [tours, setTours] = useState<Tour[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const token = session?.role === 'guide' ? session.token : null;

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const res = await api<{ tours: Tour[] }>('/api/tours', { token });
      setTours(res.tours);
      setError(null);
    } catch (e: any) {
      if (e.status === 401) await setSession(null);
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  if (!session || session.role !== 'guide') return <Redirect href="/" />;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={{ padding: 16, gap: 14 }}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={colors.primary} />}
    >
      <Stack.Screen
        options={{
          title: 'Turlarım',
          headerRight: () => (
            <Text style={{ color: colors.muted }} onPress={() => setSession(null).then(() => router.replace('/'))}>
              Çıkış
            </Text>
          ),
        }}
      />
      <H1>Merhaba {session.name.split(' ')[0]} 👋</H1>
      <Button title="+ Yeni Tur Oluştur" onPress={() => router.push('/guide/new')} />
      <ErrorText>{error}</ErrorText>
      {tours?.length === 0 && <Muted>Henüz turunuz yok. İlk turunuzu oluşturun.</Muted>}
      {tours?.map((t) => (
        <Pressable key={t.id} onPress={() => router.push({ pathname: '/guide/[id]', params: { id: t.id } })}>
          <Card>
            <View style={styles.row}>
              <Text style={styles.title}>{t.title}</Text>
              {t.live.active && <Text style={styles.live}>● CANLI</Text>}
            </View>
            <Muted>
              {[t.startDate, t.endDate].filter(Boolean).join(' – ') || 'Tarih belirtilmedi'} · {t.stops.length} durak ·{' '}
              {t.participantCount} katılımcı
            </Muted>
            <Text style={styles.code}>Kod: {t.code}</Text>
          </Card>
        </Pressable>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { color: colors.text, fontSize: 18, fontWeight: '700', flex: 1 },
  live: { color: colors.live, fontWeight: '800' },
  code: { color: colors.primary, fontWeight: '800', letterSpacing: 2 },
});
