
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  updateGitHubFile: vi.fn(),
}));

vi.mock("./github-repository.js", () => ({
  updateGitHubFile: mocks.updateGitHubFile,
}));

import { ActionHandlerRegistry } from "./action-handler-registry.js";
import {
  registerGitHubRepositoryActionHandler,
} from "./github-repository-action-handler.js";

const environment = {
  GITHUB_TARGET_BRANCH: "feature/mission-ai-retry",
};

const payload = {
  path: "services/api/src/example.ts",
  content: "export const example = true;",
  commitMessage: "Update example",
};

describe("GitHub repository action handler", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mocks.updateGitHubFile.mockResolvedValue({
      path: payload.path,
      branch: "feature/mission-ai-retry",
      commitSha: "commit-test-123",
      commitUrl: "https://github.com/test/commit/123",
      fileSha: "file-test-123",
    });
  });

  it("refuse l'exécution sans permission modify", async () => {
    const registry = new ActionHandlerRegistry();

    registerGitHubRepositoryActionHandler(
      registry,
      environment
    );

    await expect(
      registry.execute(
        "github.file.update",
        payload,
        {
          userId: "user-test",
          permissions: ["read"],
        }
      )
    ).rejects.toThrow("Permission insuffisante.");

    expect(mocks.updateGitHubFile).not.toHaveBeenCalled();
  });

  it("transmet les paramètres autorisés avec modify", async () => {
    const registry = new ActionHandlerRegistry();

    registerGitHubRepositoryActionHandler(
      registry,
      environment
    );

    const result = await registry.execute(
      "github.file.update",
      payload,
      {
        userId: "user-test",
        permissions: ["read", "modify"],
      }
    );

    expect(mocks.updateGitHubFile).toHaveBeenCalledTimes(1);

    expect(mocks.updateGitHubFile).toHaveBeenCalledWith(
      environment,
      payload
    );

    expect(result).toEqual({
      status: "success",
      repository: "gregory-bot-dot/ANGUS",
      path: payload.path,
      branch: "feature/mission-ai-retry",
      commitSha: "commit-test-123",
      commitUrl: "https://github.com/test/commit/123",
    });
  });
});
