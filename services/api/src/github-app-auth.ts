
import { importPKCS8, SignJWT } from "jose";

export interface GitHubAppEnvironment {
  GITHUB_APP_ID?: string;
  GITHUB_INSTALLATION_ID?: string;
  GITHUB_APP_PRIVATE_KEY?: string;
}

interface GitHubInstallationTokenResponse {
  token?: unknown;
  expires_at?: unknown;
}

function encodeDerLength(length: number): Uint8Array {
  if (length < 0x80) return new Uint8Array([length]);

  const bytes: number[] = [];
  let remaining = length;

  while (remaining > 0) {
    bytes.unshift(remaining & 0xff);
    remaining >>>= 8;
  }

  return new Uint8Array([0x80 | bytes.length, ...bytes]);
}

function concatenate(parts: Uint8Array[]): Uint8Array {
  const result = new Uint8Array(
    parts.reduce((total, part) => total + part.length, 0)
  );
  let offset = 0;

  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }

  return result;
}

function wrapPkcs1AsPkcs8(pkcs1: Uint8Array): Uint8Array {
  const algorithmIdentifier = new Uint8Array([
    0x30, 0x0d,
    0x06, 0x09, 0x2a, 0x86, 0x48, 0x86,
    0xf7, 0x0d, 0x01, 0x01, 0x01,
    0x05, 0x00,
  ]);

  const privateKeyOctetString = concatenate([
    new Uint8Array([0x04]),
    encodeDerLength(pkcs1.length),
    pkcs1,
  ]);

  const body = concatenate([
    new Uint8Array([0x02, 0x01, 0x00]),
    algorithmIdentifier,
    privateKeyOctetString,
  ]);

  return concatenate([
    new Uint8Array([0x30]),
    encodeDerLength(body.length),
    body,
  ]);
}

function pemToPkcs8(pemValue: string): string {
  const pem = pemValue.replace(/\\n/g, "\n").trim();

  if (pem.startsWith("-----BEGIN PRIVATE KEY-----")) {
    return pem;
  }

  if (!pem.startsWith("-----BEGIN RSA PRIVATE KEY-----")) {
    throw new Error("Unsupported GitHub App private key format");
  }

  const base64 = pem
    .replace("-----BEGIN RSA PRIVATE KEY-----", "")
    .replace("-----END RSA PRIVATE KEY-----", "")
    .replace(/\s/g, "");

  if (!base64 || !/^[A-Za-z0-9+/]+=*$/.test(base64)) {
    throw new Error("Invalid GitHub App private key encoding");
  }

  const binary = atob(base64);
  const pkcs1 = Uint8Array.from(
    binary,
    (character) => character.charCodeAt(0)
  );

  let encoded = "";
  for (const byte of wrapPkcs1AsPkcs8(pkcs1)) {
    encoded += String.fromCharCode(byte);
  }

  return [
    "-----BEGIN PRIVATE KEY-----",
    btoa(encoded).match(/.{1,64}/g)?.join("\n") ?? "",
    "-----END PRIVATE KEY-----",
  ].join("\n");
}

function requireConfiguration(
  env: GitHubAppEnvironment
): {
  appId: string;
  installationId: string;
  privateKey: string;
} {
  const appId = env.GITHUB_APP_ID?.trim();
  const installationId = env.GITHUB_INSTALLATION_ID?.trim();
  const privateKey = env.GITHUB_APP_PRIVATE_KEY?.trim();

  if (!appId || !/^\d+$/.test(appId)) {
    throw new Error("GitHub App ID is missing or invalid");
  }

  if (!installationId || !/^\d+$/.test(installationId)) {
    throw new Error("GitHub installation ID is missing or invalid");
  }

  if (!privateKey) {
    throw new Error("GitHub App private key is missing");
  }

  return { appId, installationId, privateKey };
}

export async function createGitHubInstallationToken(
  env: GitHubAppEnvironment,
  fetcher: typeof fetch = fetch
): Promise<{ token: string; expiresAt: string }> {
  const { appId, installationId, privateKey } =
    requireConfiguration(env);

  const signingKey = await importPKCS8(
    pemToPkcs8(privateKey),
    "RS256"
  );

  const now = Math.floor(Date.now() / 1000);

  const appJwt = await new SignJWT({})
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuedAt(now - 60)
    .setIssuer(appId)
    .setExpirationTime(now + 9 * 60)
    .sign(signingKey);

  const response = await fetcher(
    `https://api.github.com/app/installations/${installationId}/access_tokens`,
    {
      method: "POST",
      headers: {
  Authorization: `Bearer ${appJwt}`,
  Accept: "application/vnd.github+json",
  "X-GitHub-Api-Version": "2022-11-28",
  "Content-Type": "application/json",
  "User-Agent": "ANGUS-GitHub-App",
},
    }
  );

    if (!response.ok) {
    const rawBody = await response.text();
    let detail = "";

    try {
      const errorBody = JSON.parse(rawBody) as {
        message?: unknown;
      };

      if (typeof errorBody.message === "string") {
        detail = errorBody.message;
      }
    } catch {
      detail = rawBody;
    }

    detail = detail
      .replace(/[\r\n\t]+/g, " ")
      .slice(0, 180);

    throw new Error(
      `GitHub installation token request failed (${response.status})${detail ? `: ${detail}` : ""}`
    );
  }

  const data = await response.json() as GitHubInstallationTokenResponse;

  if (
    typeof data.token !== "string" ||
    !data.token.trim() ||
    typeof data.expires_at !== "string" ||
    !data.expires_at.trim()
  ) {
    throw new Error("GitHub returned an invalid installation token response");
  }

  return {
    token: data.token,
    expiresAt: data.expires_at,
  };
}
