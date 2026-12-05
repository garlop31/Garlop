import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { usePalette } from '../providers/SettingsProvider';
import type { FavoriteKind } from '../providers/FavoritesProvider';

interface Props {
  visible: boolean;
  initialName: string;
  title?: string;
  onCancel: () => void;
  onSave: (name: string, kind: FavoriteKind) => void;
  /** Masque le choix Maison/Boulot (renommage). */
  nameOnly?: boolean;
}

const KINDS: { kind: FavoriteKind; label: string }[] = [
  { kind: 'home', label: 'Maison' },
  { kind: 'work', label: 'Boulot' },
  { kind: 'other', label: 'Autre' },
];

/** Saisie du nom d'un favori (Alert.prompt n'existe pas sur Android). */
export function FavoriteNameModal({ visible, initialName, title = 'Ajouter aux favoris', onCancel, onSave, nameOnly }: Props) {
  const p = usePalette();
  const [name, setName] = useState(initialName);
  const [kind, setKind] = useState<FavoriteKind>('other');
  useEffect(() => {
    if (visible) {
      setName(initialName);
      setKind('other');
    }
  }, [visible, initialName]);

  const pickKind = (k: FavoriteKind) => {
    setKind(k);
    if (k !== 'other') setName(k === 'home' ? 'Maison' : 'Boulot');
  };

  return (
    <Modal transparent visible={visible} animationType="fade" onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        <View style={[styles.card, { backgroundColor: p.surface }]}>
          <Text style={[styles.title, { color: p.text }]}>{title}</Text>
          {!nameOnly && (
            <View style={styles.kinds}>
              {KINDS.map((k) => (
                <Pressable
                  key={k.kind}
                  onPress={() => pickKind(k.kind)}
                  style={[styles.kind, { backgroundColor: kind === k.kind ? p.primary : p.surfaceAlt }]}
                >
                  <Text style={{ color: kind === k.kind ? p.primaryText : p.text, fontWeight: '600' }}>{k.label}</Text>
                </Pressable>
              ))}
            </View>
          )}
          <TextInput
            value={name}
            onChangeText={setName}
            autoFocus
            placeholder="Nom du favori"
            placeholderTextColor={p.textMuted}
            style={[styles.input, { color: p.text, borderColor: p.border, backgroundColor: p.surfaceAlt }]}
          />
          <View style={styles.actions}>
            <Pressable onPress={onCancel} style={styles.btn}>
              <Text style={{ color: p.textMuted, fontWeight: '700', fontSize: 16 }}>Annuler</Text>
            </Pressable>
            <Pressable onPress={() => onSave(name, kind)} style={[styles.btn, { backgroundColor: p.primary }]}>
              <Text style={{ color: p.primaryText, fontWeight: '700', fontSize: 16 }}>Enregistrer</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 24 },
  card: { borderRadius: 22, padding: 20, gap: 16 },
  title: { fontSize: 20, fontWeight: '700' },
  kinds: { flexDirection: 'row', gap: 8 },
  kind: { flex: 1, alignItems: 'center', paddingVertical: 12, borderRadius: 12 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, height: 52, fontSize: 17 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10 },
  btn: { paddingVertical: 12, paddingHorizontal: 18, borderRadius: 12 },
});
