/** Écran de configuration : saisie et vérification de la clé HERE (absente ou invalide). */
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { maskedKey } from '../config/apiKey';
import { useKeyStatus } from '../providers/KeyStatusProvider';
import { usePalette } from '../providers/SettingsProvider';

const STEPS = [
  'Crée un compte gratuit sur developer.here.com et choisis le plan « Base » (sans carte bancaire).',
  'Dans platform.here.com › Access Manager › Apps, crée une application, puis une « API key » et copie-la.',
  'Colle la clé ci-dessus et touche « Enregistrer » : elle est vérifiée puis gardée sur cet appareil uniquement.',
];

export function SetupScreen() {
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const { status, recheck, proceed, saveKey } = useKeyStatus();
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    setError(await saveKey(key));
    setBusy(false);
  };

  const box = (() => {
    switch (status.state) {
      case 'checking':
        return { icon: null, color: p.primary, title: 'Vérification de la clé HERE…', text: '' };
      case 'missing':
        return {
          icon: 'key-variant' as const,
          color: p.warning,
          title: 'Clé API HERE absente',
          text: 'Saisis ta clé HERE ci-dessous pour commencer.',
        };
      case 'invalid':
        return { icon: 'alert-circle' as const, color: p.danger, title: 'Clé API HERE refusée', text: status.message };
      case 'unverified':
        return {
          icon: 'wifi-off' as const,
          color: p.warning,
          title: 'Vérification impossible',
          text: `${status.message}\nTu peux continuer : la carte réessaiera automatiquement.`,
        };
      default:
        return { icon: 'check-circle' as const, color: p.success, title: 'Clé valide', text: '' };
    }
  })();

  return (
    <ScrollView style={{ backgroundColor: p.bg }} contentContainerStyle={[styles.wrap, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }]}>
      <MaterialCommunityIcons name="navigation-variant" size={56} color={p.primary} />
      <Text style={[styles.h1, { color: p.text }]}>Configuration</Text>

      <View style={[styles.status, { backgroundColor: p.surface, borderColor: box.color }]}>
        {box.icon ? <MaterialCommunityIcons name={box.icon} size={30} color={box.color} /> : <ActivityIndicator color={p.primary} />}
        <View style={{ flex: 1 }}>
          <Text style={[styles.statusTitle, { color: p.text }]}>{box.title}</Text>
          {!!box.text && <Text style={[styles.statusText, { color: p.textMuted }]}>{box.text}</Text>}
          <Text style={[styles.statusText, { color: p.textMuted }]}>Clé lue : {maskedKey()}</Text>
        </View>
      </View>

      <Text style={[styles.h2, { color: p.text }]}>Ta clé API HERE</Text>
      <TextInput
        value={key}
        onChangeText={setKey}
        placeholder="Colle ta clé ici"
        placeholderTextColor={p.textMuted}
        autoCapitalize="none"
        autoCorrect={false}
        onSubmitEditing={submit}
        style={[styles.input, { color: p.text, borderColor: error ? p.danger : p.border, backgroundColor: p.surface }]}
        accessibilityLabel="Clé API HERE"
      />
      {!!error && <Text style={[styles.statusText, { color: p.danger }]}>{error}</Text>}
      <Pressable disabled={!key.trim() || busy} onPress={submit} style={[styles.btn, { backgroundColor: p.primary, opacity: key.trim() ? 1 : 0.5 }]}>
        {busy ? <ActivityIndicator color={p.primaryText} /> : <Text style={[styles.btnText, { color: p.primaryText }]}>Enregistrer</Text>}
      </Pressable>

      <Text style={[styles.h2, { color: p.text }]}>Obtenir une clé gratuite</Text>
      {STEPS.map((s, i) => (
        <View key={i} style={styles.step}>
          <View style={[styles.num, { backgroundColor: p.primary }]}>
            <Text style={{ color: p.primaryText, fontWeight: '800' }}>{i + 1}</Text>
          </View>
          <Text style={[styles.stepText, { color: p.text }]}>{s}</Text>
        </View>
      ))}
      <Text style={[styles.note, { color: p.textMuted }]}>
        Côté HERE, vérifie que l’application a accès à : Geocoding & Search, Routing v8, Traffic v7 et Raster Tile v3. Pour
        l’app mobile en développement, la clé peut aussi venir du fichier .env (EXPO_PUBLIC_HERE_API_KEY).
      </Text>

      <Pressable onPress={() => void Linking.openURL('https://developer.here.com/')} style={[styles.btn, { borderColor: p.primary, borderWidth: 2 }]}>
        <Text style={[styles.btnText, { color: p.primary }]}>Ouvrir developer.here.com</Text>
      </Pressable>
      {status.state !== 'missing' && (
        <Pressable onPress={() => void recheck()} style={[styles.btn, { backgroundColor: p.surfaceAlt }]}>
          <Text style={[styles.btnText, { color: p.text }]}>Vérifier à nouveau</Text>
        </Pressable>
      )}
      {status.state === 'unverified' && (
        <Pressable onPress={proceed} style={[styles.btn, { backgroundColor: p.surfaceAlt }]}>
          <Text style={[styles.btnText, { color: p.text }]}>Continuer quand même</Text>
        </Pressable>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 22, gap: 14, alignItems: 'stretch' },
  h1: { fontSize: 30, fontWeight: '800' },
  h2: { fontSize: 20, fontWeight: '700', marginTop: 8 },
  status: { flexDirection: 'row', gap: 14, alignItems: 'center', borderRadius: 18, borderWidth: 2, padding: 16 },
  statusTitle: { fontSize: 18, fontWeight: '700' },
  statusText: { fontSize: 14, marginTop: 4, lineHeight: 20 },
  step: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  num: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  stepText: { flex: 1, fontSize: 16, lineHeight: 22 },
  note: { fontSize: 13, lineHeight: 19 },
  input: { borderWidth: 2, borderRadius: 16, height: 56, paddingHorizontal: 16, fontSize: 16 },
  btn: { height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  btnText: { fontSize: 17, fontWeight: '700' },
});
