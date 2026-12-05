/**
 * Décodeur du format « Flexible Polyline » renvoyé par HERE Routing v8.
 * Spécification : https://github.com/heremaps/flexible-polyline
 * Les décalages de bits sont faits par multiplication (les opérateurs << de JS
 * travaillent sur 32 bits, insuffisant pour de grandes valeurs).
 */
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const DECODING: Record<string, number> = {};
for (let i = 0; i < ALPHABET.length; i++) DECODING[ALPHABET[i]] = i;

function decodeUnsignedValues(encoded: string): number[] {
  const out: number[] = [];
  let result = 0;
  let shift = 0;
  for (const ch of encoded) {
    const value = DECODING[ch];
    if (value === undefined) throw new Error(`Polyline invalide : caractère « ${ch} »`);
    result += (value & 0x1f) * 2 ** shift;
    if ((value & 0x20) === 0) {
      out.push(result);
      result = 0;
      shift = 0;
    } else {
      shift += 5;
    }
  }
  if (shift > 0) throw new Error('Polyline invalide : fin inattendue');
  return out;
}

function toSigned(n: number): number {
  // n impair → négatif : -(n+1)/2 ; n pair → n/2
  return n % 2 === 1 ? -(n + 1) / 2 : n / 2;
}

/** Renvoie la liste des points [lng, lat] (ordre GeoJSON). */
export function decodeFlexiblePolyline(encoded: string): [number, number][] {
  const values = decodeUnsignedValues(encoded);
  if (values.length < 2) return [];
  const version = values[0];
  if (version !== 1) throw new Error(`Version de polyline non gérée : ${version}`);
  const header = values[1];
  const precision = header & 15;
  const thirdDim = (header >> 4) & 7;
  const factor = 10 ** precision;
  const stride = thirdDim ? 3 : 2;

  const coords: [number, number][] = [];
  let lat = 0;
  let lng = 0;
  for (let i = 2; i + stride - 1 < values.length; i += stride) {
    lat += toSigned(values[i]);
    lng += toSigned(values[i + 1]);
    coords.push([lng / factor, lat / factor]);
  }
  return coords;
}
