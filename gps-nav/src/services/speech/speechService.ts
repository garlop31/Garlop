/** Synthèse vocale native (TTS) en français. */
import * as Speech from 'expo-speech';
import { Platform } from 'react-native';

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
  /**
   * Safari (iPhone) n'autorise la synthèse vocale qu'après un geste de
   * l'utilisateur : à appeler directement dans le gestionnaire du bouton « Démarrer ».
   */
  unlock() {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      const u = new SpeechSynthesisUtterance(' ');
      u.volume = 0;
      u.lang = 'fr-FR';
      window.speechSynthesis.speak(u);
    } catch {
      /* ignoré */
    }
  },
};
