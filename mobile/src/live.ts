// Canlı ses: LiveKit (WebRTC SFU). Rehber yayınlar, turistler sadece dinler.
// Ses, telefonun o an bağlı olduğu çıkışa (Bluetooth / kablolu kulaklık) otomatik gider.
import { AndroidAudioTypePresets, AudioSession } from '@livekit/react-native';

export async function startAudio(mode: 'speak' | 'listen') {
  await AudioSession.configureAudio({
    android: {
      preferredOutputList: ['bluetooth', 'headset', 'speaker', 'earpiece'],
      // Rehber: mikrofon + yankı engelleme | Turist: müzik kalitesinde dinleme
      audioTypeOptions: mode === 'speak' ? AndroidAudioTypePresets.communication : AndroidAudioTypePresets.media,
    },
    ios: { defaultOutput: 'speaker' },
  });
  await AudioSession.startAudioSession();
}

export async function stopAudio() {
  try {
    await AudioSession.stopAudioSession();
  } catch {
    // zaten kapalı
  }
}
