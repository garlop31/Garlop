/** Réglages : clé, thème, voix, trafic, estimation du quota HERE, favoris, historique. */
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useState, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { DataSection } from '../components/DataSection';
import { useDialog } from '../providers/DialogProvider';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FavoriteNameModal } from '../components/FavoriteNameModal';
import { maskedKey } from '../config/apiKey';
import type { ThemeMode } from '../config/theme';
import { useQuota } from '../hooks/useQuota';
import { useFavorites, type Favorite } from '../providers/FavoritesProvider';
import { useKeyStatus } from '../providers/KeyStatusProvider';
import { usePalette, useSettings } from '../providers/SettingsProvider';
import { useToast } from '../providers/ToastProvider';
import { clearAllCaches } from '../services/cache/cache';
import { quota, SERVICE_LABELS, type HereService } from '../services/storage/quotaService';
import { formatNumber } from '../utils/format';

export function SettingsScreen({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { settings, update } = useSettings();
  const { status, recheck, source, saveKey, forgetKey } = useKeyStatus();
  const { confirm } = useDialog();
  const [newKey, setNewKey] = useState('');
  const [keyBusy, setKeyBusy] = useState(false);
  const { favorites, removeFavorite, renameFavorite, clearHistory, history } = useFavorites();
  const q = useQuota();
  const [renaming, setRenaming] = useState<Favorite | null>(null);

  const keyLabel =
    status.state === 'ok'
      ? { text: 'Valide', color: p.success }
      : status.state === 'checking'
        ? { text: 'Vérification…', color: p.textMuted }
        : status.state === 'unverified'
          ? { text: 'Non vérifiée (réseau)', color: p.warning }
          : { text: status.state === 'missing' ? 'Absente' : 'Invalide', color: p.danger };

  const barColor = q.projectedPercent > 90 ? p.danger : q.projectedPercent > 60 ? p.warning : p.success;
  const services = (Object.keys(SERVICE_LABELS) as HereService[]).filter((s) => (q.counts[s] ?? 0) > 0);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={[styles.root, { backgroundColor: p.bg, paddingTop: insets.top }]}>
        <View style={styles.header}>
          <Text style={[styles.h1, { color: p.text }]}>Réglages</Text>
          <Pressable onPress={onClose} hitSlop={14} accessibilityLabel="Fermer les réglages">
            <MaterialCommunityIcons name="close" size={30} color={p.text} />
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={{ padding: 16, gap: 18, paddingBottom: insets.bottom + 40 }}>
          <Section title="Clé API HERE">
            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.label, { color: p.text }]}>{maskedKey()}</Text>
                <Text style={[styles.hint, { color: keyLabel.color }]}>{keyLabel.text}</Text>
                {(status.state === 'invalid' || status.state === 'unverified') && (
                  <Text style={[styles.hint, { color: p.textMuted }]}>{status.message}</Text>
                )}
              </View>
              <Pressable onPress={() => void recheck()} style={[styles.smallBtn, { backgroundColor: p.surfaceAlt }]}>
                <Text style={{ color: p.primary, fontWeight: '700' }}>Vérifier</Text>
              </Pressable>
            </View>
            <Text style={[styles.hint, { color: p.textMuted }]}>
              {source === 'device' ? 'Clé enregistrée sur cet appareil.' : source === 'env' ? 'Clé lue dans le fichier .env.' : ''}
            </Text>
            <View style={styles.row}>
              <TextInput
                value={newKey}
                onChangeText={setNewKey}
                placeholder="Remplacer par une autre clé"
                placeholderTextColor={p.textMuted}
                autoCapitalize="none"
                autoCorrect={false}
                secureTextEntry
                style={[styles.input, { color: p.text, borderColor: p.border, backgroundColor: p.surfaceAlt }]}
              />
              <Pressable
                disabled={!newKey.trim() || keyBusy}
                onPress={async () => {
                  setKeyBusy(true);
                  const err = await saveKey(newKey);
                  setKeyBusy(false);
                  if (err) toast(err, 'error');
                  else {
                    setNewKey('');
                    toast('Clé enregistrée', 'success');
                  }
                }}
                style={[styles.smallBtn, { backgroundColor: p.primary, opacity: newKey.trim() ? 1 : 0.5 }]}
              >
                <Text style={{ color: p.primaryText, fontWeight: '700' }}>{keyBusy ? '…' : 'OK'}</Text>
              </Pressable>
            </View>
            {source === 'device' && (
              <Pressable
                onPress={async () => {
                  if (await confirm('Oublier la clé ?', 'Il faudra la saisir à nouveau pour utiliser l’app.', 'Oublier', true)) await forgetKey();
                }}
              >
                <Text style={{ color: p.danger, fontWeight: '700' }}>Oublier la clé de cet appareil</Text>
              </Pressable>
            )}
          </Section>

          <Section title="Mes données">
            <DataSection />
          </Section>

          <Section title="Affichage">
            <View style={styles.segment}>
              {(['auto', 'day', 'night'] as ThemeMode[]).map((t) => (
                <Pressable
                  key={t}
                  onPress={() => update({ theme: t })}
                  style={[styles.segBtn, { backgroundColor: settings.theme === t ? p.primary : p.surfaceAlt }]}
                >
                  <Text style={{ color: settings.theme === t ? p.primaryText : p.text, fontWeight: '700' }}>
                    {t === 'auto' ? 'Auto' : t === 'day' ? 'Jour' : 'Nuit'}
                  </Text>
                </Pressable>
              ))}
            </View>
          </Section>

          <Section title="Navigation">
            <Toggle label="Instructions vocales" value={settings.voice} onChange={(v) => update({ voice: v })} />
            <Toggle label="Alertes incidents" hint="Annonce les accidents et travaux sur le trajet" value={settings.incidentAlerts} onChange={(v) => update({ incidentAlerts: v })} />
            <Toggle
              label="Basculer automatiquement"
              hint="Prend un trajet plus rapide dès qu’il apparaît (sinon, il est proposé)"
              value={settings.autoReroute}
              onChange={(v) => update({ autoReroute: v })}
            />
          </Section>

          <Section title="Trafic">
            <Toggle label="Fluidité des routes" hint="Vert / orange / rouge, à partir du zoom 12" value={settings.showFlow} onChange={(v) => update({ showFlow: v })} />
            <Toggle label="Incidents sur la carte" value={settings.showIncidents} onChange={(v) => update({ showIncidents: v })} />
          </Section>

          <Section title={`Consommation HERE — ${q.month}`}>
            <Text style={[styles.big, { color: p.text }]}>
              {formatNumber(q.total)} <Text style={{ fontSize: 15, color: p.textMuted }}>/ {formatNumber(q.limit)} transactions</Text>
            </Text>
            <View style={[styles.bar, { backgroundColor: p.surfaceAlt }]}>
              <View style={{ width: `${Math.min(100, q.percent)}%`, backgroundColor: barColor, height: '100%', borderRadius: 6 }} />
            </View>
            <Text style={[styles.hint, { color: p.textMuted }]}>
              Projection fin de mois : ~{formatNumber(q.projected)} ({q.projectedPercent.toFixed(1)} %) · {formatNumber(q.cacheHits)} requêtes évitées
              grâce au cache
            </Text>
            {services.map((s) => (
              <View key={s} style={styles.qRow}>
                <Text style={{ color: p.text, flex: 1 }}>{SERVICE_LABELS[s]}</Text>
                <Text style={{ color: p.textMuted, fontWeight: '700' }}>{formatNumber(q.counts[s] ?? 0)}</Text>
              </View>
            ))}
            <Text style={[styles.hint, { color: p.textMuted, marginTop: 6 }]}>
              Estimation locale à cet appareil. La référence est le tableau de bord HERE (platform.here.com › Usage), qui peut compter les
              tuiles différemment.
            </Text>
            <View style={[styles.row, { gap: 10 }]}>
              <Pressable
                onPress={async () => {
                  await clearAllCaches();
                  toast('Cache vidé', 'success');
                }}
                style={[styles.smallBtn, { backgroundColor: p.surfaceAlt, flex: 1 }]}
              >
                <Text style={{ color: p.primary, fontWeight: '700' }}>Vider le cache</Text>
              </Pressable>
              <Pressable
                onPress={async () => {
                  if (await confirm('Remettre le compteur à zéro ?', undefined, 'Remettre à zéro', true)) await quota.reset();
                }}
                style={[styles.smallBtn, { backgroundColor: p.surfaceAlt, flex: 1 }]}
              >
                <Text style={{ color: p.danger, fontWeight: '700' }}>Réinitialiser</Text>
              </Pressable>
            </View>
          </Section>

          <Section title="Favoris">
            {favorites.length === 0 && <Text style={[styles.hint, { color: p.textMuted }]}>Aucun favori. Touche l’étoile d’une destination pour l’ajouter.</Text>}
            {favorites.map((f) => (
              <View key={f.id} style={styles.row}>
                <MaterialCommunityIcons name={f.kind === 'home' ? 'home-variant' : f.kind === 'work' ? 'briefcase' : 'star'} size={22} color={p.primary} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.label, { color: p.text }]}>{f.name}</Text>
                  <Text numberOfLines={1} style={[styles.hint, { color: p.textMuted }]}>
                    {f.place.title}
                  </Text>
                </View>
                <Pressable onPress={() => setRenaming(f)} hitSlop={10} accessibilityLabel={`Renommer ${f.name}`}>
                  <MaterialCommunityIcons name="pencil-outline" size={24} color={p.textMuted} />
                </Pressable>
                <Pressable onPress={() => removeFavorite(f.id)} hitSlop={10} accessibilityLabel={`Supprimer ${f.name}`}>
                  <MaterialCommunityIcons name="delete-outline" size={24} color={p.danger} />
                </Pressable>
              </View>
            ))}
          </Section>

          <Section title="Historique">
            <View style={styles.row}>
              <Text style={[styles.label, { color: p.text, flex: 1 }]}>{history.length} destination(s) récente(s)</Text>
              <Pressable
                onPress={async () => {
                  if (await confirm('Effacer l’historique ?', undefined, 'Effacer', true)) clearHistory();
                }}
                style={[styles.smallBtn, { backgroundColor: p.surfaceAlt }]}>
                <Text style={{ color: p.danger, fontWeight: '700' }}>Effacer</Text>
              </Pressable>
            </View>
          </Section>

          <Text style={[styles.hint, { color: p.textMuted, textAlign: 'center' }]}>Cartes, recherche, itinéraires et trafic © HERE</Text>
        </ScrollView>
      </View>
      <FavoriteNameModal
        visible={!!renaming}
        nameOnly
        title="Renommer le favori"
        initialName={renaming?.name ?? ''}
        onCancel={() => setRenaming(null)}
        onSave={(name) => {
          if (renaming) renameFavorite(renaming.id, name);
          setRenaming(null);
        }}
      />
    </Modal>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const p = usePalette();
  return (
    <View style={{ gap: 4 }}>
      <Text style={[styles.section, { color: p.textMuted }]}>{title}</Text>
      <View style={[styles.card, { backgroundColor: p.surface }]}>{children}</View>
    </View>
  );
}

function Toggle({ label, hint, value, onChange }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void }) {
  const p = usePalette();
  return (
    <View style={styles.row}>
      <View style={{ flex: 1 }}>
        <Text style={[styles.label, { color: p.text }]}>{label}</Text>
        {!!hint && <Text style={[styles.hint, { color: p.textMuted }]}>{hint}</Text>}
      </View>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: p.primary, false: p.border }} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingVertical: 12 },
  h1: { fontSize: 28, fontWeight: '800' },
  section: { fontSize: 13, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.8, marginLeft: 6 },
  card: { borderRadius: 18, padding: 14, gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  label: { fontSize: 16, fontWeight: '600' },
  hint: { fontSize: 13, marginTop: 2, lineHeight: 18 },
  smallBtn: { borderRadius: 12, paddingVertical: 10, paddingHorizontal: 14, alignItems: 'center' },
  segment: { flexDirection: 'row', gap: 8 },
  segBtn: { flex: 1, alignItems: 'center', paddingVertical: 12, borderRadius: 12 },
  big: { fontSize: 26, fontWeight: '800' },
  bar: { height: 12, borderRadius: 6, overflow: 'hidden' },
  qRow: { flexDirection: 'row', paddingVertical: 4 },
  input: { flex: 1, borderWidth: 1, borderRadius: 12, height: 46, paddingHorizontal: 12, fontSize: 15 },
});
