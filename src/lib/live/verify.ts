import { webcrypto } from "node:crypto";

const unb64 = (s: string) => Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/"), "base64");

/** Checks an ECDSA P-256 signature made by a phone's non-extractable device key. */
export async function verifySignature(jwk: JsonWebKey, text: string, sig: string) {
  try {
    const key = await webcrypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    return await webcrypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, key, unb64(sig), new TextEncoder().encode(text));
  } catch {
    return false;
  }
}
