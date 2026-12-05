import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useHomeEta } from '../hooks/useHomeEta';
import { useFavorites, type Favorite, type FavoriteKind } from '../providers/FavoritesProvider';
import { usePalette } from '../providers/SettingsProvider';
import type { Place } from '../services/here/types';
import { formatDelay, formatDuration } from '../utils/format';
import { PlaceRow } from './PlaceRow';
import type { IconName } from './RoundButton';

interface Props {
  onGo: (place: Place) => void;
  onDefine: (kind: FavoriteKind) => void;
}

const ICON: Record<FavoriteKind, IconName> = { home: 'home-variant', work: 'briefcase', other: 'star' };

/** Accueil : raccourcis favoris (avec temps vers Maison) et destinations récentes. */
export function HomePanel({ onGo, onDefine }: Props) {
  const p = usePalette();
  const { favorites, history, home, work, removeFavorite, removeFromHistory } = useFavorites();
  const { route: homeRoute } = useHomeEta();
  const others = favorites.filter((f) => f.kind === 'other');

  const chip = (kind: 'home' | 'work', fav: Favorite | undefined) => {
    const label = kind === 'home' ? 'Maison' : 'Boulot';
    const eta = kind === 'home' && homeRoute ? formatDuration(homeRoute.durationS) : null;
    const delay = kind === 'home' && homeRoute ? formatDelay(homeRoute.delayS) : null;
    return (
      <Pressable
        key={kind}
        onPress={() => (fav ? onGo(fav.place) : onDefine(kind))}
        onLongPress={() =>
          fav &&
          Alert.alert(fav.name, 'Que veux-tu faire ?', [
            { text: 'Modifier l’adresse', onPress: () => onDefine(kind) },
            { text: 'Supprimer', style: 'destructive', onPress: () => removeFavorite(fav.id) },
            { text: 'Annuler', style: 'cancel' },
          ])
        }
        style={({ pressed }) => [styles.chip, { backgroundColor: pressed ? p.border : p.surfaceAlt }]}
        accessibilityLabel={fav ? `${label}${eta ? `, ${eta}` : ''}` : `Définir ${label}`}
      >
        <MaterialCommunityIcons name={ICON[kind]} size={26} color={p.primary} />
        <View style={{ flex: 1 }}>
          <Text style={[styles.chipTitle, { color: p.text }]}>{label}</Text>
          <Text numberOfLines={1} style={[styles.chipSub, { color: delay ? p.warning : p.textMuted }]}>
            {fav ? (eta ? `${eta}${delay ? ` · ${delay}` : ''}` : fav.place.title) : 'Définir'}
          </Text>
        </View>
      </Pressable>
    );
  };

  return (
    <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
      <View style={styles.chips}>
        {chip('home', home)}
        {chip('work', work)}
      </View>

      {others.length > 0 && (
        <>
          <Text style={[styles.section, { color: p.textMuted }]}>Favoris</Text>
          {others.map((f) => (
            <PlaceRow
              key={f.id}
              icon="star"
              accent
              title={f.name}
              subtitle={f.place.title}
              onPress={() => onGo(f.place)}
              onLongPress={() =>
                Alert.alert(f.name, 'Supprimer ce favori ?', [
                  { text: 'Annuler', style: 'cancel' },
                  { text: 'Supprimer', style: 'destructive', onPress: () => removeFavorite(f.id) },
                ])
              }
            />
          ))}
        </>
      )}

      <Text style={[styles.section, { color: p.textMuted }]}>Récents</Text>
      {history.length === 0 ? (
        <Text style={[styles.empty, { color: p.textMuted }]}>
          Tes destinations apparaîtront ici. Astuce : appui long sur la carte pour choisir un point.
        </Text>
      ) : (
        history.map((h) => (
          <PlaceRow
            key={h.place.id}
            icon="history"
            title={h.place.title}
            subtitle={h.place.subtitle}
            onPress={() => onGo(h.place)}
            onLongPress={() =>
              Alert.alert(h.place.title, 'Retirer de l’historique ?', [
                { text: 'Annuler', style: 'cancel' },
                { text: 'Retirer', style: 'destructive', onPress: () => removeFromHistory(h.place.id) },
              ])
            }
          />
        ))
      )}
      <View style={{ height: 24 }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', gap: 10, marginBottom: 6 },
  chip: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 18, padding: 14, minHeight: 64 },
  chipTitle: { fontSize: 17, fontWeight: '700' },
  chipSub: { fontSize: 14, marginTop: 2, fontWeight: '600' },
  section: { fontSize: 13, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.8, marginTop: 16, marginBottom: 4 },
  empty: { fontSize: 15, lineHeight: 21, paddingVertical: 8 },
});
