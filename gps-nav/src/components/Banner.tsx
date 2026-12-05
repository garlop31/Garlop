import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { usePalette } from '../providers/SettingsProvider';
import type { IconName } from './RoundButton';

interface Props {
  icon: IconName;
  text: string;
  tone?: 'warning' | 'danger' | 'info';
  action?: { label: string; onPress: () => void };
  onClose?: () => void;
}

/** Bandeau d'information non bloquant (permission refusée, réseau, quota…). */
export function Banner({ icon, text, tone = 'warning', action, onClose }: Props) {
  const p = usePalette();
  const color = tone === 'danger' ? p.danger : tone === 'info' ? p.primary : p.warning;
  return (
    <View style={[styles.box, { backgroundColor: p.surface, borderColor: color }]} accessibilityRole="alert">
      <MaterialCommunityIcons name={icon} size={22} color={color} />
      <Text style={[styles.text, { color: p.text }]}>{text}</Text>
      {action && (
        <Pressable onPress={action.onPress} hitSlop={10} style={[styles.action, { backgroundColor: color }]}>
          <Text style={styles.actionText}>{action.label}</Text>
        </Pressable>
      )}
      {onClose && (
        <Pressable onPress={onClose} hitSlop={12} accessibilityLabel="Fermer">
          <MaterialCommunityIcons name="close" size={20} color={p.textMuted} />
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 14,
    borderLeftWidth: 4,
    paddingVertical: 10,
    paddingHorizontal: 12,
    elevation: 5,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
  text: { flex: 1, fontSize: 14, fontWeight: '500' },
  action: { borderRadius: 10, paddingVertical: 8, paddingHorizontal: 12 },
  actionText: { color: '#fff', fontWeight: '700', fontSize: 14 },
});
