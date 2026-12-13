
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  authenticateRequest: vi.fn(),
  buildAuthenticatedContext: vi.fn(),
  executeApprovedAction: vi.fn(),
}));

vi.mock("./auth.js", () => ({
  authenticateRequest: mocks.authenticateRequest,
}));

vi.mock("./context.js", () => ({
  buildAuthenticatedContext: mocks.buildAuthenticatedContext,
}));

vi.mock("./action-execution.js", () => ({
  executeApprovedAction: mocks.executeApprovedAction,
}));

import { handleActionExecutionRequest } from "./action-execution-route.js";

const identity = {
  userId: "user-verified",
  issuer: "firebase",
  authenticatedAt: "2026-12-13T10:00:00.000Z",
};

const env = {
  ANGUS_FIREBASE_PROJECT_ID: "angus-55e6d",
  DB: {} as never,
} as Parameters<typeof handleActionExecutionRequest>[1];

const registry = {} as never;

function createRequest(
  path = "/api/v1/action-approvals/approval-001/execute",
  body: unknown = {}
) {
  return new Request(`https://angus.test${path}`, {
    method: "POST",
    headers: {
      Authorization: "Bearer test-token",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
}

describe("ANGUS API — Exécution des actions approuvées", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mocks.authenticateRequest.mockResolvedValue(identity);

    mocks.buildAuthenticatedContext.mockResolvedValue({
      identity,
      permissions: ["read", "modify"],
    });

    mocks.executeApprovedAction.mockResolvedValue({
      success: true,
      status: "executed",
      result: { created: true },
    });
  });

  it("ignore une route qui ne correspond pas", async () => {
    const response = await handleActionExecutionRequest(
      createRequest("/api/v1/action-approvals"),
      env,
      registry
    );

    expect(response).toBeNull();
    expect(mocks.authenticateRequest).not.toHaveBeenCalled();
  });

  it("refuse les méthodes autres que POST", async () => {
    const response = await handleActionExecutionRequest(
      new Request(
        "https://angus.test/api/v1/action-approvals/approval-001/execute",
        { method: "GET" }
      ),
      env,
      registry
    );

    expect(response?.status).toBe(405);
    expect(mocks.authenticateRequest).not.toHaveBeenCalled();
    expect(mocks.executeApprovedAction).not.toHaveBeenCalled();
  });

  it("refuse une requête non authentifiée", async () => {
    mocks.authenticateRequest.mockResolvedValue(null);

    const response = await handleActionExecutionRequest(
      createRequest(),
      env,
      registry
    );

    expect(response?.status).toBe(401);
    expect(mocks.executeApprovedAction).not.toHaveBeenCalled();
  });

  it("refuse l'exécution si les permissions serveur sont indisponibles", async () => {
    mocks.buildAuthenticatedContext.mockRejectedValue(
      new Error("D1 indisponible")
    );

    const response = await handleActionExecutionRequest(
      createRequest(),
      env,
      registry
    );

    expect(response?.status).toBe(503);
    expect(mocks.executeApprovedAction).not.toHaveBeenCalled();
  });

  it("utilise exclusivement l'identité et les permissions du serveur", async () => {
    const response = await handleActionExecutionRequest(
      createRequest(
        undefined,
        {
          userId: "attacker-user",
          permissions: ["sensitive"],
          handler: "attacker.handler",
          payload: { admin: true },
        }
      ),
      env,
      registry
    );

    expect(response?.status).toBe(200);

    expect(mocks.executeApprovedAction).toHaveBeenCalledWith(
      env.DB,
      registry,
      {
        approvalId: "approval-001",
        userId: "user-verified",
        permissions: ["read", "modify"],
      }
    );
  });

  it("retourne une erreur si l'approbation a expiré", async () => {
    mocks.executeApprovedAction.mockResolvedValue({
      success: false,
      reason: "expired",
    });

    const response = await handleActionExecutionRequest(
      createRequest(),
      env,
      registry
    );

    expect(response?.status).toBe(410);
    expect(await response?.json()).toMatchObject({
      code: "APPROVAL_EXPIRED",
    });
  });

  it("refuse une approbation indisponible ou déjà consommée", async () => {
    mocks.executeApprovedAction.mockResolvedValue({
      success: false,
      reason: "not_available",
    });

    const response = await handleActionExecutionRequest(
      createRequest(),
      env,
      registry
    );

    expect(response?.status).toBe(409);
    expect(await response?.json()).toMatchObject({
      code: "APPROVAL_UNAVAILABLE",
    });
  });

  it("refuse une action sans permission suffisante", async () => {
    mocks.executeApprovedAction.mockRejectedValue(
      new Error("Permission insuffisante.")
    );

    const response = await handleActionExecutionRequest(
      createRequest(),
      env,
      registry
    );

    expect(response?.status).toBe(403);
    expect(await response?.json()).toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("refuse une action sans gestionnaire enregistré", async () => {
    mocks.executeApprovedAction.mockRejectedValue(
      new Error("Action inconnue ou non autorisée.")
    );

    const response = await handleActionExecutionRequest(
      createRequest(),
      env,
      registry
    );

    expect(response?.status).toBe(409);
    expect(await response?.json()).toMatchObject({
      code: "ACTION_NOT_REGISTERED",
    });
  });

  it("retourne le résultat d'une exécution réussie", async () => {
    const response = await handleActionExecutionRequest(
      createRequest(),
      env,
      registry
    );

    expect(response?.status).toBe(200);
    expect(await response?.json()).toEqual({
      status: "success",
      execution: "executed",
      result: { created: true },
    });
  });

  it("masque les détails d'une erreur interne", async () => {
    mocks.executeApprovedAction.mockRejectedValue(
      new Error("Détail interne confidentiel")
    );

    const response = await handleActionExecutionRequest(
      createRequest(),
      env,
      registry
    );

    expect(response?.status).toBe(500);
    expect(await response?.json()).toMatchObject({
      code: "ACTION_EXECUTION_FAILED",
    });
  });
});
