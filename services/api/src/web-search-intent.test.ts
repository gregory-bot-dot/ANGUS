import { describe, expect, it } from "vitest";
import { shouldSearchWeb } from "./web-search-intent.js";

describe("web-search-intent", () => {
  it("détecte une demande explicite de recherche", () => {
    expect(
      shouldSearchWeb("Cherche sur Internet les nouveautés de Groq"),
    ).toBe(true);
  });

  it("détecte une demande de recherche de sources", () => {
    expect(
      shouldSearchWeb("Cherche des sources sur ce sujet"),
    ).toBe(true);
  });

  it("détecte une information récente", () => {
    expect(
      shouldSearchWeb("Quelles sont les dernières actualités ?"),
    ).toBe(true);
  });

  it("détecte une demande de prix actuel", () => {
    expect(
      shouldSearchWeb("Quel est le prix actuel de ce produit ?"),
    ).toBe(true);
  });

  it("ne déclenche pas une recherche pour une question générale", () => {
    expect(
      shouldSearchWeb("Explique-moi comment fonctionne une batterie"),
    ).toBe(false);
  });

  it("ne déclenche pas une recherche pour un message vide", () => {
    expect(shouldSearchWeb("   ")).toBe(false);
  });
});