/** Synthèse vocale native (TTS) en français. */
import * as Speech from 'expo-speech';

let enabled = true;
let lastText = '';
let lastAt = 0;

export const speech = {
  setEnabled(v: boolean) {
    enabled = v;
    if (!v) void Speech.stop();
  },
  /** `interrupt` coupe l'annonce en cours (consigne urgente). */
  say(text: string, { interrupt = false } = {}) {
    if (!enabled || !text) return;
    const now = Date.now();
    if (text === lastText && now - lastAt < 4000) return; // anti-répétition
    lastText = text;
    lastAt = now;
    if (interrupt) void Speech.stop();
    Speech.speak(text, { language: 'fr-FR', rate: 1.0, pitch: 1.0 });
  },
  stop() {
    void Speech.stop();
  },
};
