
import { describe, expect, it } from "vitest";
import { AgentRegistry } from "./registry.js";
import type { AgentManifest } from "./manifest.js";

const createAgent = (
  overrides: Partial<AgentManifest> = {}
): AgentManifest => ({
  id: "research-agent",
  name: "Agent de recherche",
  description: "Recherche et synthétise des informations.",
  version: "1.0.0",
  role: "researcher",
  instructions: "Recherche des informations fiables et cite les sources.",
  skills: ["web-research"],
  tools: ["web.search"],
  permissions: ["read"],
  tags: ["research", "analysis"],
  ...overrides,
});

describe("ANGUS AGENTS — AgentRegistry", () => {
  it("enregistre un agent valide", () => {
    const registry = new AgentRegistry();
    registry.register(createAgent());
    expect(registry.size).toBe(1);
    expect(registry.has("research-agent")).toBe(true);
  });

  it("retrouve un agent par son identifiant", () => {
    const registry = new AgentRegistry();
    registry.register(createAgent());
    expect(registry.get("research-agent")?.name).toBe("Agent de recherche");
  });

  it("refuse les identifiants en doublon", () => {
    const registry = new AgentRegistry();
    registry.register(createAgent());
    expect(() => registry.register(createAgent())).toThrow("existe déjà");
  });

  it("refuse un manifeste invalide", () => {
    const registry = new AgentRegistry();
    expect(() => registry.register({ id: "invalid" })).toThrow();
    expect(registry.size).toBe(0);
  });

  it("liste les agents enregistrés", () => {
    const registry = new AgentRegistry();
    registry.register(createAgent());
    registry.register(createAgent({
      id: "planner-agent",
      name: "Agent planificateur",
      role: "planner",
    }));
    expect(registry.list()).toHaveLength(2);
  });

  it("recherche les agents par rôle", () => {
    const registry = new AgentRegistry();
    registry.register(createAgent());
    registry.register(createAgent({
      id: "planner-agent",
      role: "planner",
    }));
    expect(registry.findByRole("researcher")).toHaveLength(1);
    expect(registry.findByRole("planner")).toHaveLength(1);
    expect(registry.findByRole("verifier")).toHaveLength(0);
  });

  it("recherche les agents possédant toutes les catégories demandées", () => {
    const registry = new AgentRegistry();
    registry.register(createAgent());
    expect(registry.findByTags(["research", "analysis"])).toHaveLength(1);
    expect(registry.findByTags(["research", "development"])).toHaveLength(0);
  });

  it("ne retourne aucun agent si aucune catégorie n'est demandée", () => {
    const registry = new AgentRegistry();
    registry.register(createAgent());
    expect(registry.findByTags([])).toHaveLength(0);
  });

  it("filtre selon les permissions explicitement accordées", () => {
    const registry = new AgentRegistry();
    registry.register(createAgent());
    registry.register(createAgent({
      id: "developer-agent",
      role: "developer",
      permissions: ["read", "prepare", "modify"],
    }));
    expect(registry.availableForPermissions(["read"])).toHaveLength(1);
    expect(registry.availableForPermissions([
      "read", "prepare", "modify",
    ])).toHaveLength(2);
  });

  it("n'accorde pas automatiquement les permissions supérieures", () => {
    const registry = new AgentRegistry();
    registry.register(createAgent({ permissions: ["sensitive"] }));
    expect(registry.availableForPermissions([
      "read", "prepare", "modify",
    ])).toHaveLength(0);
  });

  it("protège les données enregistrées contre les modifications externes", () => {
    const registry = new AgentRegistry();
    const agent = createAgent();
    registry.register(agent);
    agent.skills.push("unexpected-skill");
    agent.tools.push("unexpected.tool");
    agent.permissions.push("sensitive");
    agent.tags.push("unexpected");
    expect(registry.get("research-agent")).toMatchObject({
      skills: ["web-research"],
      tools: ["web.search"],
      permissions: ["read"],
      tags: ["research", "analysis"],
    });
  });

  it("protège aussi les données retournées par get et list", () => {
    const registry = new AgentRegistry();
    registry.register(createAgent());
    const found = registry.get("research-agent")!;
    found.skills.push("modified-skill");
    const listed = registry.list();
    listed[0].permissions.push("sensitive");
    expect(registry.get("research-agent")?.skills).toEqual(["web-research"]);
    expect(registry.get("research-agent")?.permissions).toEqual(["read"]);
  });

  it("supprime un agent", () => {
    const registry = new AgentRegistry();
    registry.register(createAgent());
    expect(registry.unregister("research-agent")).toBe(true);
    expect(registry.has("research-agent")).toBe(false);
    expect(registry.size).toBe(0);
  });

  it("retourne false si l'agent à supprimer n'existe pas", () => {
    const registry = new AgentRegistry();
    expect(registry.unregister("unknown-agent")).toBe(false);
  });

  it("vide complètement le registre", () => {
    const registry = new AgentRegistry();
    registry.register(createAgent());
    registry.register(createAgent({
      id: "planner-agent",
      role: "planner",
    }));
    registry.clear();
    expect(registry.size).toBe(0);
    expect(registry.list()).toEqual([]);
  });
});
