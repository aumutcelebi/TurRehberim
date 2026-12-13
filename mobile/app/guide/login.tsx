import { Stack, useRouter } from 'expo-router';
import { useState } from 'react';
import { api } from '../../src/api';
import { Button, ErrorText, H1, Input, Muted, Screen } from '../../src/components/ui';
import { useSession } from '../../src/session';

export default function GuideLogin() {
  const { setSession } = useSession();
  const router = useRouter();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setLoading(true);
    setError(null);
    try {
      const path = mode === 'login' ? '/api/guides/login' : '/api/guides/register';
      const res = await api<{ token: string; guide: { name: string } }>(path, { body: { name, email, password } });
      await setSession({ role: 'guide', token: res.token, name: res.guide.name });
      router.replace('/guide');
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Rehber' }} />
      <H1>{mode === 'login' ? 'Rehber Girişi' : 'Rehber Hesabı Oluştur'}</H1>
      <Muted>Turlarınızı oluşturun, katılım kodlarını paylaşın ve canlı anlatım yapın.</Muted>
      {mode === 'register' && <Input label="Ad Soyad" value={name} onChangeText={setName} />}
      <Input label="E-posta" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" />
      <Input label="Şifre" value={password} onChangeText={setPassword} secureTextEntry />
      <ErrorText>{error}</ErrorText>
      <Button title={mode === 'login' ? 'Giriş Yap' : 'Kayıt Ol'} loading={loading} onPress={submit} />
      <Button
        title={mode === 'login' ? 'Hesabın yok mu? Kayıt ol' : 'Zaten hesabın var mı? Giriş yap'}
        variant="ghost"
        onPress={() => setMode(mode === 'login' ? 'register' : 'login')}
      />
    </Screen>
  );
}
