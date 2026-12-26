// Sealed gift notes. The note is encrypted in the sender's browser with a key derived from the
// gift link's secret (the part after the #, which never reaches a server), so the chain stores
// only ciphertext and only someone holding the link can read it.
//   key  = HKDF-SHA256(link secret, salt "ownlet", info "ownlet-note-v1"), AES-256-GCM
//   note = "s1." + base64url(12-byte IV ‖ ciphertext ‖ 16-byte tag)
// The vault takes up to 280 bytes, so a sealed note holds up to 179 bytes of text.
export const SEALED_PREFIX = "s1.";
export const NOTE_MAX_BYTES = 179;
export const NOTE_MAX_CHARS = 160;

const enc = new TextEncoder();
const b64u = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));

async function noteKey(secret: Uint8Array): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", secret as BufferSource, "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: enc.encode("ownlet"), info: enc.encode("ownlet-note-v1") },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export const noteBytes = (s: string) => enc.encode(s).length;
export const isSealed = (note: string) => note.startsWith(SEALED_PREFIX);

/** Seal a note with the link secret. Empty notes stay empty. */
export async function sealNote(secret: Uint8Array, note: string): Promise<string> {
  const t = note.trim();
  if (!t) return "";
  if (noteBytes(t) > NOTE_MAX_BYTES) throw new Error(`The note is too long: keep it under ${NOTE_MAX_CHARS} characters.`);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await noteKey(secret), enc.encode(t)));
  const out = new Uint8Array(12 + ct.length);
  out.set(iv);
  out.set(ct, 12);
  return SEALED_PREFIX + b64u(out);
}

/** Open a note with the link secret. Plain notes (gifts made before sealing) pass through. */
export async function openNote(secret: Uint8Array, note: string): Promise<{ text: string; sealed: boolean; ok: boolean }> {
  if (!isSealed(note)) return { text: note, sealed: false, ok: true };
  try {
    const raw = unb64u(note.slice(SEALED_PREFIX.length));
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: raw.slice(0, 12) }, await noteKey(secret), raw.slice(12));
    return { text: new TextDecoder().decode(pt), sealed: true, ok: true };
  } catch {
    return { text: "", sealed: true, ok: false };
  }
}
