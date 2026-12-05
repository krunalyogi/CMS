"use client";

/**
 * Device-bound signing key for QR attendance.
 * An ECDSA P-256 key pair is generated in this browser with a NON-extractable private key and kept in IndexedDB.
 * The private key can sign but can never be read back, copied or exported; only the public half is shared.
 */
const DB = "gunivan-device-keys";
const STORE = "keys";
const ALGO = { name: "ECDSA", namedCurve: "P-256" } as const;
const SIGN = { name: "ECDSA", hash: "SHA-256" } as const;

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function readPair(id: string): Promise<CryptoKeyPair | undefined> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const r = db.transaction(STORE).objectStore(STORE).get(id);
    r.onsuccess = () => resolve(r.result as CryptoKeyPair | undefined);
    r.onerror = () => reject(r.error);
  });
}
async function writePair(id: string, pair: CryptoKeyPair | null) {
  const db = await open();
  return new Promise<void>((resolve, reject) => {
    const t = db.transaction(STORE, "readwrite");
    if (pair) t.objectStore(STORE).put(pair, id);
    else t.objectStore(STORE).delete(id);
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error);
  });
}

export const deviceKeySupported = () => typeof indexedDB !== "undefined" && typeof crypto !== "undefined" && !!crypto.subtle;

export async function hasDeviceKey(studentId: string) {
  if (!deviceKeySupported()) return false;
  return !!(await readPair(studentId));
}
/** Creates the key pair on first use and returns the public key for registration. */
export async function createDeviceKey(studentId: string): Promise<JsonWebKey> {
  const pair = await crypto.subtle.generateKey(ALGO, false, ["sign", "verify"]);
  await writePair(studentId, pair);
  return crypto.subtle.exportKey("jwk", pair.publicKey);
}
export async function removeDeviceKey(studentId: string) {
  await writePair(studentId, null);
}

const b64 = (buf: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

export async function signWithDeviceKey(studentId: string, data: string): Promise<string> {
  const pair = await readPair(studentId);
  if (!pair) throw new Error("This browser has no registered device key.");
  return b64(await crypto.subtle.sign(SIGN, pair.privateKey, new TextEncoder().encode(data)));
}
export async function verifyDeviceSignature(jwk: JsonWebKey, data: string, signature: string): Promise<boolean> {
  try {
    const key = await crypto.subtle.importKey("jwk", jwk, ALGO, false, ["verify"]);
    return await crypto.subtle.verify(SIGN, key, unb64(signature), new TextEncoder().encode(data));
  } catch {
    return false;
  }
}
