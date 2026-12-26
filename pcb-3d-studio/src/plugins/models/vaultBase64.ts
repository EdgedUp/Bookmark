const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const BASE64_LUT = new Int16Array(128).fill(-1);
for (let i = 0; i < BASE64_ALPHABET.length; i++) BASE64_LUT[BASE64_ALPHABET.charCodeAt(i)] = i;
BASE64_LUT[61] = 0; // '='

export function bytesToBase64(bytes: ArrayBuffer | Uint8Array): string {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (typeof btoa === 'function') {
    let bin = '';
    const CHUNK = 32768;
    for (let i = 0; i < view.length; i += CHUNK) {
      bin += String.fromCharCode(...view.subarray(i, i + CHUNK));
    }
    return btoa(bin);
  }
  const chunks: string[] = [];
  let out = '';
  for (let i = 0; i < view.length; i += 3) {
    const a = view[i];
    const b = i + 1 < view.length ? view[i + 1] : 0;
    const c = i + 2 < view.length ? view[i + 2] : 0;
    out += BASE64_ALPHABET[a >> 2]
      + BASE64_ALPHABET[((a & 3) << 4) | (b >> 4)]
      + (i + 1 < view.length ? BASE64_ALPHABET[((b & 15) << 2) | (c >> 6)] : '=')
      + (i + 2 < view.length ? BASE64_ALPHABET[c & 63] : '=');
    if (out.length >= 16384) { chunks.push(out); out = ''; }
  }
  if (out) chunks.push(out);
  return chunks.join('');
}

export function isValidBase64(text: string): boolean {
  return typeof text === 'string' && text.length % 4 === 0 && /^[A-Za-z0-9+/]*={0,2}$/.test(text);
}

export function base64ToBytes(text: string): Uint8Array {
  if (!isValidBase64(text)) throw new Error('Invalid base64 data in vault bundle.');
  if (typeof atob === 'function') {
    const bin = atob(text);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  const padding = text.endsWith('==') ? 2 : text.endsWith('=') ? 1 : 0;
  const out = new Uint8Array((text.length / 4) * 3 - padding);
  let offset = 0;
  for (let i = 0; i < text.length; i += 4) {
    const v0 = BASE64_LUT[text.charCodeAt(i)];
    const v1 = BASE64_LUT[text.charCodeAt(i + 1)];
    const v2 = BASE64_LUT[text.charCodeAt(i + 2)];
    const v3 = BASE64_LUT[text.charCodeAt(i + 3)];
    const triple = (v0 << 18) | (v1 << 12) | (v2 << 6) | v3;
    if (offset < out.length) out[offset++] = (triple >> 16) & 255;
    if (offset < out.length) out[offset++] = (triple >> 8) & 255;
    if (offset < out.length) out[offset++] = triple & 255;
  }
  return out;
}

export function base64EncodedSize(byteLength: number): number {
  return byteLength <= 0 ? 0 : 4 * Math.ceil(byteLength / 3);
}
