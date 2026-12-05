import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import type { ComponentProps } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { SIZES } from '../config/theme';
import { usePalette } from '../providers/SettingsProvider';

export type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

interface Props {
  icon: IconName;
  onPress: () => void;
  label: string;
  size?: number;
  active?: boolean;
  loading?: boolean;
  tone?: 'default' | 'primary' | 'danger';
  style?: StyleProp<ViewStyle>;
}

/** Gros bouton rond flottant, utilisable en conduite (≥ 56 pt). */
export function RoundButton({ icon, onPress, label, size = SIZES.touch, active, loading, tone = 'default', style }: Props) {
  const p = usePalette();
  const bg = tone === 'primary' ? p.primary : tone === 'danger' ? p.danger : active ? p.primary : p.surface;
  const fg = tone === 'default' && !active ? p.text : tone === 'primary' || active ? p.primaryText : '#fff';
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      style={({ pressed }) => [
        styles.btn,
        { width: size, height: size, borderRadius: size / 2, backgroundColor: bg, shadowColor: p.shadow, opacity: pressed ? 0.8 : 1 },
        style,
      ]}
    >
      {loading ? <ActivityIndicator color={fg} /> : <MaterialCommunityIcons name={icon} size={size * 0.46} color={fg} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: {
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
    shadowOpacity: 0.35,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
});
