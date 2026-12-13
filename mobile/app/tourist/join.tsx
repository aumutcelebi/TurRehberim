import { Stack, useRouter } from 'expo-router';
import { useState } from 'react';
import { api, Tour } from '../../src/api';
import { Button, ErrorText, H1, Input, Muted, Screen } from '../../src/components/ui';
import { useSession } from '../../src/session';

export default function JoinTour() {
  const { setSession } = useSession();
  const router = useRouter();
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const join = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api<{ token: string; tour: Tour }>('/api/join', { body: { code, name } });
      await setSession({ role: 'tourist', token: res.token, name, tourId: res.tour.id });
      router.replace('/tourist');
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Tura Katıl' }} />
      <H1>Tura Katıl</H1>
      <Muted>Rehberinizin size verdiği 6 haneli kodu girin.</Muted>
      <Input
        label="Tur kodu"
        value={code}
        onChangeText={(v) => setCode(v.toUpperCase())}
        autoCapitalize="characters"
        maxLength={6}
        placeholder="ABC123"
        style={{ fontSize: 28, letterSpacing: 8, textAlign: 'center', fontWeight: '800' }}
      />
      <Input label="Adınız" value={name} onChangeText={setName} placeholder="Ayşe" />
      <ErrorText>{error}</ErrorText>
      <Button title="Katıl" big loading={loading} disabled={code.length < 6 || !name.trim()} onPress={join} />
    </Screen>
  );
}
