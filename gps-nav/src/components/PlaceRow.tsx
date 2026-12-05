import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { usePalette } from '../providers/SettingsProvider';
import type { IconName } from './RoundButton';

interface Props {
  icon: IconName;
  title: string;
  subtitle?: string;
  right?: string;
  onPress: () => void;
  onLongPress?: () => void;
  accent?: boolean;
}

/** Ligne de liste (suggestion, récent, favori). */
export function PlaceRow({ icon, title, subtitle, right, onPress, onLongPress, accent }: Props) {
  const p = usePalette();
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => [styles.row, { backgroundColor: pressed ? p.surfaceAlt : 'transparent' }]}
      accessibilityRole="button"
      accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title}
    >
      <View style={[styles.icon, { backgroundColor: accent ? p.primary : p.surfaceAlt }]}>
        <MaterialCommunityIcons name={icon} size={22} color={accent ? p.primaryText : p.textMuted} />
      </View>
      <View style={styles.texts}>
        <Text numberOfLines={1} style={[styles.title, { color: p.text }]}>
          {title}
        </Text>
        {!!subtitle && (
          <Text numberOfLines={1} style={[styles.subtitle, { color: p.textMuted }]}>
            {subtitle}
          </Text>
        )}
      </View>
      {!!right && <Text style={[styles.right, { color: p.textMuted }]}>{right}</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 10, paddingHorizontal: 6, borderRadius: 14, minHeight: 60 },
  icon: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  texts: { flex: 1 },
  title: { fontSize: 17, fontWeight: '600' },
  subtitle: { fontSize: 14, marginTop: 2 },
  right: { fontSize: 14, fontWeight: '600' },
});
