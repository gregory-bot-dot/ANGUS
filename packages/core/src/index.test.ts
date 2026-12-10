import { describe, expect, it } from "vitest";
import { processRequest } from "./index.js";
import type { CoreRequest } from "../../contracts/src/index.js";

const validRequest: CoreRequest = {
  requestId: "test-001",
  userId: "user-001",
  message: "Bonjour ANGUS",
  permissions: ["read"],
  createdAt: "2026-12-10T00:00:00.000Z",
};

describe("ANGUS CORE", () => {
  it("accepte une demande valide", () => {
    const result = processRequest(validRequest);

    expect(result.status).toBe("success");
    expect(result.requestId).toBe("test-001");
    expect(result.metadata?.processed).toBe(true);
  });

  it("refuse un message vide", () => {
    const result = processRequest({
      ...validRequest,
      message: "   ",
    });

    expect(result.status).toBe("error");
    expect(result.metadata?.code).toBe("INVALID_REQUEST");
  });

  it("refuse un utilisateur absent", () => {
    const result = processRequest({
      ...validRequest,
      userId: "",
    });

    expect(result.status).toBe("error");
    expect(result.metadata?.code).toBe("INVALID_REQUEST");
  });
});