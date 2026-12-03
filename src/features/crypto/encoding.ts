/**
 * Small, dependency-free helpers: UTF-8, base64 and byte utilities.
 *
 * Written by hand on purpose: Hermes' TextEncoder/TextDecoder/Buffer support
 * varies between React Native versions, and these are not security-sensitive
 * primitives (the secret handling is all libsodium). Both directions are strict:
 * invalid input throws instead of being silently "repaired", because a repaired
 * string would no longer match what was encrypted.
 */
import { CryptoError } from './errors';

// ---------------------------------------------------------------- UTF-8

function utf8Length(input: string): number {
  let size = 0;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    if (c < 0x80) {
      size += 1;
    } else if (c < 0x800) {
      size += 2;
    } else if (c >= 0xd800 && c <= 0xdbff) {
      const next = input.charCodeAt(i + 1); // NaN past the end -> comparison fails
      if (!(next >= 0xdc00 && next <= 0xdfff)) {
        throw new CryptoError('INVALID_INPUT', 'Text contains an unpaired surrogate.');
      }
      i++;
      size += 4;
    } else if (c >= 0xdc00 && c <= 0xdfff) {
      throw new CryptoError('INVALID_INPUT', 'Text contains an unpaired surrogate.');
    } else {
      size += 3;
    }
  }
  return size;
}

export function utf8Encode(input: string): Uint8Array {
  const out = new Uint8Array(utf8Length(input)); // also validates
  let o = 0;
  for (let i = 0; i < input.length; i++) {
    let cp = input.charCodeAt(i);
    if (cp >= 0xd800 && cp <= 0xdbff) {
      cp = 0x10000 + ((cp - 0xd800) << 10) + (input.charCodeAt(i + 1) - 0xdc00);
      i++;
    }
    if (cp < 0x80) {
      out[o++] = cp;
    } else if (cp < 0x800) {
      out[o++] = 0xc0 | (cp >> 6);
      out[o++] = 0x80 | (cp & 0x3f);
    } else if (cp < 0x10000) {
      out[o++] = 0xe0 | (cp >> 12);
      out[o++] = 0x80 | ((cp >> 6) & 0x3f);
      out[o++] = 0x80 | (cp & 0x3f);
    } else {
      out[o++] = 0xf0 | (cp >> 18);
      out[o++] = 0x80 | ((cp >> 12) & 0x3f);
      out[o++] = 0x80 | ((cp >> 6) & 0x3f);
      out[o++] = 0x80 | (cp & 0x3f);
    }
  }
  return out;
}

function badUtf8(): never {
  throw new CryptoError(
    'INVALID_UTF8',
    'Decrypted data is not valid UTF-8 text. Use decryptToBytes() for binary data.',
  );
}

export function utf8Decode(bytes: Uint8Array): string {
  const parts: string[] = [];
  let units: number[] = [];
  let i = 0;
  const cont = (index: number): number => {
    const b = bytes[index];
    if (b === undefined || (b & 0xc0) !== 0x80) badUtf8();
    return b & 0x3f;
  };
  while (i < bytes.length) {
    const b = bytes[i++] as number;
    let cp: number;
    if (b < 0x80) {
      cp = b;
    } else if (b >= 0xc2 && b <= 0xdf) {
      cp = ((b & 0x1f) << 6) | cont(i++);
    } else if (b >= 0xe0 && b <= 0xef) {
      cp = ((b & 0x0f) << 12) | (cont(i) << 6) | cont(i + 1);
      i += 2;
      if (cp < 0x800 || (cp >= 0xd800 && cp <= 0xdfff)) badUtf8(); // overlong / surrogate
    } else if (b >= 0xf0 && b <= 0xf4) {
      cp = ((b & 0x07) << 18) | (cont(i) << 12) | (cont(i + 1) << 6) | cont(i + 2);
      i += 3;
      if (cp < 0x10000 || cp > 0x10ffff) badUtf8();
    } else {
      return badUtf8();
    }
    if (cp >= 0x10000) {
      cp -= 0x10000;
      units.push(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
    } else {
      units.push(cp);
    }
    if (units.length >= 8192) {
      parts.push(String.fromCharCode.apply(null, units));
      units = [];
    }
  }
  if (units.length > 0) parts.push(String.fromCharCode.apply(null, units));
  return parts.join('');
}

// --------------------------------------------------------------- base64
// Standard alphabet (RFC 4648 section 4) with '=' padding and no line breaks.

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const LOOKUP = new Int8Array(128).fill(-1);
for (let i = 0; i < ALPHABET.length; i++) LOOKUP[ALPHABET.charCodeAt(i)] = i;

export function base64Encode(bytes: Uint8Array): string {
  const parts: string[] = [];
  let chunk = '';
  let i = 0;
  for (; i + 2 < bytes.length; i += 3) {
    const n = ((bytes[i] as number) << 16) | ((bytes[i + 1] as number) << 8) | (bytes[i + 2] as number);
    chunk +=
      ALPHABET.charAt((n >> 18) & 63) + ALPHABET.charAt((n >> 12) & 63) + ALPHABET.charAt((n >> 6) & 63) + ALPHABET.charAt(n & 63);
    if (chunk.length >= 8192) {
      parts.push(chunk);
      chunk = '';
    }
  }
  const rest = bytes.length - i;
  if (rest === 1) {
    const n = (bytes[i] as number) << 16;
    chunk += ALPHABET.charAt((n >> 18) & 63) + ALPHABET.charAt((n >> 12) & 63) + '==';
  } else if (rest === 2) {
    const n = ((bytes[i] as number) << 16) | ((bytes[i + 1] as number) << 8);
    chunk += ALPHABET.charAt((n >> 18) & 63) + ALPHABET.charAt((n >> 12) & 63) + ALPHABET.charAt((n >> 6) & 63) + '=';
  }
  parts.push(chunk);
  return parts.join('');
}

export function base64Decode(text: string): Uint8Array {
  if (text.length === 0 || text.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(text)) {
    throw new CryptoError('INVALID_PAYLOAD', 'Payload is not valid base64.');
  }
  const pad = text.endsWith('==') ? 2 : text.endsWith('=') ? 1 : 0;
  const out = new Uint8Array((text.length / 4) * 3 - pad);
  let o = 0;
  for (let i = 0; i < text.length; i += 4) {
    const a = LOOKUP[text.charCodeAt(i)] as number;
    const b = LOOKUP[text.charCodeAt(i + 1)] as number;
    const c = text.charCodeAt(i + 2) === 61 ? 0 : (LOOKUP[text.charCodeAt(i + 2)] as number);
    const d = text.charCodeAt(i + 3) === 61 ? 0 : (LOOKUP[text.charCodeAt(i + 3)] as number);
    const n = (a << 18) | (b << 12) | (c << 6) | d;
    if (o < out.length) out[o++] = (n >> 16) & 255;
    if (o < out.length) out[o++] = (n >> 8) & 255;
    if (o < out.length) out[o++] = n & 255;
  }
  return out;
}

// ---------------------------------------------------------------- bytes

export function concatBytes(...arrays: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const a of arrays) total += a.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const a of arrays) {
    out.set(a, offset);
    offset += a.length;
  }
  return out;
}

export function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}
