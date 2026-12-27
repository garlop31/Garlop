/**
 * Lecture des étiquettes d'un fichier audio (titre, artiste, album, pochette, durée), sans dépendance.
 *  - MP4 / M4A (achats iTunes) : atomes moov › udta › meta › ilst
 *  - MP3 : ID3v2.2, 2.3 et 2.4
 * Repère aussi les anciens achats iTunes protégés (.m4p, « drms »), illisibles hors d'Apple Musique.
 */
const latin = (v, o, n) => { let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(v.getUint8(o + i)); return s; };
const clean = (s) => s.replace(/\0+$/, '').trim();

/* ------------------------------------------------------------------ MP4 */

function* boxes(v, from, to) {
  let o = from;
  while (o + 8 <= to) {
    let size = v.getUint32(o);
    const type = latin(v, o + 4, 4);
    let head = 8;
    if (size === 1 && o + 16 <= to) { size = v.getUint32(o + 8) * 2 ** 32 + v.getUint32(o + 12); head = 16; }
    if (size === 0) size = to - o;
    if (size < head || o + size > to) return;
    yield { type, start: o + head, end: o + size };
    o += size;
  }
}
const find = (v, box, type, skip = 0) => {
  if (!box) return null;
  for (const b of boxes(v, box.start + skip, box.end)) if (b.type === type) return b;
  return null;
};

function readMP4(v) {
  const out = {};
  const moov = find(v, { start: 0, end: v.byteLength }, 'moov');
  if (!moov) return out;
  const mvhd = find(v, moov, 'mvhd');
  if (mvhd) {
    const v1 = v.getUint8(mvhd.start) === 1;
    const ts = v.getUint32(mvhd.start + (v1 ? 20 : 12));
    const d = v1 ? v.getUint32(mvhd.start + 24) * 2 ** 32 + v.getUint32(mvhd.start + 28) : v.getUint32(mvhd.start + 16);
    if (ts) out.duration = d / ts;
  }
  for (const trak of boxes(v, moov.start, moov.end)) {
    if (trak.type !== 'trak') continue;
    const stbl = find(v, find(v, find(v, trak, 'mdia'), 'minf'), 'stbl');
    const stsd = find(v, stbl, 'stsd');
    if (stsd && stsd.end - stsd.start >= 16 && ['drms', 'drmi'].includes(latin(v, stsd.start + 12, 4))) out.protected = true;
  }
  const ilst = find(v, find(v, find(v, moov, 'udta'), 'meta'), 'ilst', 0) // certains fichiers omettent les 4 octets
    || find(v, { ...(find(v, find(v, moov, 'udta'), 'meta') || { start: 0, end: 0 }), start: (find(v, find(v, moov, 'udta'), 'meta')?.start || 0) + 4 }, 'ilst');
  if (!ilst) return out;
  const names = { '\u00a9nam': 'title', '\u00a9ART': 'artist', '\u00a9alb': 'album', aART: 'albumArtist' };
  for (const item of boxes(v, ilst.start, ilst.end)) {
    const data = find(v, item, 'data');
    if (!data) continue;
    const bytes = new Uint8Array(v.buffer, v.byteOffset + data.start + 8, Math.max(0, data.end - data.start - 8));
    if (names[item.type]) out[names[item.type]] = clean(new TextDecoder().decode(bytes));
    else if (item.type === 'covr' && !out.cover && bytes.length) {
      out.cover = { type: v.getUint32(data.start) === 14 ? 'image/png' : 'image/jpeg', data: bytes.slice().buffer };
    }
  }
  if (!out.artist && out.albumArtist) out.artist = out.albumArtist;
  delete out.albumArtist;
  return out;
}

/* ------------------------------------------------------------------ ID3v2 */

function readID3(v) {
  const out = {};
  const ver = v.getUint8(3);
  const syncsafe = (o) => (v.getUint8(o) << 21) | (v.getUint8(o + 1) << 14) | (v.getUint8(o + 2) << 7) | v.getUint8(o + 3);
  const end = Math.min(v.byteLength, 10 + syncsafe(6));
  let o = 10;
  if (ver >= 3 && v.getUint8(5) & 0x40) o += ver === 4 ? syncsafe(10) : v.getUint32(10) + 4; // en-tête étendu
  const v2 = ver === 2;
  const head = v2 ? 6 : 10;
  const enc = ['windows-1252', 'utf-16', 'utf-16be', 'utf-8'];
  const names = { TIT2: 'title', TT2: 'title', TPE1: 'artist', TP1: 'artist', TALB: 'album', TAL: 'album' };
  while (o + head < end) {
    const id = latin(v, o, v2 ? 3 : 4);
    if (!/^[A-Z0-9]+$/.test(id)) break;
    const size = v2 ? (v.getUint8(o + 3) << 16) | v.getUint16(o + 4) : ver === 4 ? syncsafe(o + 4) : v.getUint32(o + 4);
    const s = o + head;
    if (size <= 0 || s + size > end) break;
    const bytes = new Uint8Array(v.buffer, v.byteOffset + s, size);
    if (names[id]) {
      out[names[id]] = clean(new TextDecoder(enc[bytes[0]] || 'utf-8').decode(bytes.subarray(1)).split('\0')[0]);
    } else if ((id === 'APIC' || id === 'PIC') && !out.cover) {
      const wide = bytes[0] === 1 || bytes[0] === 2;
      let p = 1;
      let type = 'image/jpeg';
      if (v2) { type = latin(v, s + 1, 3) === 'PNG' ? 'image/png' : type; p = 4; } else {
        const z = bytes.indexOf(0, 1);
        type = latin(v, s + 1, z - 1) || type;
        p = z + 1;
      }
      p += 1; // type d'image
      if (wide) { while (p + 1 < size && (bytes[p] || bytes[p + 1])) p += 2; p += 2; } else { while (p < size && bytes[p]) p += 1; p += 1; }
      if (p < size) out.cover = { type: type.includes('/') ? type : 'image/jpeg', data: bytes.slice(p).buffer };
    }
    o = s + size;
  }
  return out;
}

/** « 03 Artiste - Titre.m4a » → { artist, title } quand le fichier n'a pas d'étiquette. */
export function fromFilename(name) {
  const base = name.replace(/\.[a-z0-9]{2,4}$/i, '').replace(/_/g, ' ').replace(/^\d{1,3}(-\d{1,3})?[\s.\-]+(?=\S)/, '').trim();
  const m = /^(.+?)\s+[-–—]\s+(.+)$/.exec(base);
  return m ? { artist: m[1], title: m[2] } : { artist: '', title: base || name };
}

export function readTags(buffer, name = '') {
  let tags = {};
  try {
    const v = new DataView(buffer);
    if (v.byteLength > 12 && latin(v, 4, 4) === 'ftyp') tags = readMP4(v);
    else if (v.byteLength > 10 && latin(v, 0, 3) === 'ID3') tags = readID3(v);
  } catch { /* étiquettes illisibles : on se rabat sur le nom du fichier */ }
  const guess = fromFilename(name);
  return {
    ...tags,
    title: tags.title || guess.title,
    artist: tags.artist || guess.artist || 'Artiste inconnu',
    protected: !!tags.protected || /\.m4p$/i.test(name),
  };
}
