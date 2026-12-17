
import type { JsonValue } from "./action-approvals.js";
import type { ActionHandlerRegistry } from "./action-handler-registry.js";
import {
  getCoreToolRegistry,
} from "../../../packages/core/src/skills.js";
import {
  updateGitHubFile,
  type GitHubRepositoryEnvironment,
} from "./github-repository.js";

const TOOL_ID = "github.file.update";

export function registerGitHubRepositoryActionHandler(
  registry: ActionHandlerRegistry,
  env: GitHubRepositoryEnvironment
): void {
  const tool = getCoreToolRegistry().get(TOOL_ID);

  if (!tool) {
    throw new Error(
      `Outil absent du catalogue CORE : ${TOOL_ID}.`
    );
  }

  registry.register({
    toolId: TOOL_ID,
    requiredPermissions: tool.requiredPermissions,

    handler: async (payload): Promise<JsonValue> => {
      const path = payload.path;
      const content = payload.content;
      const commitMessage = payload.commitMessage;

      if (
        typeof path !== "string" ||
        typeof content !== "string" ||
        typeof commitMessage !== "string"
      ) {
        throw new Error(
          "Paramètres de modification GitHub invalides."
        );
      }

      const result = await updateGitHubFile(
        env,
        {
          path,
          content,
          commitMessage,
        }
      );

      return {
        status: "success",
        repository: "gregory-bot-dot/ANGUS",
        path: result.path,
        branch: result.branch,
        commitSha: result.commitSha,
        commitUrl: result.commitUrl,
      };
    },
  });
}
