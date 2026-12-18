
const ENCRYPTION_VERSION = 1;
const AES_KEY_LENGTH = 256;
const IV_LENGTH = 12;

export interface EncryptedProviderSecret {
  encryptedApiKey: string;
  encryptionIv: string;
  encryptionVersion: number;
}

function decodeEncryptionKey(secret: string): Uint8Array {
  let decoded: Uint8Array;

  try {
    decoded = Uint8Array.from(
      atob(secret),
      (character) => character.charCodeAt(0)
    );
  } catch {
    throw new Error("Invalid provider encryption key.");
  }

  if (decoded.length !== AES_KEY_LENGTH / 8) {
    throw new Error("Provider encryption key must contain 32 bytes.");
  }

  return decoded;
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";

  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary);
}

function fromBase64(value: string): Uint8Array {
  return Uint8Array.from(
    atob(value),
    (character) => character.charCodeAt(0)
  );
}

async function importEncryptionKey(secret: string): Promise<CryptoKey> {
  const rawKey = decodeEncryptionKey(secret);

  return crypto.subtle.importKey(
    "raw",
    rawKey,
    { name: "AES-GCM", length: AES_KEY_LENGTH },
    false,
    ["encrypt", "decrypt"]
  );
}

export async function encryptProviderSecret(
  apiKey: string,
  encryptionKey: string
): Promise<EncryptedProviderSecret> {
  if (!apiKey.trim()) {
    throw new Error("Provider API key is required.");
  }

  const key = await importEncryptionKey(encryptionKey);
  const iv = crypto.getRandomValues(new Uint8Array(IV_LENGTH));

  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    new TextEncoder().encode(apiKey)
  );

  return {
    encryptedApiKey: toBase64(new Uint8Array(encrypted)),
    encryptionIv: toBase64(iv),
    encryptionVersion: ENCRYPTION_VERSION,
  };
}

export async function decryptProviderSecret(
  encryptedApiKey: string,
  encryptionIv: string,
  encryptionKey: string,
  encryptionVersion: number
): Promise<string> {
  if (encryptionVersion !== ENCRYPTION_VERSION) {
    throw new Error("Unsupported encryption version.");
  }

  const key = await importEncryptionKey(encryptionKey);

  const decrypted = await crypto.subtle.decrypt(
    {
      name: "AES-GCM",
      iv: fromBase64(encryptionIv),
    },
    key,
    fromBase64(encryptedApiKey)
  );

  return new TextDecoder().decode(decrypted);
}
