import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePalette } from '../providers/SettingsProvider';
import { INCIDENT_LABELS } from '../services/here/trafficService';
import type { TrafficIncident } from '../services/here/types';
import { INCIDENT_ICONS, incidentColor } from './incidentStyle';

const CRITICALITY: Record<TrafficIncident['criticality'], string> = {
  critical: 'Critique',
  major: 'Important',
  minor: 'Mineur',
  lowImpact: 'Faible impact',
};

function fmtDate(iso?: string) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleString('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

/** Fiche détaillée d'un incident (ouverte au toucher du pictogramme). */
export function IncidentCard({ incident, onClose }: { incident: TrafficIncident | null; onClose: () => void }) {
  const p = usePalette();
  const insets = useSafeAreaInsets();
  if (!incident) return null;
  const color = incidentColor(incident);
  const start = fmtDate(incident.start);
  const end = fmtDate(incident.end);
  return (
    <Modal transparent animationType="slide" visible onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Fermer" />
      <View style={[styles.card, { backgroundColor: p.surface, paddingBottom: insets.bottom + 20 }]}>
        <View style={styles.header}>
          <View style={[styles.icon, { backgroundColor: color }]}>
            <MaterialCommunityIcons name={INCIDENT_ICONS[incident.type]} size={28} color="#fff" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: p.text }]}>{INCIDENT_LABELS[incident.type]}</Text>
            <Text style={[styles.meta, { color }]}>
              {CRITICALITY[incident.criticality]}
              {incident.roadClosed ? ' · Route fermée' : ''}
            </Text>
          </View>
          <Pressable onPress={onClose} hitSlop={14} accessibilityLabel="Fermer">
            <MaterialCommunityIcons name="close" size={28} color={p.textMuted} />
          </Pressable>
        </View>
        <Text style={[styles.body, { color: p.text }]}>{incident.description ?? incident.summary}</Text>
        {(start || end) && (
          <Text style={[styles.meta, { color: p.textMuted }]}>
            {start ? `Depuis le ${start}` : ''}
            {end ? `${start ? ' · ' : ''}Fin prévue le ${end}` : ''}
          </Text>
        )}
        <Text style={[styles.source, { color: p.textMuted }]}>Source : HERE Traffic</Text>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  card: { borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: 20, gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  icon: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 22, fontWeight: '700' },
  meta: { fontSize: 14, fontWeight: '600', marginTop: 2 },
  body: { fontSize: 17, lineHeight: 24 },
  source: { fontSize: 12 },
});
