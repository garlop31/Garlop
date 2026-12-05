import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, StyleSheet, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePalette } from './SettingsProvider';

type Kind = 'info' | 'error' | 'success';
interface Toast {
  id: number;
  text: string;
  kind: Kind;
}
const ToastContext = createContext<(text: string, kind?: Kind) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null);
  const opacity = useRef(new Animated.Value(0)).current;
  const insets = useSafeAreaInsets();
  const p = usePalette();

  const show = useCallback((text: string, kind: Kind = 'info') => setToast({ id: Date.now(), text, kind }), []);

  useEffect(() => {
    if (!toast) return;
    Animated.timing(opacity, { toValue: 1, duration: 180, useNativeDriver: true }).start();
    const t = setTimeout(() => {
      Animated.timing(opacity, { toValue: 0, duration: 250, useNativeDriver: true }).start(() => setToast(null));
    }, toast.kind === 'error' ? 4500 : 2800);
    return () => clearTimeout(t);
  }, [toast, opacity]);

  const bg = toast?.kind === 'error' ? p.danger : toast?.kind === 'success' ? p.success : p.surfaceAlt;
  return (
    <ToastContext.Provider value={show}>
      {children}
      {toast && (
        <Animated.View
          pointerEvents="none"
          accessibilityLiveRegion="polite"
          style={[styles.toast, { top: insets.top + 84, backgroundColor: bg, opacity }]}
        >
          <Text style={[styles.text, { color: toast.kind === 'info' ? p.text : '#fff' }]}>{toast.text}</Text>
        </Animated.View>
      )}
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);

const styles = StyleSheet.create({
  toast: {
    position: 'absolute',
    left: 16,
    right: 16,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 16,
    elevation: 8,
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  text: { fontSize: 15, fontWeight: '600', textAlign: 'center' },
});
