/**
 * Crée un <audio> silencieux en boucle (WAV généré en mémoire, 1 s de silence).
 *
 * Pourquoi : certains navigateurs mobiles ne considèrent la page comme « en train de lire
 * du son » (et ne gardent la Media Session / les contrôles de l'écran de verrouillage) que
 * si un élément média natif joue. L'iframe YouTube, elle, reste un lecteur tiers.
 * Cet audio ne produit aucun son ; on peut le désactiver dans les réglages.
 */
export function createSilentAudio() {
  const sampleRate = 8000;
  const samples = sampleRate; // 1 seconde, 8 bits mono
  const buffer = new ArrayBuffer(44 + samples);
  const v = new DataView(buffer);
  const text = (offset, s) => {
    for (let i = 0; i < s.length; i++) v.setUint8(offset + i, s.charCodeAt(i));
  };
  text(0, 'RIFF');
  v.setUint32(4, 36 + samples, true);
  text(8, 'WAVE');
  text(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);          // PCM
  v.setUint16(22, 1, true);          // mono
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate, true); // débit
  v.setUint16(32, 1, true);          // alignement
  v.setUint16(34, 8, true);          // 8 bits
  text(36, 'data');
  v.setUint32(40, samples, true);
  new Uint8Array(buffer, 44).fill(128); // 128 = silence en PCM 8 bits non signé

  const audio = new Audio(URL.createObjectURL(new Blob([buffer], { type: 'audio/wav' })));
  audio.loop = true;
  audio.preload = 'auto';
  audio.setAttribute('playsinline', '');
  return audio;
}
