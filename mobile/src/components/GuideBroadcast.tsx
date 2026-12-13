import { AudioPresets, Room, RoomEvent } from 'livekit-client';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { api } from '../api';
import { startAudio, stopAudio } from '../live';
import { colors } from '../theme';
import { Button, Card, ErrorText, H2, Muted } from './ui';

type Props = { tourId: string; token: string; onChange?: () => void };

/** Rehberin canlı anlatım paneli: yayını başlat/durdur, mikrofonu sustur, dinleyici sayısı. */
export function GuideBroadcast({ tourId, token, onChange }: Props) {
  const roomRef = useRef<Room | null>(null);
  const [state, setState] = useState<'idle' | 'connecting' | 'on'>('idle');
  const [muted, setMuted] = useState(false);
  const [listeners, setListeners] = useState(0);
  const [error, setError] = useState<string | null>(null);

  // Ekrandan çıkılırsa yayını kapat
  useEffect(
    () => () => {
      roomRef.current?.disconnect();
      stopAudio();
      api(`/api/tours/${tourId}/live/stop`, { method: 'POST', token }).catch(() => {});
    },
    [tourId, token]
  );

  const start = async () => {
    setError(null);
    setState('connecting');
    try {
      const { url, token: lkToken } = await api<{ url: string; token: string }>(`/api/tours/${tourId}/live/start`, {
        method: 'POST',
        token,
      });
      await startAudio('speak');
      const room = new Room({
        dynacast: true,
        audioCaptureDefaults: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        publishDefaults: { audioPreset: AudioPresets.speech, dtx: true, red: true },
      });
      const update = () => setListeners(room.remoteParticipants.size);
      room
        .on(RoomEvent.ParticipantConnected, update)
        .on(RoomEvent.ParticipantDisconnected, update)
        .on(RoomEvent.Disconnected, () => {
          setState('idle');
          setListeners(0);
        });
      await room.connect(url, lkToken);
      await room.localParticipant.setMicrophoneEnabled(true);
      roomRef.current = room;
      update();
      setMuted(false);
      setState('on');
      onChange?.();
    } catch (e: any) {
      setError(e?.message ?? 'Yayın başlatılamadı');
      setState('idle');
      await stopAudio();
      api(`/api/tours/${tourId}/live/stop`, { method: 'POST', token }).catch(() => {});
    }
  };

  const stop = async () => {
    const room = roomRef.current;
    roomRef.current = null;
    await room?.disconnect();
    await stopAudio();
    setState('idle');
    await api(`/api/tours/${tourId}/live/stop`, { method: 'POST', token }).catch(() => {});
    onChange?.();
  };

  const toggleMute = async () => {
    const room = roomRef.current;
    if (!room) return;
    await room.localParticipant.setMicrophoneEnabled(muted);
    setMuted(!muted);
  };

  const on = state === 'on';

  return (
    <Card style={on ? { borderColor: colors.live, borderWidth: 2 } : undefined}>
      <View style={styles.row}>
        <H2>🎙️ Canlı Anlatım</H2>
        {on && (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>● CANLI</Text>
          </View>
        )}
      </View>
      {on ? (
        <>
          <Text style={styles.big}>{listeners} dinleyici</Text>
          <Muted>{muted ? 'Mikrofon kapalı — turistler sizi duymuyor.' : 'Konuşabilirsiniz; sesiniz turistlerin kulaklığına iletiliyor.'}</Muted>
          <Button title={muted ? 'Mikrofonu Aç' : 'Sustur'} variant="secondary" onPress={toggleMute} />
          <Button title="Yayını Bitir" variant="danger" onPress={stop} />
        </>
      ) : (
        <>
          <Muted>Kulaklık mikrofonunuzla konuşun; tura katılan herkes kendi kulaklığından anlık duysun.</Muted>
          <Button title="Yayını Başlat" big loading={state === 'connecting'} onPress={start} />
        </>
      )}
      <ErrorText>{error}</ErrorText>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  badge: { backgroundColor: colors.live, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  badgeText: { color: colors.text, fontWeight: '800', fontSize: 12 },
  big: { color: colors.text, fontSize: 32, fontWeight: '800' },
});
