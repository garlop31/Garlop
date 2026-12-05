import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import type { ComponentRef, Ref } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { SIZES } from '../config/theme';
import { usePalette } from '../providers/SettingsProvider';

interface Props {
  value: string;
  onChangeText: (t: string) => void;
  onFocus?: () => void;
  onBack?: () => void;
  focused: boolean;
  loading?: boolean;
  placeholder?: string;
  onSubmit?: () => void;
  ref?: Ref<ComponentRef<typeof TextInput>>;
}

/** Barre de recherche flottante. */
export function SearchBar({
  value,
  onChangeText,
  onFocus,
  onBack,
  focused,
  loading,
  placeholder = 'Où allez-vous ?',
  onSubmit,
  ref,
}: Props) {
  const p = usePalette();
  return (
    <View style={[styles.bar, { backgroundColor: p.surface, shadowColor: p.shadow }]}>
      {focused ? (
        <Pressable onPress={onBack} hitSlop={12} accessibilityLabel="Retour">
          <MaterialCommunityIcons name="arrow-left" size={26} color={p.text} />
        </Pressable>
      ) : (
        <MaterialCommunityIcons name="magnify" size={26} color={p.primary} />
      )}
      <TextInput
        ref={ref}
        value={value}
        onChangeText={onChangeText}
        onFocus={onFocus}
        onSubmitEditing={onSubmit}
        placeholder={placeholder}
        placeholderTextColor={p.textMuted}
        style={[styles.input, { color: p.text }]}
        returnKeyType="search"
        autoCorrect={false}
        accessibilityLabel="Rechercher une destination"
      />
      {loading ? (
        <ActivityIndicator color={p.primary} />
      ) : value ? (
        <Pressable onPress={() => onChangeText('')} hitSlop={12} accessibilityLabel="Effacer">
          <MaterialCommunityIcons name="close-circle" size={22} color={p.textMuted} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flex: 1,
    height: SIZES.touch,
    borderRadius: SIZES.touch / 2,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    gap: 12,
    elevation: 8,
    shadowOpacity: 0.35,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  input: { flex: 1, fontSize: 18, fontWeight: '500', paddingVertical: 0 },
});
