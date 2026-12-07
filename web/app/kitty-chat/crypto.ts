// End-to-end encryption. The key comes from the shared secret word and is derived in the browser;
// the server only ever sees random-looking ciphertext and never the word.
const SALT = new TextEncoder().encode('kitty-chat:v1');

const toB64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export async function deriveKey(secret: string): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: SALT, iterations: 600_000, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function encrypt(key: CryptoKey, text: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12)); // a fresh iv for every message
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(text)));
  return { iv: toB64(iv), ct: toB64(ct) };
}

// Returns null when the key is wrong or the message was tampered with (AES-GCM authenticates).
export async function decrypt(key: CryptoKey, iv: string, ct: string): Promise<string | null> {
  try {
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(iv) as BufferSource }, key, fromB64(ct) as BufferSource);
    return new TextDecoder().decode(plain);
  } catch {
    return null;
  }
}
