/**
 * Copie la version web construite (dist-web/) dans le dossier ../gps du dépôt,
 * servi par GitHub Pages à l'adresse https://garlop31.github.io/Garlop/gps/.
 * Vérifie au passage qu'aucune clé API ne se retrouve dans les fichiers publiés.
 */
const fs = require('fs');
const path = require('path');

const src = path.join(__dirname, '..', 'dist-web');
const dest = path.join(__dirname, '..', '..', 'gps');

if (!fs.existsSync(path.join(src, 'index.html'))) {
  console.error('dist-web/index.html introuvable : lance d’abord « npm run build:web ».');
  process.exit(1);
}

// Garde-fou : la clé locale (.env) ne doit jamais partir sur le site public
const envFile = path.join(__dirname, '..', '.env');
const localKey = fs.existsSync(envFile)
  ? (fs.readFileSync(envFile, 'utf8').match(/^EXPO_PUBLIC_HERE_API_KEY=(.+)$/m)?.[1] || '').trim()
  : '';
function walk(dir, out = []) {
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    if (fs.statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}
const files = walk(src);
if (localKey) {
  for (const f of files.filter((f) => /\.(js|html|json)$/.test(f))) {
    if (fs.readFileSync(f, 'utf8').includes(localKey)) {
      console.error(`ARRÊT : la clé API du .env est présente dans ${f}. Rien n’a été publié.`);
      process.exit(1);
    }
  }
}

// Numéro de version du service worker (renouvelle le cache à chaque publication)
const swPath = path.join(src, 'sw.js');
const build = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 12);
fs.writeFileSync(swPath, fs.readFileSync(swPath, 'utf8').replace('__BUILD__', build));

fs.rmSync(dest, { recursive: true, force: true });
fs.cpSync(src, dest, { recursive: true });
console.log(`Version web publiée dans ${path.relative(process.cwd(), dest)} (build ${build}, ${files.length} fichiers).`);
