
const ENCRYPTION_VERSION = "v1";
const IV_LENGTH = 12;
const KEY_LENGTH = 32;

function decodeBase64Url(value: string): Uint8Array {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded =
    normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);

  return Uint8Array.from(
    binary,
    (character) => character.charCodeAt(0)
  );
}

function encodeBase64Url(value: Uint8Array): string {
  let binary = "";

  for (const byte of value) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return Uint8Array.from(bytes).buffer as ArrayBuffer;
}

async function importEncryptionKey(
  secret: string
): Promise<CryptoKey> {
  if (!secret.trim()) {
    throw new Error("AI_PROVIDER_ENCRYPTION_KEY is required.");
  }

  let raw: Uint8Array;

  try {
    raw = decodeBase64Url(secret.trim());
  } catch {
    throw new Error("AI provider encryption key is invalid.");
  }

  if (raw.byteLength !== KEY_LENGTH) {
    throw new Error(
      "AI provider encryption key must contain 32 bytes."
    );
  }

  return crypto.subtle.importKey(
    "raw",
    toArrayBuffer(raw),
    { name: "AES-GCM" },
    false,
    ["encrypt", "decrypt"]
  );
}

/**
 * Chiffre une clé API fournisseur avec AES-256-GCM.
 * Le secret maître doit être configuré comme secret Cloudflare Worker.
 */
export async function encryptProviderSecret(
  plaintext: string,
  encryptionSecret: string
): Promise<string> {
  if (!plaintext.trim()) {
    throw new Error("Provider API key is required.");
  }

  const key = await importEncryptionKey(encryptionSecret);
  const iv = crypto.getRandomValues(
    new Uint8Array(IV_LENGTH)
  );

  const ciphertext = await crypto.subtle.encrypt(
    {
      name: "AES-GCM",
      iv: toArrayBuffer(iv),
    },
    key,
    toArrayBuffer(new TextEncoder().encode(plaintext))
  );

  return [
    ENCRYPTION_VERSION,
    encodeBase64Url(iv),
    encodeBase64Url(new Uint8Array(ciphertext)),
  ].join(".");
}

/**
 * Déchiffre uniquement les secrets au format versionné produit ci-dessus.
 */
export async function decryptProviderSecret(
  encrypted: string,
  encryptionSecret: string
): Promise<string> {
  const parts = encrypted.split(".");

  if (
    parts.length !== 3 ||
    parts[0] !== ENCRYPTION_VERSION
  ) {
    throw new Error(
      "Encrypted provider secret format is invalid."
    );
  }

  const iv = decodeBase64Url(parts[1]);
  const ciphertext = decodeBase64Url(parts[2]);

  if (
    iv.byteLength !== IV_LENGTH ||
    ciphertext.byteLength < 16
  ) {
    throw new Error("Encrypted provider secret is invalid.");
  }

  const key = await importEncryptionKey(encryptionSecret);

  try {
    const plaintext = await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: toArrayBuffer(iv),
      },
      key,
      toArrayBuffer(ciphertext)
    );

    return new TextDecoder().decode(plaintext);
  } catch {
    throw new Error("Unable to decrypt provider secret.");
  }
}
