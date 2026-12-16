
import type {
  CoreRequest,
  RequestInput,
} from "../../../packages/contracts/src/index.js";
import { processRequest } from "../../../packages/core/src/index.js";
import {
  getSkillsForMessage,
  getToolsForSkills,
} from "../../../packages/core/src/skills.js";
import {
  createAIProvider,
  createFallbackProvider,
} from "./providers/factory.js";
import { isFallbackEligible } from "./providers/provider-error.js";
import { authenticateRequest } from "./auth.js";
import { buildAuthenticatedContext } from "./context.js";
import type { PermissionsDatabase } from "./permissions.js";
import type { ApprovalDatabase } from "./action-approvals.js";
import type { MissionDatabase } from "./mission-store.js";
import type {
  MissionEventDatabase,
} from "./mission-event-store.js";
import type {
  MissionStepDatabase,
} from "./mission-step-store.js";
import {
  handleMemoryRequest,
} from "./memory-routes.js";
import {
  handleActionApprovalRequest,
} from "./action-approval-routes.js";
import {
  handleActionExecutionRequest,
} from "./action-execution-route.js";
import { ActionHandlerRegistry } from "./action-handler-registry.js";
import {
  handleMissionPlanRequest,
} from "./mission-plan-route.js";
import {
  handleMissionReadRequest,
} from "./mission-read-route.js";
import {
  registerMissionActionHandlers,
} from "./mission-action-handlers.js";
import {
  registerMissionStepActionHandlers,
} from "./mission-step-action-handlers.js";
import {
  registerMissionStepAIActionHandler,
} from "./mission-step-ai-action-handler.js";
import type {
  MissionStepAIExecutionDatabase,
} from "./mission-step-ai-executor.js";
import type {
  MissionTransitionDatabase,
} from "./mission-transitions.js";
import {
  handleMissionStepAIPreparationRequest,
} from "./mission-step-ai-preparation-route.js";
import type {
  MissionStepEventDatabase,
} from "./mission-step-event-store.js";

const API_PREFIX = "/api/v1";
import {
  handleMissionAdvanceRequest,
} from "./mission-advance-route.js";

interface ApiEnvironment {
  ANGUS_FIREBASE_PROJECT_ID: string;
  
  DB: PermissionsDatabase
    & ApprovalDatabase
    & MissionDatabase
    & MissionTransitionDatabase
    & MissionEventDatabase
    & MissionStepDatabase
    & MissionStepAIExecutionDatabase
    & MissionStepEventDatabase;

  GROQ_API_KEY?: string;
  OPENROUTER_API_KEY?: string;
  OPENROUTER_MODEL?: string;
}

function errorResponse(
  code: string,
  message: string,
  status: number
): Response {
  return Response.json(
    { status: "error", code, message },
    { status }
  );
}

const ALLOWED_ORIGIN = "https://gregory-bot-dot.github.io";

function withCors(
  response: Response,
  origin: string | null
): Response {
  const headers = new Headers(response.headers);

  if (origin === ALLOWED_ORIGIN) {
    headers.set("Access-Control-Allow-Origin", ALLOWED_ORIGIN);
    headers.set("Vary", "Origin");
  }

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export default {
  async fetch(
    request: Request,
    env: ApiEnvironment
  ): Promise<Response> {
    const origin = request.headers.get("Origin");
    const url = new URL(request.url);
    const pathname = url.pathname;

    const isMemoryPath =
      pathname === `${API_PREFIX}/memory` ||
      /^\/api\/v1\/memory\/[^/]+$/.test(pathname);

        const isApprovalListPath =
      pathname === `${API_PREFIX}/action-approvals`;

    const isApprovalPath =
      isApprovalListPath ||
      /^\/api\/v1\/action-approvals\/[^/]+\/(decision|execute)$/.test(pathname);
    const isMissionPlanPath =
      pathname === `${API_PREFIX}/missions/plan`;

    const isMissionReadPath =
      pathname === `${API_PREFIX}/missions` ||
      /^\/api\/v1\/missions\/[^/]+(?:\/events)?$/.test(pathname);
    const isMissionPreparationPath =
      /^\/api\/v1\/missions\/[^/]+\/steps\/[^/]+\/execute-ai$/.test(pathname);
const isMissionAdvancePath =
  /^\/api\/v1\/missions\/[^/]+\/advance$/.test(pathname);
    if (
      request.method === "OPTIONS" &&
      (
        pathname === `${API_PREFIX}/requests` ||
        isMemoryPath ||
        isApprovalPath ||
        isMissionPreparationPath ||
        isMissionPlanPath ||
        isMissionReadPath ||
        isMissionAdvancePath
      )
    ) {
      if (origin !== ALLOWED_ORIGIN) {
        return new Response(null, { status: 403 });
      }

      return withCors(
        new Response(null, {
          status: 204,
          headers: {
                                    "Access-Control-Allow-Methods":
              isMemoryPath
                ? "GET, POST, DELETE, OPTIONS"
              : isMissionAdvancePath
  ? "POST, OPTIONS"
               : isMissionPreparationPath
                ? "POST, OPTIONS"
                : isMissionReadPath
                  ? "GET, OPTIONS"
                  : isApprovalListPath
                    ? "GET, POST, OPTIONS"
                    : "POST, OPTIONS",
            "Access-Control-Allow-Headers":
              "Authorization, Content-Type",
            "Access-Control-Max-Age": "86400",
          },
        }),
        origin
      );
    }

    if (
      request.method === "GET" &&
      pathname === `${API_PREFIX}/health`
    ) {
      return withCors(
        Response.json({
          status: "success",
          service: "ANGUS API",
          version: "v1",
        }),
        origin
      );
    }

    if (
      request.method === "POST" &&
      pathname === `${API_PREFIX}/requests`
    ) {
      const identity = await authenticateRequest(request, env);

      if (!identity) {
        return withCors(
          errorResponse(
            "UNAUTHORIZED",
            "Authentification requise.",
            401
          ),
          origin
        );
      }

      let input: RequestInput;

      try {
        input = await request.json() as RequestInput;
      } catch {
        return withCors(
          errorResponse(
            "INVALID_REQUEST",
            "Corps de requête invalide.",
            400
          ),
          origin
        );
      }

      if (
        typeof input.message !== "string" ||
        !input.message.trim() ||
        (
          input.conversationId !== undefined &&
          typeof input.conversationId !== "string"
        )
      ) {
        return withCors(
          errorResponse(
            "INVALID_REQUEST",
            "Message ou conversation invalide.",
            400
          ),
          origin
        );
      }

      let context;

      try {
        context = await buildAuthenticatedContext(
          identity,
          env.DB
        );
      } catch {
        return withCors(
          errorResponse(
            "PERMISSIONS_UNAVAILABLE",
            "Impossible de vérifier les permissions.",
            503
          ),
          origin
        );
      }

      if (!context.permissions.includes("read")) {
        return withCors(
          errorResponse(
            "FORBIDDEN",
            "Permission de lecture non accordée.",
            403
          ),
          origin
        );
      }

      const coreRequest: CoreRequest = {
        requestId: crypto.randomUUID(),
        context,
        message: input.message.trim(),
        ...(input.conversationId
          ? { conversationId: input.conversationId }
          : {}),
        createdAt: new Date().toISOString(),
      };

      const result = processRequest(coreRequest);

      if (result.status === "success") {
        try {
          const provider = createAIProvider(env);
          const fallbackProvider = createFallbackProvider(env);

          const selectedSkills = getSkillsForMessage(
  coreRequest.message,
  context.permissions
);

const selectedTools = getToolsForSkills(
  selectedSkills,
  context.permissions
);

const providerRequest = {
  message: coreRequest.message,
  skills: selectedSkills,
  tools: selectedTools.map((tool) => ({
    id: tool.id,
    name: tool.name,
    description: tool.description,
  })),
};
          let activeProvider = provider;

          try {
            result.message = await provider.generate(providerRequest);
          } catch (error) {
            if (
              !fallbackProvider ||
              !isFallbackEligible(error)
            ) {
              throw error;
            }

            activeProvider = fallbackProvider;
            result.message = await fallbackProvider.generate(
              providerRequest
            );
          }

          result.metadata = {
            ...result.metadata,
            stage: "ai-response",
            provider: activeProvider.id,
            model: activeProvider.model,
          };
        } catch {
          return withCors(
            errorResponse(
              "AI_PROVIDER_UNAVAILABLE",
              "Le moteur IA est momentanément indisponible. Réessaie dans un instant.",
              502
            ),
            origin
          );
        }
      }

      return withCors(Response.json(result), origin);
    }
const missionAdvanceResponse =
  await handleMissionAdvanceRequest(
    request,
    env as unknown as Parameters<
      typeof handleMissionAdvanceRequest
    >[1]
  );

if (missionAdvanceResponse) {
  return withCors(missionAdvanceResponse, origin);
}
    const missionPreparationResponse =
      await handleMissionStepAIPreparationRequest(
        request,
        env as unknown as Parameters<
          typeof handleMissionStepAIPreparationRequest
        >[1]
      );

    if (missionPreparationResponse) {
      return withCors(missionPreparationResponse, origin);
    }
    const missionReadResponse = await handleMissionReadRequest(
      request,
      env
    );

    if (missionReadResponse) {
      return withCors(missionReadResponse, origin);
    }

    const missionPlanResponse = await handleMissionPlanRequest(
      request,
      env
    );

    if (missionPlanResponse) {
      return withCors(missionPlanResponse, origin);
    }

    const actionHandlerRegistry = new ActionHandlerRegistry();

    registerMissionActionHandlers(
      actionHandlerRegistry,
      env.DB
    );

    registerMissionStepActionHandlers(
      actionHandlerRegistry,
      env.DB
    );

    // Le moteur IA n'est enregistré que pour les routes
    // d'exécution d'approbations.
    // Si aucun fournisseur n'est configuré, les autres actions
    // continuent de fonctionner normalement.
    const isActionExecutionPath =
      /^\/api\/v1\/action-approvals\/[^/]+\/execute$/.test(pathname);

    if (isActionExecutionPath) {
      try {
        const provider = createAIProvider(env);
        const fallbackProvider = createFallbackProvider(env);

        registerMissionStepAIActionHandler(
          actionHandlerRegistry,
          env.DB as unknown as MissionStepAIExecutionDatabase,
          provider,
          fallbackProvider
        );
      } catch {
        // Sans fournisseur configuré, l'action IA reste
        // non enregistrée. L'approbation n'est pas consommée.
      }
    }

    const executionResponse = await handleActionExecutionRequest(
      request,
      env,
      actionHandlerRegistry
    );

    if (executionResponse) {
      return withCors(executionResponse, origin);
    }

    const approvalResponse = await handleActionApprovalRequest(
      request,
      env
    );

    if (approvalResponse) {
      return withCors(approvalResponse, origin);
    }

    const memoryResponse = await handleMemoryRequest(
      request,
      env
    );

    if (memoryResponse) {
      return withCors(memoryResponse, origin);
    }

    return withCors(
      errorResponse(
        "NOT_FOUND",
        "Route introuvable.",
        404
      ),
      origin
    );
  },
};
