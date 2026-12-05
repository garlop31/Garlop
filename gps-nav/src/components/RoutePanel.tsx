import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { usePalette } from '../providers/SettingsProvider';
import type { Place, Route } from '../services/here/types';
import { formatClock, formatDelay, formatDistance, formatDuration } from '../utils/format';

interface Props {
  destination: Place;
  routes: Route[];
  selectedId: string | null;
  loading: boolean;
  error: string | null;
  isFavorite: boolean;
  onSelect: (id: string) => void;
  onStart: () => void;
  onClose: () => void;
  onRetry: () => void;
  onFavorite: () => void;
}

/** Comparatif des itinéraires : durée avec trafic réel, retard, distance, heure d'arrivée. */
export function RoutePanel({ destination, routes, selectedId, loading, error, isFavorite, onSelect, onStart, onClose, onRetry, onFavorite }: Props) {
  const p = usePalette();
  const fastest = routes.reduce<Route | null>((best, r) => (!best || r.durationS < best.durationS ? r : best), null);

  return (
    <View style={{ flex: 1 }}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={[styles.title, { color: p.text }]}>
            {destination.title}
          </Text>
          {!!destination.subtitle && (
            <Text numberOfLines={1} style={[styles.subtitle, { color: p.textMuted }]}>
              {destination.subtitle}
            </Text>
          )}
        </View>
        <Pressable onPress={onFavorite} hitSlop={12} accessibilityLabel={isFavorite ? 'Déjà en favori' : 'Ajouter aux favoris'}>
          <MaterialCommunityIcons name={isFavorite ? 'star' : 'star-outline'} size={30} color={isFavorite ? p.warning : p.textMuted} />
        </Pressable>
        <Pressable onPress={onClose} hitSlop={12} accessibilityLabel="Fermer l’itinéraire" style={{ marginLeft: 14 }}>
          <MaterialCommunityIcons name="close" size={30} color={p.textMuted} />
        </Pressable>
      </View>

      {loading && (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={p.primary} />
          <Text style={{ color: p.textMuted, marginTop: 8 }}>Calcul avec le trafic en temps réel…</Text>
        </View>
      )}

      {!loading && error && (
        <View style={styles.center}>
          <Text style={[styles.error, { color: p.danger }]}>{error}</Text>
          <Pressable onPress={onRetry} style={[styles.retry, { borderColor: p.primary }]}>
            <Text style={{ color: p.primary, fontWeight: '700' }}>Réessayer</Text>
          </Pressable>
        </View>
      )}

      {!loading && routes.length > 0 && (
        <>
          <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false}>
            {routes.map((r) => {
              const selected = r.id === selectedId;
              const delay = formatDelay(r.delayS);
              const slower = fastest && r.id !== fastest.id ? r.durationS - fastest.durationS : 0;
              return (
                <Pressable
                  key={r.id}
                  onPress={() => onSelect(r.id)}
                  style={[styles.card, { backgroundColor: selected ? p.surfaceAlt : 'transparent', borderColor: selected ? p.primary : p.border }]}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`${r.label}, ${formatDuration(r.durationS)}, ${formatDistance(r.lengthM)}`}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.label, { color: selected ? p.primary : p.textMuted }]}>{r.label}</Text>
                    <View style={styles.row}>
                      <Text style={[styles.duration, { color: p.text }]}>{formatDuration(r.durationS)}</Text>
                      {delay && (
                        <View style={[styles.badge, { backgroundColor: r.delayS > 600 ? p.danger : p.warning }]}>
                          <Text style={styles.badgeText}>{delay} trafic</Text>
                        </View>
                      )}
                    </View>
                    <Text style={[styles.meta, { color: p.textMuted }]}>
                      {formatDistance(r.lengthM)} · arrivée {formatClock(new Date(Date.now() + r.durationS * 1000))}
                      {slower >= 60 ? ` · +${formatDuration(slower)} vs le plus rapide` : ''}
                    </Text>
                  </View>
                  {selected && <MaterialCommunityIcons name="check-circle" size={26} color={p.primary} />}
                </Pressable>
              );
            })}
          </ScrollView>
          <Pressable
            onPress={onStart}
            style={({ pressed }) => [styles.start, { backgroundColor: p.primary, opacity: pressed ? 0.85 : 1 }]}
            accessibilityRole="button"
            accessibilityLabel="Démarrer la navigation"
          >
            <MaterialCommunityIcons name="navigation-variant" size={28} color={p.primaryText} />
            <Text style={[styles.startText, { color: p.primaryText }]}>Démarrer</Text>
          </Pressable>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  title: { fontSize: 21, fontWeight: '700' },
  subtitle: { fontSize: 14, marginTop: 2 },
  center: { alignItems: 'center', paddingVertical: 24, gap: 12 },
  error: { fontSize: 15, textAlign: 'center', fontWeight: '600' },
  retry: { borderWidth: 2, borderRadius: 14, paddingVertical: 10, paddingHorizontal: 20 },
  card: { flexDirection: 'row', alignItems: 'center', borderWidth: 2, borderRadius: 18, padding: 14, marginBottom: 10 },
  label: { fontSize: 13, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 2 },
  duration: { fontSize: 28, fontWeight: '800' },
  badge: { borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3 },
  badgeText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  meta: { fontSize: 14, marginTop: 2 },
  start: { height: 64, borderRadius: 32, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, marginVertical: 10 },
  startText: { fontSize: 21, fontWeight: '800' },
});
