import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { Coords } from '../location';
import { colors, radius } from '../theme';
import { fetchNearbyPlaces, Place } from '../wiki';
import { Card, ErrorText, Muted } from './ui';

/** Bulunulan konumun çevresindeki tarihi yerler — açıklama ve görsellerle. */
export function NearbyHistory({ coords }: { coords: Coords }) {
  const [places, setPlaces] = useState<Place[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<number | null>(null);

  useEffect(() => {
    setPlaces(null);
    fetchNearbyPlaces(coords.lat, coords.lng)
      .then(setPlaces)
      .catch(() => setError('Çevre bilgileri alınamadı'));
  }, [coords.lat, coords.lng]);

  if (error) return <ErrorText>{error}</ErrorText>;
  if (!places) return <ActivityIndicator color={colors.primary} style={{ marginTop: 24 }} />;
  if (!places.length) return <Muted>Yakınınızda kayıtlı tarihi bir yer bulunamadı.</Muted>;

  return (
    <View style={{ gap: 12 }}>
      {places.map((p) => {
        const expanded = open === p.pageid;
        return (
          <Card key={p.pageid} style={{ padding: 0, overflow: 'hidden' }}>
            {p.thumbnail ? <Image source={{ uri: p.thumbnail }} style={styles.image} /> : null}
            <Pressable style={{ padding: 16, gap: 6 }} onPress={() => setOpen(expanded ? null : p.pageid)}>
              <View style={styles.row}>
                <Text style={styles.title}>{p.title}</Text>
                {p.distanceKm !== undefined && (
                  <Text style={styles.dist}>{p.distanceKm < 1 ? `${Math.round(p.distanceKm * 1000)} m` : `${p.distanceKm.toFixed(1)} km`}</Text>
                )}
              </View>
              <Text style={styles.body} numberOfLines={expanded ? undefined : 3}>
                {p.extract}
              </Text>
              {expanded && (
                <Text style={styles.link} onPress={() => Linking.openURL(p.url)}>
                  Wikipedia'da devamını oku →
                </Text>
              )}
            </Pressable>
          </Card>
        );
      })}
      <Muted>Kaynak: Wikipedia (CC BY-SA)</Muted>
    </View>
  );
}

const styles = StyleSheet.create({
  image: { width: '100%', height: 180, borderTopLeftRadius: radius, borderTopRightRadius: radius },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  title: { color: colors.text, fontSize: 17, fontWeight: '700', flex: 1 },
  dist: { color: colors.primary, fontWeight: '700', fontSize: 13 },
  body: { color: colors.muted, fontSize: 14, lineHeight: 21 },
  link: { color: colors.primary, fontWeight: '700', marginTop: 4 },
});
