
import { describe, expect, it } from "vitest";
import {
  encryptProviderSecret,
  decryptProviderSecret,
} from "./provider-secrets.js";

const makeKey = (seed: number) => {
  const bytes = new Uint8Array(32).fill(seed);
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
};

const encryptionKey = makeKey(42);

describe("ANGUS — Chiffrement des clés fournisseurs", () => {
  it("chiffre puis déchiffre une clé API", async () => {
    const original = "test-provider-secret-123";

    const encrypted = await encryptProviderSecret(
      original,
      encryptionKey
    );

    expect(encrypted).not.toContain(original);
    expect(
      await decryptProviderSecret(encrypted, encryptionKey)
    ).toBe(original);
  });

  it("utilise un IV différent à chaque chiffrement", async () => {
    const first = await encryptProviderSecret("same-secret", encryptionKey);
    const second = await encryptProviderSecret("same-secret", encryptionKey);

    expect(first).not.toBe(second);
  });

  it("refuse une clé de chiffrement incorrecte", async () => {
    const encrypted = await encryptProviderSecret(
      "secret",
      encryptionKey
    );

    await expect(
      decryptProviderSecret(encrypted, makeKey(17))
    ).rejects.toThrow("Unable to decrypt provider secret.");
  });

  it("refuse un format chiffré invalide", async () => {
    await expect(
      decryptProviderSecret("invalid-format", encryptionKey)
    ).rejects.toThrow("Encrypted provider secret format is invalid.");
  });

  it("refuse une clé API vide", async () => {
    await expect(
      encryptProviderSecret(" ", encryptionKey)
    ).rejects.toThrow("Provider API key is required.");
  });

  it("refuse une clé maîtresse de mauvaise longueur", async () => {
    await expect(
      encryptProviderSecret("secret", makeKey(1).slice(0, 20))
    ).rejects.toThrow(
      "AI provider encryption key must contain 32 bytes."
    );
  });
});
