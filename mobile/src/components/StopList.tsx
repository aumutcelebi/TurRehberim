import { Image, Linking, StyleSheet, Text, View } from 'react-native';
import { Stop } from '../api';
import { colors, radius } from '../theme';
import { Card, Muted } from './ui';

export function StopList({ stops }: { stops: Stop[] }) {
  if (!stops.length) return <Muted>Henüz durak eklenmemiş.</Muted>;
  return (
    <View style={{ gap: 10 }}>
      {stops.map((s, i) => (
        <Card key={s.id} style={{ flexDirection: 'row', gap: 12 }}>
          <View style={styles.num}>
            <Text style={styles.numText}>{i + 1}</Text>
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            {s.time ? <Text style={styles.time}>{s.time}</Text> : null}
            <Text style={styles.title}>{s.title}</Text>
            {s.description ? <Muted>{s.description}</Muted> : null}
            {s.imageUrl ? <Image source={{ uri: s.imageUrl }} style={styles.image} /> : null}
            {s.lat !== null && s.lng !== null && (
              <Text
                style={styles.link}
                onPress={() => Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${s.lat},${s.lng}`)}
              >
                📍 Haritada aç
              </Text>
            )}
          </View>
        </Card>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  num: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  numText: { color: colors.text, fontWeight: '800' },
  time: { color: colors.primary, fontWeight: '700', fontSize: 13 },
  title: { color: colors.text, fontWeight: '700', fontSize: 16 },
  image: { width: '100%', height: 140, borderRadius: radius - 4, marginTop: 6 },
  link: { color: colors.primary, fontWeight: '600', marginTop: 4 },
});
