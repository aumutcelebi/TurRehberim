import { Redirect, useRouter } from 'expo-router';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Button, Muted } from '../src/components/ui';
import { useSession } from '../src/session';
import { colors } from '../src/theme';

export default function Welcome() {
  const { session, ready } = useSession();
  const router = useRouter();

  if (!ready) return <ActivityIndicator style={{ flex: 1 }} color={colors.primary} />;
  if (session?.role === 'guide') return <Redirect href="/guide" />;
  if (session?.role === 'tourist') return <Redirect href="/tourist" />;

  return (
    <View style={styles.container}>
      <View style={{ alignItems: 'center', gap: 8 }}>
        <Text style={{ fontSize: 72 }}>🧭</Text>
        <Text style={styles.title}>Tur Rehberim</Text>
        <Muted>Turunuzu takip edin, rehberinizi kulaklığınızdan dinleyin.</Muted>
      </View>
      <View style={{ gap: 12, width: '100%' }}>
        <Button title="Tura Katıl (Turist)" big onPress={() => router.push('/tourist/join')} />
        <Button title="Rehber Girişi" variant="ghost" big onPress={() => router.push('/guide/login')} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 24, justifyContent: 'space-around', alignItems: 'center', backgroundColor: colors.bg },
  title: { color: colors.text, fontSize: 34, fontWeight: '800' },
});
