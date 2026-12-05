/* Ancien service worker de Garlop GPS (portée /Garlop/gps/), remplacé par cet « interrupteur » :
 * l'app a déménagé sur https://garlop31.github.io/garlop-gps/. Les téléphones qui avaient l'ancienne
 * version installent ce fichier à la prochaine visite : il se désinscrit, puis recharge les onglets ouverts
 * pour qu'ils suivent la redirection. Il ne supprime aucune donnée (favoris, clé : localStorage / IndexedDB).
 */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    await self.registration.unregister();
    const tabs = await self.clients.matchAll({ type: 'window' });
    tabs.forEach((tab) => tab.navigate('https://garlop31.github.io/garlop-gps/').catch(() => {}));
  })());
});
