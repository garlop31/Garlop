/**
 * Boîtes de dialogue : Alert natif sur iOS/Android, fenêtre maison sur le web
 * (Alert.alert ne fait rien dans un navigateur).
 */
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { Alert, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { usePalette } from './SettingsProvider';

export interface DialogOption {
  label: string;
  style?: 'default' | 'destructive' | 'cancel';
  onPress?: () => void;
}
interface DialogSpec {
  title: string;
  message?: string;
  options: DialogOption[];
}
interface Ctx {
  choose: (spec: DialogSpec) => void;
  confirm: (title: string, message?: string, confirmLabel?: string, destructive?: boolean) => Promise<boolean>;
}
const DialogContext = createContext<Ctx | null>(null);

export function DialogProvider({ children }: { children: ReactNode }) {
  const p = usePalette();
  const [spec, setSpec] = useState<DialogSpec | null>(null);
  const resolver = useRef<((v: boolean) => void) | null>(null);

  const choose = useCallback((s: DialogSpec) => {
    // Natif : boîte système (s'affiche aussi par-dessus les autres modales)
    if (Platform.OS !== 'web') {
      Alert.alert(
        s.title,
        s.message,
        s.options.map((o) => ({ text: o.label, style: o.style, onPress: o.onPress })),
      );
      return;
    }
    setSpec(s);
  }, []);
  const confirm = useCallback(
    (title: string, message?: string, confirmLabel = 'Confirmer', destructive = false) =>
      new Promise<boolean>((resolve) => {
        if (Platform.OS !== 'web') {
          Alert.alert(title, message, [
            { text: 'Annuler', style: 'cancel', onPress: () => resolve(false) },
            { text: confirmLabel, style: destructive ? 'destructive' : 'default', onPress: () => resolve(true) },
          ], { cancelable: true, onDismiss: () => resolve(false) });
          return;
        }
        resolver.current = resolve;
        setSpec({
          title,
          message,
          options: [
            { label: 'Annuler', style: 'cancel', onPress: () => resolve(false) },
            { label: confirmLabel, style: destructive ? 'destructive' : 'default', onPress: () => resolve(true) },
          ],
        });
      }),
    [],
  );

  const close = (opt?: DialogOption) => {
    setSpec(null);
    if (opt) opt.onPress?.();
    else resolver.current?.(false);
    resolver.current = null;
  };

  const value = useMemo(() => ({ choose, confirm }), [choose, confirm]);
  return (
    <DialogContext.Provider value={value}>
      {children}
      <Modal transparent visible={!!spec} animationType="fade" onRequestClose={() => close()}>
        <Pressable style={styles.backdrop} onPress={() => close()}>
          <Pressable style={[styles.card, { backgroundColor: p.surface }]} onPress={() => {}}>
            <Text style={[styles.title, { color: p.text }]}>{spec?.title}</Text>
            {!!spec?.message && <Text style={[styles.message, { color: p.textMuted }]}>{spec.message}</Text>}
            <View style={styles.options}>
              {spec?.options.map((o) => (
                <Pressable
                  key={o.label}
                  onPress={() => close(o)}
                  style={({ pressed }) => [
                    styles.option,
                    {
                      backgroundColor:
                        o.style === 'destructive' ? p.danger : o.style === 'cancel' ? p.surfaceAlt : p.primary,
                      opacity: pressed ? 0.8 : 1,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.optionText,
                      { color: o.style === 'destructive' ? '#fff' : o.style === 'cancel' ? p.text : p.primaryText },
                    ]}
                  >
                    {o.label}
                  </Text>
                </Pressable>
              ))}
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </DialogContext.Provider>
  );
}

export function useDialog() {
  const ctx = useContext(DialogContext);
  if (!ctx) throw new Error('useDialog hors DialogProvider');
  return ctx;
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 24 },
  card: { borderRadius: 22, padding: 20, gap: 10, maxWidth: 460, width: '100%', alignSelf: 'center' },
  title: { fontSize: 20, fontWeight: '700' },
  message: { fontSize: 15, lineHeight: 21 },
  options: { gap: 8, marginTop: 8 },
  option: { minHeight: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  optionText: { fontSize: 17, fontWeight: '700' },
});
