
import type { JsonValue } from "./action-approvals.js";

export interface ActionProposal {
  type: "action_proposal";
  toolId: string;
  payload: { [key: string]: JsonValue };
  explanation?: string;
}

const PROPOSAL_MARKER = "ANGUS_ACTION_PROPOSAL";
const MAX_PROPOSAL_BYTES = 32 * 1024;
const MAX_DEPTH = 12;
const MAX_NODES = 1000;

const TOOL_ID_PATTERN =
  /^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*$/;

function isJsonValue(
  value: unknown,
  depth = 0,
  counter = { nodes: 0 }
): value is JsonValue {
  counter.nodes++;

  if (
    counter.nodes > MAX_NODES ||
    depth > MAX_DEPTH
  ) {
    return false;
  }

  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean"
  ) {
    return true;
  }

  if (typeof value === "number") {
    return Number.isFinite(value);
  }

  if (Array.isArray(value)) {
    return value.every((item) =>
      isJsonValue(item, depth + 1, counter)
    );
  }

  if (typeof value !== "object") {
    return false;
  }

  return Object.entries(value).every(
    ([key, item]) =>
      key !== "__proto__" &&
      key !== "constructor" &&
      key !== "prototype" &&
      isJsonValue(item, depth + 1, counter)
  );
}

export function parseActionProposal(
  content: string
): ActionProposal | null {
  if (typeof content !== "string") {
    throw new Error("Réponse IA invalide.");
  }

  const trimmed = content.trim();

  if (!trimmed.startsWith(PROPOSAL_MARKER)) {
    return null;
  }

  const json = trimmed
    .slice(PROPOSAL_MARKER.length)
    .trim();

  const bytes = new TextEncoder().encode(json);

  if (
    !json ||
    bytes.byteLength > MAX_PROPOSAL_BYTES
  ) {
    throw new Error(
      "Proposition d'action vide ou trop volumineuse."
    );
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error(
      "Format JSON de proposition invalide."
    );
  }

  if (
    !parsed ||
    typeof parsed !== "object" ||
    Array.isArray(parsed)
  ) {
    throw new Error(
      "La proposition doit être un objet JSON."
    );
  }

  const proposal = parsed as Record<string, unknown>;

  const allowedKeys = [
    "type",
    "toolId",
    "payload",
    "explanation",
  ];

  if (
    Object.keys(proposal).some(
      (key) => !allowedKeys.includes(key)
    )
  ) {
    throw new Error(
      "La proposition contient des champs inconnus."
    );
  }

  if (proposal.type !== "action_proposal") {
    throw new Error(
      "Type de proposition invalide."
    );
  }

  if (
    typeof proposal.toolId !== "string" ||
    !TOOL_ID_PATTERN.test(proposal.toolId)
  ) {
    throw new Error(
      "Identifiant d'outil invalide."
    );
  }

  if (
    !proposal.payload ||
    typeof proposal.payload !== "object" ||
    Array.isArray(proposal.payload) ||
    !isJsonValue(proposal.payload)
  ) {
    throw new Error(
      "Contenu de proposition invalide."
    );
  }

  if (
    proposal.explanation !== undefined &&
    (
      typeof proposal.explanation !== "string" ||
      proposal.explanation.length > 2000
    )
  ) {
    throw new Error(
      "Explication de proposition invalide."
    );
  }

  return {
    type: "action_proposal",
    toolId: proposal.toolId,
    payload: proposal.payload as {
      [key: string]: JsonValue;
    },
    ...(proposal.explanation !== undefined
      ? { explanation: proposal.explanation }
      : {}),
  };
}
