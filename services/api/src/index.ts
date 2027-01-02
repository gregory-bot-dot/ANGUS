import type {
  CoreRequest,
  RequestInput,
} from "../../../packages/contracts/src/index.js";
import { processRequest } from "../../../packages/core/src/index.js";
import {
  getSkillsForMessage,
  getToolsForSkills,
} from "../../../packages/core/src/skills.js";
import { AIHubProvider } from "./providers/ai-hub.js";
import { shouldSearchWeb } from "./web-search-intent.js";
import { searchWithTavily, type TavilySearchResult } from "./tavily-search.js";
import { createAIHubResearch } from "./ai-hub-research.js";
import { parseWorkMode, workModeMessage, usableResearchSources } from "./work-mode.js";
import { buildAIHubServiceContext, creativeDiscoveryEvidence } from "./ai-hub-services.js";
import { authenticateRequest } from "./auth.js";
import { buildAuthenticatedContext } from "./context.js";
import type { PermissionsDatabase } from "./permissions.js";
import type { ApprovalDatabase } from "./action-approvals.js";
import type { MissionDatabase } from "./mission-store.js";
import type { ProjectDatabase } from "./project-store.js";
import type {
  MissionEventDatabase,
} from "./mission-event-store.js";
import type {
  MissionStepDatabase,
} from "./mission-step-store.js";
import {
  handleMemoryRequest,
} from "./memory-routes.js";
import { handleProjectRequest } from "./project-routes.js";
import {
  handleProviderConnectionRequest,
} from "./provider-connection-routes.js";
import type {
  ProviderConnectionDatabase,
} from "./provider-connection-store.js";
import {
  handleGitHubRepositoryRequest,
} from "./github-repository-routes.js";
import {
  handleGitHubRepositoryTreeRequest,
} from "./github-repository-tree-routes.js";
import {
  handleGitHubRepositoryFileRequest,
} from "./github-repository-file-routes.js";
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
import {
  handleMissionAdvanceRequest,
} from "./mission-advance-route.js";
import { handleMissionInputRequest } from "./mission-input-route.js";
import { parseActionProposal } from "./action-proposal.js";
import {
  registerGitHubRepositoryActionHandler,
} from "./github-repository-action-handler.js";
import {
  getConversationHistory,
  saveConversationMessage,
} from "./conversation-store.js";
import type {
  ConversationDatabase,
} from "./conversation-store.js";
import { handleMissionJobRequest, processMissionJob, type MissionJobMessage } from "./mission-job-route.js";
import { handleBusinessHubDaily, handleBusinessHubAssist } from "./business-hub-route.js";
import { handleStudioText } from "./studio-text-route.js";
const API_PREFIX = "/api/v1";
interface ApiEnvironment {
  ANGUS_FIREBASE_PROJECT_ID: string;
  DB: PermissionsDatabase
    & ProviderConnectionDatabase
    & ApprovalDatabase
    & MissionDatabase
    & MissionTransitionDatabase
    & MissionEventDatabase
    & MissionStepDatabase
    & MissionStepAIExecutionDatabase
    & MissionStepEventDatabase
    & ConversationDatabase
    & ProjectDatabase;
  GROQ_API_KEY?: string;
  OPENROUTER_API_KEY?: string;
  OPENROUTER_MODEL?: string;
  AI_PROVIDER_ENCRYPTION_KEY?: string;
  AI_HUB_API_URL?: string;
  AI_HUB_SERVICE_TOKEN?: string;
  BUSINESS_HUB_ENABLED?: string;
  BUSINESS_HUB_TOKEN?: string;
  BUSINESS_HUB_OWNER_UID?: string;
  BUSINESS_HUB_FREE_ONLY_CONFIRMED?: string;
  BUSINESS_HUB_TAVILY_FREE_CONFIRMED?: string;
  GITHUB_APP_ID?: string;
  GITHUB_INSTALLATION_ID?: string;
  GITHUB_APP_PRIVATE_KEY?: string;
  GITHUB_TARGET_BRANCH?: string;
  MISSION_QUEUE?: { send(message: MissionJobMessage, options?: { delaySeconds?: number }): Promise<void> };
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
    if (pathname === `${API_PREFIX}/apps/business-hub/daily`) return handleBusinessHubDaily(request, env);
    if (pathname === `${API_PREFIX}/apps/business-hub/assist`) return handleBusinessHubAssist(request, env);
    const isStudioTextPath = pathname === `${API_PREFIX}/apps/studio/text`;
    const isMemoryPath =
      pathname === `${API_PREFIX}/memory` ||
      /^\/api\/v1\/memory\/[^/]+$/.test(pathname);
    const isProjectPath =
      pathname === `${API_PREFIX}/projects` ||
      /^\/api\/v1\/projects\/[^/]+$/.test(pathname);
    const isProviderConnectionPath =
      pathname === `${API_PREFIX}/provider-connections` ||
      /^\/api\/v1\/provider-connections\/[^/]+(?:\/test)?$/.test(pathname);
    const isGitHubRepositoriesPath =
      pathname === `${API_PREFIX}/github/repositories`;
    const isGitHubRepositoryTreePath =
      /^\/api\/v1\/github\/repositories\/[^/]+\/[^/]+\/tree$/.test(pathname);
    const isGitHubRepositoryFilePath =
      /^\/api\/v1\/github\/repositories\/[^/]+\/[^/]+\/file$/.test(pathname);
    const isApprovalListPath =
      pathname === `${API_PREFIX}/action-approvals`;
    const isApprovalPath =
      isApprovalListPath ||
      /^\/api\/v1\/action-approvals\/[^/]+\/(decision|execute)$/.test(pathname);
    const isMissionPlanPath =
      pathname === `${API_PREFIX}/missions/plan`;
    const isMissionReadPath =
      pathname === `${API_PREFIX}/missions` ||
      /^\/api\/v1\/missions\/(?!plan$)[^/]+(?:\/events)?$/.test(pathname);
    const isMissionPreparationPath =
      /^\/api\/v1\/missions\/[^/]+\/steps\/[^/]+\/execute-ai$/.test(pathname);
    const isMissionAdvancePath =
      /^\/api\/v1\/missions\/[^/]+\/advance$/.test(pathname);
    const isMissionJobPath = /^\/api\/v1\/missions\/[^/]+\/job$/.test(pathname);
    const isMissionInputPath =
      /^\/api\/v1\/missions\/[^/]+\/steps\/[^/]+\/answer$/.test(pathname);
    if (
      request.method === "OPTIONS" &&
      (
        pathname === `${API_PREFIX}/requests` ||
        isStudioTextPath ||
        isMemoryPath ||
        isProjectPath ||
        isProviderConnectionPath ||
        isGitHubRepositoriesPath ||
        isGitHubRepositoryTreePath ||
        isGitHubRepositoryFilePath ||
        isApprovalPath ||
        isMissionPreparationPath ||
        isMissionPlanPath ||
        isMissionReadPath ||
        isMissionAdvancePath ||
        isMissionJobPath ||
        isMissionInputPath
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
              (isGitHubRepositoriesPath || isGitHubRepositoryTreePath || isGitHubRepositoryFilePath)
                ? "GET, OPTIONS"
                : isProviderConnectionPath
                  ? "GET, POST, PATCH, DELETE, OPTIONS"
                  : isMemoryPath
                    ? "GET, POST, DELETE, OPTIONS"
                    : isProjectPath
                      ? "GET, POST, PUT, OPTIONS"
                      : isMissionJobPath ? "GET, POST, OPTIONS"
                      : isMissionAdvancePath || isMissionInputPath || isMissionPreparationPath || isMissionPlanPath
                        ? "POST, OPTIONS"
                        : isMissionReadPath
                          ? "GET, DELETE, OPTIONS"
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
    if (isStudioTextPath) {
      return withCors(await handleStudioText(request, {
        async authorize(req) {
          const identity = await authenticateRequest(req, env);
          if (!identity) return null;
          const context = await buildAuthenticatedContext(identity, env.DB);
          return { userId: identity.userId, canRead: context.permissions.includes("read") };
        },
        async complete(userId, message) {
          // Use the dedicated Studio zero-price route; never invoke the general
          // chat router, local providers, tools, memory or any paid fallback.
          const provider = new AIHubProvider(env, userId, "studio");
          const text = await provider.generate({
            mode: "conversation", message, history: [], skills: [], tools: [],
            webSearchContext: "", images: []
          });
          return { text, provider: provider.id, model: provider.model, billingPolicy: "free-only" };
        }
      }), origin);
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
        const body = await request.text();
        const bodySize = new TextEncoder().encode(body).byteLength;
        if (bodySize > 8_000_000) {
          return withCors(
            errorResponse(
              "INVALID_REQUEST",
              "Requête trop volumineuse (8 Mo maximum).",
              413
            ),
            origin
          );
        }
        input = JSON.parse(body) as RequestInput;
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
      if (!input || typeof input !== "object" || Array.isArray(input)) {
        return withCors(errorResponse("INVALID_REQUEST", "Corps de requête invalide.", 400), origin);
      }
      const workMode = parseWorkMode(input.workMode);
      if (!workMode) {
        return withCors(errorResponse("INVALID_WORK_MODE", "Mode inconnu. Pour une mission, utilise le planificateur.", 400), origin);
      }
      const images = input.images ?? [];
      const allowedImageTypes = [
        "image/jpeg",
        "image/png",
        "image/webp",
      ];
      const totalImageDataLength = Array.isArray(images)
        ? images.reduce(
            (total, image) =>
              total +
              (typeof image?.data === "string"
                ? image.data.length
                : 0),
            0
          )
        : 0;
      if (
        !Array.isArray(images) ||
        images.length > 3 ||
        totalImageDataLength > 7_000_000 ||
        images.some((image) =>
          !image ||
          !allowedImageTypes.includes(image.mimeType) ||
          typeof image.data !== "string" ||
          !image.data
        )
      ) {
        return withCors(
          errorResponse(
            "INVALID_REQUEST",
            "Images invalides : 3 images maximum et 5 Mo au total.",
            400
          ),
          origin
        );
      }
      if (
        typeof input.message !== "string" ||
        !input.message.trim()
      ) {
        return withCors(
          errorResponse(
            "INVALID_REQUEST",
            "Le message ne peut pas être vide.",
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
      const conversationId =
        input.conversationId || crypto.randomUUID();
      const coreRequest: CoreRequest = {
        requestId: crypto.randomUUID(),
        context,
        message: input.message.trim(),
        conversationId,
        createdAt: new Date().toISOString(),
      };
      const result = processRequest(coreRequest);
      if (result.status === "success") {
        try {
          const provider = new AIHubProvider(env, identity.userId);
          const selectedSkills = workMode === "assistant" ? getSkillsForMessage(
            coreRequest.message,
            context.permissions
          ) : [];
          const selectedTools = workMode === "assistant" ? getToolsForSkills(
            selectedSkills,
            context.permissions
          ) : [];
          const conversationHistory =
            await getConversationHistory(
              env.DB,
              identity.userId,
              conversationId
            );
          await saveConversationMessage(
            env.DB,
            identity.userId,
            conversationId,
            "user",
            coreRequest.message
          );
          let webSearchContext = "";
          let researchSources: TavilySearchResult[] = [];

          const creativeDraft = coreRequest.message.startsWith("WHAT IF LAB — atelier d’écriture.");
          const creativeDiscovery = coreRequest.message.startsWith("WHAT_IF_LAB_DISCOVERY_V1\n");
          if (workMode === "research") {
            try {
              const research = createAIHubResearch(env, (query, options) => searchWithTavily(env.DB, identity.userId, env, query, options));
              researchSources = usableResearchSources(await research.search(coreRequest.message.slice(0, 1000)));
            } catch {
              return withCors(errorResponse("RESEARCH_UNAVAILABLE", "La recherche via AI HUB est indisponible. Aucune synthèse non vérifiée n’a été générée.", 503), origin);
            }
            if (!researchSources.length) {
              return withCors(errorResponse("RESEARCH_EMPTY", "Aucune source exploitable trouvée. Précise la recherche et réessaie.", 422), origin);
            }
            webSearchContext = researchSources.map((item, index) => [
              `SOURCE ${index + 1}`,
              `Titre : ${item.title}`,
              `URL : ${item.url}`,
              `Date : ${item.publishedDate ?? "Non précisée"}`,
              `Contenu : ${item.content.slice(0, 1200)}`,
            ].join("\n")).join("\n\n");
          } else if (workMode === "assistant" && !creativeDraft && !creativeDiscovery && shouldSearchWeb(coreRequest.message)) {
            try {
              const searchResults = await searchWithTavily(
                env.DB,
                identity.userId,
                env,
                coreRequest.message,
              );

              webSearchContext = searchResults.length
                ? searchResults.map((item, index) => [
                    `SOURCE ${index + 1}`,
                    `Titre : ${item.title}`,
                    `URL : ${item.url}`,
                    `Date : ${item.publishedDate ?? "Non précisée"}`,
                    `Contenu : ${item.content.slice(0, 1200)}`,
                  ].join("\n")).join("\n\n")
                : "Aucun résultat pertinent trouvé par Tavily.";
            } catch {
              webSearchContext =
                "La recherche Internet n'a pas pu aboutir. " +
                "Ne prétends pas avoir consulté des sources récentes.";
            }
          }
          const externalServiceContext = workMode !== "assistant" || creativeDraft ? "" : await buildAIHubServiceContext(
            coreRequest.message,
            env,
          );
          if (externalServiceContext) {
            webSearchContext = [webSearchContext, externalServiceContext]
              .filter(Boolean)
              .join("\n\n");
          }
          const providerRequest = {
            message: workModeMessage(workMode, coreRequest.message),
            mode: images.length > 0
              ? ("image_analysis" as const)
              : ("conversation" as const),
            images,
            webSearchContext,
            skills: selectedSkills,
            tools: selectedTools.map((tool) => ({
              id: tool.id,
              name: tool.name,
              description: tool.description,
            })),
            history: workMode === "flash" ? conversationHistory.slice(-4) : conversationHistory,
          };
          const activeProvider = provider;
          result.message = await provider.generate(providerRequest);
          let actionProposalMetadata:
            | Record<string, unknown>
            | undefined;
          let proposal: ReturnType<typeof parseActionProposal> = null;
          try {
            proposal = parseActionProposal(result.message);
          } catch {
            result.message =
              "Je n'ai pas pu valider la proposition d'action. Aucune action n'a été transmise.";
            actionProposalMetadata = {
              status: "rejected",
              reason: "invalid_proposal",
            };
          }
          if (proposal) {
            const authorizedTool = selectedTools.some(
              (tool) => tool.id === proposal.toolId
            );
            if (!authorizedTool) {
              result.message =
                "Je ne peux pas proposer cette action : l'outil n'est pas autorisé pour cette demande.";
              actionProposalMetadata = {
                status: "rejected",
                reason: "tool_not_authorized",
              };
            } else {
              const approvalRequest = new Request(
                new URL(
                  `${API_PREFIX}/action-approvals`,
                  request.url
                ),
                {
                  method: "POST",
                  headers: {
                    Authorization:
                      request.headers.get("Authorization") ?? "",
                    "Content-Type": "application/json",
                  },
                  body: JSON.stringify({
                    toolId: proposal.toolId,
                    payload: proposal.payload,
                  }),
                }
              );
              const approvalResponse =
                await handleActionApprovalRequest(
                  approvalRequest,
                  env
                );
              if (
                !approvalResponse ||
                approvalResponse.status !== 201
              ) {
                const approvalError = approvalResponse
                  ? await approvalResponse.json() as {
                      code?: unknown;
                      message?: unknown;
                    }
                  : null;
                result.message =
                  typeof approvalError?.message === "string"
                    ? approvalError.message
                    : "La demande d'approbation n'a pas pu être créée.";
                actionProposalMetadata = {
                  status: "rejected",
                  ...(typeof approvalError?.code === "string"
                    ? { code: approvalError.code }
                    : {}),
                };
              } else {
                const approvalData =
                  await approvalResponse.json() as {
                    approval?: unknown;
                  };
                result.message =
                  proposal.explanation ??
                  "Une action est proposée et attend votre approbation.";
                actionProposalMetadata = {
                  status: "pending_approval",
                  approval: approvalData.approval ?? null,
                };
              }
            }
          }
          result.metadata = {
            ...result.metadata,
            ...(input.workMode !== undefined ? { workMode } : {}),
            ...(workMode === "research" ? { researchSources: researchSources.map(({title,url,publishedDate}) => ({title,url,publishedDate})) } : {}),
            stage: "ai-response",
            provider: activeProvider.id,
            model: activeProvider.model,
            ...(coreRequest.message.startsWith("WHAT_IF_LAB_DISCOVERY_V1\n") ? { creativeEvidence: creativeDiscoveryEvidence(coreRequest.message, externalServiceContext) ?? [] } : {}),
            ...(actionProposalMetadata
              ? { actionProposal: actionProposalMetadata }
              : {}),
          };
          if (workMode === "research") {
            result.message += "\n\nSources recueillies :\n" + researchSources.map((source, i) => `[Source ${i + 1}] ${source.title} — ${source.url}`).join("\n");
          }
          await saveConversationMessage(
            env.DB,
            identity.userId,
            conversationId,
            "assistant",
            result.message
          );
        } catch (error) {
          console.error(
            "[ANGUS] Erreur pendant le traitement de la demande IA :",
            error
          );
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
      return withCors(
        Response.json({
          ...result,
          conversationId,
        }),
        origin
      );
    }
    const providerConnectionResponse =
      await handleProviderConnectionRequest(request, env);
    if (providerConnectionResponse) {
      return withCors(providerConnectionResponse, origin);
    }
    const projectResponse = await handleProjectRequest(
      request,
      env
    );
    if (projectResponse) {
      return withCors(projectResponse, origin);
    }
    const githubRepositoriesResponse =
      await handleGitHubRepositoryRequest(request, env);
    if (githubRepositoriesResponse) {
      return withCors(githubRepositoriesResponse, origin);
    }
    const githubRepositoryTreeResponse =
      await handleGitHubRepositoryTreeRequest(request, env);
    if (githubRepositoryTreeResponse) {
      return withCors(githubRepositoryTreeResponse, origin);
    }
    const githubRepositoryFileResponse =
      await handleGitHubRepositoryFileRequest(request, env);
    if (githubRepositoryFileResponse) {
      return withCors(githubRepositoryFileResponse, origin);
    }
    const missionJobResponse = await handleMissionJobRequest(request, env);
    if (missionJobResponse) return withCors(missionJobResponse, origin);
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
    const missionInputResponse = await handleMissionInputRequest(
      request,
      env as unknown as Parameters<typeof handleMissionInputRequest>[1]
    );
    if (missionInputResponse) {
      return withCors(missionInputResponse, origin);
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
    const isActionExecutionPath =
      /^\/api\/v1\/action-approvals\/[^/]+\/execute$/.test(pathname);
    if (isActionExecutionPath) {
      if (
        typeof env.GITHUB_APP_ID === "string" &&
        env.GITHUB_APP_ID.trim() &&
        typeof env.GITHUB_INSTALLATION_ID === "string" &&
        env.GITHUB_INSTALLATION_ID.trim() &&
        typeof env.GITHUB_APP_PRIVATE_KEY === "string" &&
        env.GITHUB_APP_PRIVATE_KEY.trim() &&
        typeof env.GITHUB_TARGET_BRANCH === "string" &&
        env.GITHUB_TARGET_BRANCH.trim()
      ) {
        registerGitHubRepositoryActionHandler(
          actionHandlerRegistry,
          env
        );
      }
      // On charge les fournisseurs liés à l'utilisateur authentifié
      // avant l'exécution : si aucun fournisseur n'est disponible,
      // le gestionnaire IA reste absent et l'approbation n'est pas consommée.
      const executionIdentity = await authenticateRequest(
        request,
        env
      );
      if (executionIdentity) {
        try {
          const provider = new AIHubProvider(env, executionIdentity.userId);
          registerMissionStepAIActionHandler(
            actionHandlerRegistry,
            env.DB,
            provider,
            null
          );
        } catch {
          // Sans fournisseur disponible, l'action IA reste
          // non enregistrée. L'approbation n'est pas consommée.
        }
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
  async queue(batch: { messages: readonly { body: MissionJobMessage; ack(): void; retry(): void }[] }, env: ApiEnvironment): Promise<void> {
    for (const message of batch.messages) {
      try {
        await processMissionJob(env, message.body);
        message.ack();
      } catch {
        message.retry(); // DB/queue transport failure; atomic claim prevents replay.
      }
    }
  },
};

