import { Room, RoomEvent } from 'livekit-client';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import { api } from '../api';
import { startAudio, stopAudio } from '../live';
import { colors } from '../theme';
import { Button, Card, ErrorText, H2, Muted } from './ui';

type Props = { tourId: string; token: string; live: boolean };

/** Turistin dinleme paneli. Rehber yayına başlayınca (isteğe bağlı) otomatik bağlanır. */
export function TouristListener({ tourId, token, live }: Props) {
  const roomRef = useRef<Room | null>(null);
  const [state, setState] = useState<'idle' | 'connecting' | 'on'>('idle');
  const [speaking, setSpeaking] = useState(false);
  const [auto, setAuto] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const leave = async () => {
    const room = roomRef.current;
    roomRef.current = null;
    await room?.disconnect();
    await stopAudio();
    setState('idle');
    setSpeaking(false);
  };

  const join = async () => {
    if (roomRef.current) return;
    setError(null);
    setState('connecting');
    try {
      const { url, token: lkToken } = await api<{ url: string; token: string }>(`/api/tours/${tourId}/live/token`, {
        method: 'POST',
        token,
      });
      await startAudio('listen');
      const room = new Room({ adaptiveStream: true });
      room
        .on(RoomEvent.ActiveSpeakersChanged, (speakers) => setSpeaking(speakers.length > 0))
        .on(RoomEvent.Disconnected, () => {
          roomRef.current = null;
          setState('idle');
          setSpeaking(false);
          stopAudio();
        });
      // Rehberin ses kanalı otomatik olarak abone olunur ve çalınır.
      await room.connect(url, lkToken);
      roomRef.current = room;
      setState('on');
    } catch (e: any) {
      setError(e?.message ?? 'Yayına bağlanılamadı');
      setState('idle');
      await stopAudio();
    }
  };

  useEffect(() => {
    if (live && auto && state === 'idle') join();
    if (!live && roomRef.current) leave();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, auto]);

  useEffect(() => () => void leave(), []);

  const on = state === 'on';

  return (
    <Card style={live ? { borderColor: colors.live, borderWidth: 2 } : undefined}>
      <View style={styles.row}>
        <H2>🎧 Rehber Anlatımı</H2>
        {live && (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>● CANLI</Text>
          </View>
        )}
      </View>

      {!live && <Muted>Rehberiniz şu anda yayın yapmıyor. Yayın başladığında burada görünecek.</Muted>}

      {live && !on && (
        <>
          <Muted>Rehberiniz konuşuyor. Kulaklığınızı takıp dinlemeye başlayın.</Muted>
          <Button title="Dinlemeye Başla" big loading={state === 'connecting'} onPress={join} />
        </>
      )}

      {on && (
        <>
          <Text style={styles.status}>{speaking ? '🔊 Rehberiniz konuşuyor…' : '🔈 Bağlısınız, rehber sessiz'}</Text>
          <Button title="Dinlemeyi Durdur" variant="secondary" onPress={leave} />
        </>
      )}

      <View style={styles.row}>
        <Muted>Yayın başlayınca otomatik bağlan</Muted>
        <Switch value={auto} onValueChange={setAuto} trackColor={{ true: colors.primary }} />
      </View>
      <ErrorText>{error}</ErrorText>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  badge: { backgroundColor: colors.live, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  badgeText: { color: colors.text, fontWeight: '800', fontSize: 12 },
  status: { color: colors.text, fontSize: 17, fontWeight: '700' },
});
