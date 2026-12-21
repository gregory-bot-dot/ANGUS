
import { describe, expect, it } from "vitest";
import {
  getAvailableAgents,
  getAgentsByRole,
  getCoreAgentRegistry,
} from "./agents.js";

describe("ANGUS CORE — Agents", () => {
  it("charge les cinq agents par défaut", () => {
    expect(getCoreAgentRegistry().size).toBe(5);
  });

  it("ne propose que les agents accessibles en lecture", () => {
    const agents = getAvailableAgents(["read"]);

    expect(agents.map((agent) => agent.id).sort()).toEqual([
      "researcher",
      "verifier",
    ]);
  });

  it("propose les agents autorisés avec toutes les permissions", () => {
    const agents = getAvailableAgents([
      "read",
      "prepare",
      "modify",
    ]);

    expect(agents.map((agent) => agent.id).sort()).toEqual([
      "angus",
      "developer",
      "planner",
      "researcher",
      "verifier",
    ]);
  });

  it("retrouve les agents par rôle", () => {
    const agents = getAgentsByRole(
      "verifier",
      ["read"]
    );

    expect(agents.map((agent) => agent.id)).toEqual([
      "verifier",
    ]);
  });

  it("ne donne pas accès à un agent sans ses permissions", () => {
    expect(getAgentsByRole("developer", ["read"])).toEqual([]);
  });
});
