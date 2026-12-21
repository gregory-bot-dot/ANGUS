
import { describe, expect, it, vi } from "vitest";
import {
  ActionHandlerRegistry,
  type ActionHandler,
} from "./action-handler-registry.js";

describe("ANGUS — ActionHandlerRegistry", () => {
  it("enregistre un gestionnaire valide", () => {
    const registry = new ActionHandlerRegistry();

    registry.register({
      toolId: "calendar.create",
      requiredPermissions: ["modify"],
      handler: vi.fn(),
    });

    expect(registry.has("calendar.create")).toBe(true);
    expect(registry.size).toBe(1);
  });

  it("refuse un identifiant invalide", () => {
    const registry = new ActionHandlerRegistry();

    expect(() =>
      registry.register({
        toolId: "Action interdite !",
        requiredPermissions: ["modify"],
        handler: vi.fn(),
      })
    ).toThrow("Identifiant d'action invalide.");
  });

  it("refuse les gestionnaires en double", () => {
    const registry = new ActionHandlerRegistry();
    const registration = {
      toolId: "calendar.create",
      requiredPermissions: ["modify"] as const,
      handler: vi.fn(),
    };

    registry.register(registration);

    expect(() => registry.register(registration)).toThrow(
      "déjà enregistré"
    );
  });

  it("refuse les permissions invalides", () => {
    const registry = new ActionHandlerRegistry();

    expect(() =>
      registry.register({
        toolId: "calendar.create",
        requiredPermissions: ["admin"] as never,
        handler: vi.fn(),
      })
    ).toThrow("Permissions du gestionnaire invalides.");
  });

  it("refuse un gestionnaire qui n'est pas une fonction", () => {
    const registry = new ActionHandlerRegistry();

    expect(() =>
      registry.register({
        toolId: "calendar.create",
        requiredPermissions: ["modify"],
        handler: null as never,
      })
    ).toThrow("Gestionnaire d'action invalide.");
  });

  it("exécute le gestionnaire avec le contexte vérifié", async () => {
    const registry = new ActionHandlerRegistry();
    const handler = vi.fn<ActionHandler>().mockResolvedValue({
      success: true,
    });

    registry.register({
      toolId: "calendar.create",
      requiredPermissions: ["modify"],
      handler,
    });

    const result = await registry.execute(
      "calendar.create",
      { title: "Réunion" },
      {
        userId: "user-001",
        permissions: ["read", "modify"],
        retry: false,
      }
    );

    expect(result).toEqual({ success: true });
    expect(handler).toHaveBeenCalledWith(
      { title: "Réunion" },
      {
        userId: "user-001",
        permissions: ["read", "modify"],
        retry: false,
        approvalProof: undefined,
      }
    );
  });

  it("transmet la preuve d'approbation sans la modifier", async () => {
    const registry = new ActionHandlerRegistry();
    const handler = vi.fn<ActionHandler>();

    const approvalProof = Object.freeze({
      testProof: true,
    });

    registry.register({
      toolId: "mission.execute",
      requiredPermissions: ["modify"],
      handler,
    });

    await registry.execute(
      "mission.execute",
      {},
      {
        userId: "user-001",
        permissions: ["read", "modify"],
        retry: false,
        approvalProof: approvalProof as never,
      }
    );

    expect(handler).toHaveBeenCalledWith(
      {},
      expect.objectContaining({
        userId: "user-001",
        approvalProof,
      })
    );
  });

  it("refuse une action inconnue", async () => {
    const registry = new ActionHandlerRegistry();

    await expect(
      registry.execute(
        "unknown.action",
        {},
        {
          userId: "user-001",
          permissions: ["modify"],
          retry: false,
        }
      )
    ).rejects.toThrow("Action inconnue ou non autorisée.");
  });

  it("refuse une exécution sans permission suffisante", async () => {
    const registry = new ActionHandlerRegistry();
    const handler = vi.fn<ActionHandler>();

    registry.register({
      toolId: "calendar.create",
      requiredPermissions: ["modify"],
      handler,
    });

    await expect(
      registry.execute(
        "calendar.create",
        {},
        {
          userId: "user-001",
          permissions: ["read"],
          retry: false,
        }
      )
    ).rejects.toThrow("Permission insuffisante.");

    expect(handler).not.toHaveBeenCalled();
  });

  it("exige toutes les permissions déclarées", async () => {
    const registry = new ActionHandlerRegistry();
    const handler = vi.fn<ActionHandler>();

    registry.register({
      toolId: "calendar.sensitive",
      requiredPermissions: ["modify", "sensitive"],
      handler,
    });

    await expect(
      registry.execute(
        "calendar.sensitive",
        {},
        {
          userId: "user-001",
          permissions: ["modify"],
          retry: false,
        }
      )
    ).rejects.toThrow("Permission insuffisante.");

    expect(handler).not.toHaveBeenCalled();
  });

  it("refuse un contexte utilisateur invalide", async () => {
    const registry = new ActionHandlerRegistry();

    registry.register({
      toolId: "calendar.create",
      requiredPermissions: ["modify"],
      handler: vi.fn(),
    });

    await expect(
      registry.execute(
        "calendar.create",
        {},
        {
          userId: "",
          permissions: ["modify"],
          retry: false,
        }
      )
    ).rejects.toThrow("Contexte utilisateur invalide.");
  });

  it("refuse un payload qui n'est pas un objet", async () => {
    const registry = new ActionHandlerRegistry();

    registry.register({
      toolId: "calendar.create",
      requiredPermissions: ["modify"],
      handler: vi.fn(),
    });

    await expect(
      registry.execute(
        "calendar.create",
        [] as never,
        {
          userId: "user-001",
          permissions: ["modify"],
          retry: false,
        }
      )
    ).rejects.toThrow("Contenu de l'action invalide.");
  });
});
