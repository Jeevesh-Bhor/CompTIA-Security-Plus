// Verifies a Firebase Auth ID token (RS256 JWT) with nothing but WebCrypto.
// Docs: https://firebase.google.com/docs/auth/admin/verify-id-tokens

const JWKS_URL = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
let jwksCache = { keys: null, exp: 0 };

const b64urlToBytes = (s) => {
  s = s.replace(/-/g, "+").replace(/_/g, "/");
  s += "=".repeat((4 - (s.length % 4)) % 4);
  const bin = atob(s);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};
const b64urlJson = (s) => JSON.parse(new TextDecoder().decode(b64urlToBytes(s)));

async function getKeys(force) {
  if (!force && jwksCache.keys && Date.now() < jwksCache.exp) return jwksCache.keys;
  const r = await fetch(JWKS_URL);
  if (!r.ok) throw new Error("Could not load Google signing keys");
  const { keys } = await r.json();
  const m = /max-age=(\d+)/.exec(r.headers.get("cache-control") || "");
  jwksCache = { keys, exp: Date.now() + (m ? +m[1] : 3600) * 1000 };
  return keys;
}

/** Returns the Firebase uid, or throws. */
export async function verifyFirebaseToken(token, projectId) {
  const parts = String(token || "").split(".");
  if (parts.length !== 3) throw new Error("Malformed token");
  const header = b64urlJson(parts[0]);
  const claims = b64urlJson(parts[1]);
  if (header.alg !== "RS256" || !header.kid) throw new Error("Bad token header");

  let jwk = (await getKeys(false)).find((k) => k.kid === header.kid);
  if (!jwk) jwk = (await getKeys(true)).find((k) => k.kid === header.kid); // key rotation
  if (!jwk) throw new Error("Unknown signing key");

  const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const ok = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5",
    key,
    b64urlToBytes(parts[2]),
    new TextEncoder().encode(parts[0] + "." + parts[1])
  );
  if (!ok) throw new Error("Bad signature");

  const now = Math.floor(Date.now() / 1000);
  if (claims.aud !== projectId) throw new Error("Wrong audience");
  if (claims.iss !== "https://securetoken.google.com/" + projectId) throw new Error("Wrong issuer");
  if (!claims.exp || claims.exp < now) throw new Error("Token expired");
  if (claims.iat && claims.iat > now + 300) throw new Error("Token issued in the future");
  if (!claims.sub) throw new Error("No subject");
  return claims.sub;
}
