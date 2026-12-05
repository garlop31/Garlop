/** Réglages › Mes données : état de la protection, export et import de sauvegarde. */
import { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useFavorites } from '../providers/FavoritesProvider';
import { useKeyStatus } from '../providers/KeyStatusProvider';
import { usePalette, useSettings } from '../providers/SettingsProvider';
import { useToast } from '../providers/ToastProvider';
import { backupFileName, buildBackup, getLastExport, markExported, parseBackup } from '../services/storage/backup';
import { canPickFile, exportFile, pickFile } from '../services/storage/backupFile';
import { getStorageStatus, onStorageStatus } from '../services/storage/storageStatus';

const DAY = 86_400_000;
const ago = (ms: number) => {
  if (!ms) return 'jamais';
  const d = Math.floor((Date.now() - ms) / DAY);
  return d <= 0 ? 'aujourd’hui' : d === 1 ? 'hier' : `il y a ${d} jours`;
};

export function DataSection() {
  const p = usePalette();
  const toast = useToast();
  const { favorites, history, importData } = useFavorites();
  const { update } = useSettings();
  const { saveKey, source } = useKeyStatus();
  const [st, setSt] = useState(getStorageStatus);
  const [lastExport, setLastExport] = useState(0);
  const [includeKey, setIncludeKey] = useState(false);
  const [pasting, setPasting] = useState(false);
  const [pasted, setPasted] = useState('');

  useEffect(() => onStorageStatus(setSt), []);
  useEffect(() => {
    void getLastExport().then(setLastExport);
  }, []);

  const hasData = favorites.length + history.length > 0;
  const stale = hasData && (!lastExport || Date.now() - lastExport > 30 * DAY);

  const doExport = async () => {
    try {
      const res = await exportFile(await buildBackup(includeKey), backupFileName());
      if (res === 'cancelled') return;
      await markExported();
      setLastExport(Date.now());
      toast(res === 'shared' ? 'Sauvegarde prête : choisis « Enregistrer dans Fichiers »' : 'Sauvegarde téléchargée', 'success');
    } catch (e) {
      toast(`Export impossible : ${e instanceof Error ? e.message : String(e)}`, 'error');
    }
  };

  const restore = async (text: string) => {
    try {
      const b = parseBackup(text);
      const added = importData(b.favorites, b.history);
      if (Object.keys(b.settings).length) update(b.settings);
      if (b.apiKey && source !== 'device') await saveKey(b.apiKey);
      toast(`Restauré : ${added.favorites} favori(s), ${added.history} récent(s) ajoutés`, 'success');
      setPasting(false);
      setPasted('');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Import impossible', 'error');
    }
  };

  const onPick = async () => {
    const text = await pickFile();
    if (text) await restore(text);
  };

  const line = (label: string, value: string, color = p.textMuted) => (
    <Text style={[styles.hint, { color: p.textMuted }]}>
      {label} <Text style={{ color, fontWeight: '700' }}>{value}</Text>
    </Text>
  );

  return (
    <View style={{ gap: 10 }}>
      <Text style={[styles.label, { color: p.text }]}>
        {favorites.length} favori(s), {history.length} destination(s) récente(s)
      </Text>
      {Platform.OS === 'web' && (
        <>
          {line('Stockage protégé :', st.persisted === true ? 'oui' : st.persisted === false ? 'non (le navigateur peut l’effacer)' : 'inconnu', st.persisted ? p.success : p.textMuted)}
          {line('Copie de secours :', st.backupCopyOk === false ? 'indisponible' : 'active', st.backupCopyOk === false ? p.danger : p.success)}
        </>
      )}
      {line('Dernier enregistrement :', st.lastSave ? new Date(st.lastSave).toLocaleTimeString('fr-FR') : '—')}
      {line('Dernière sauvegarde exportée :', ago(lastExport), stale ? p.danger : p.textMuted)}
      {!!st.lastError && <Text style={[styles.hint, { color: p.danger }]}>{st.lastError}</Text>}
      {stale && (
        <Text style={[styles.hint, { color: p.danger }]}>
          Pense à exporter une sauvegarde : c’est la seule protection si le navigateur efface ses données.
        </Text>
      )}

      <View style={styles.buttons}>
        <Pressable onPress={doExport} style={[styles.btn, { backgroundColor: p.primary }]}>
          <Text style={{ color: p.primaryText, fontWeight: '700' }}>Exporter</Text>
        </Pressable>
        {canPickFile && (
          <Pressable onPress={onPick} style={[styles.btn, { backgroundColor: p.surfaceAlt }]}>
            <Text style={{ color: p.primary, fontWeight: '700' }}>Importer un fichier</Text>
          </Pressable>
        )}
        <Pressable onPress={() => setPasting((v) => !v)} style={[styles.btn, { backgroundColor: p.surfaceAlt }]}>
          <Text style={{ color: p.primary, fontWeight: '700' }}>Coller</Text>
        </Pressable>
      </View>

      {pasting && (
        <View style={{ gap: 8 }}>
          <TextInput
            value={pasted}
            onChangeText={setPasted}
            multiline
            placeholder="Colle ici le texte de la sauvegarde"
            placeholderTextColor={p.textMuted}
            style={[styles.paste, { color: p.text, borderColor: p.border, backgroundColor: p.surfaceAlt }]}
          />
          <Pressable
            disabled={!pasted.trim()}
            onPress={() => void restore(pasted)}
            style={[styles.btn, { backgroundColor: p.primary, opacity: pasted.trim() ? 1 : 0.5 }]}
          >
            <Text style={{ color: p.primaryText, fontWeight: '700' }}>Restaurer</Text>
          </Pressable>
        </View>
      )}

      <View style={styles.row}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.label, { color: p.text }]}>Inclure la clé API</Text>
          <Text style={[styles.hint, { color: p.textMuted }]}>Désactivé par défaut : un fichier qui circule ne doit pas contenir ta clé.</Text>
        </View>
        <Switch value={includeKey} onValueChange={setIncludeKey} trackColor={{ true: p.primary, false: p.border }} />
      </View>

      <Text style={[styles.hint, { color: p.textMuted }]}>
        L’import ajoute les favoris et récents de la sauvegarde sans supprimer les tiens (Maison et Boulot actuels sont
        conservés).
        {Platform.OS === 'web'
          ? ' Pour éviter les pertes : DuckDuckGo → menu « … » → « Protéger le site » ; Safari → ajoute l’app à l’écran d’accueil et ouvre-la depuis l’icône.'
          : ''}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 16, fontWeight: '600' },
  hint: { fontSize: 13, lineHeight: 18 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  btn: { borderRadius: 12, paddingVertical: 12, paddingHorizontal: 16, alignItems: 'center' },
  paste: { borderWidth: 1, borderRadius: 12, minHeight: 100, padding: 10, fontSize: 13, textAlignVertical: 'top' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
});
