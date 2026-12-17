
import type { PermissionLevel } from "../../contracts/src/index.js";

export type ToolInputType =
  | "string"
  | "number"
  | "boolean";

export interface ToolInputField {
  type: ToolInputType;
  required: boolean;
  description: string;
  maxLength?: number;
}

export interface ToolManifest {
  id: string;
  name: string;
  description: string;
  requiredPermissions: PermissionLevel[];
  inputSchema: Record<string, ToolInputField>;
}

export interface ToolValidationResult {
  valid: boolean;
  errors: string[];
}

const TOOL_ID_PATTERN =
  /^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*$/;

const ALLOWED_PERMISSIONS: PermissionLevel[] = [
  "read",
  "prepare",
  "modify",
  "sensitive",
];

const ALLOWED_INPUT_TYPES: ToolInputType[] = [
  "string",
  "number",
  "boolean",
];

const ALLOWED_FIELD_KEYS = [
  "type",
  "required",
  "description",
  "maxLength",
];

export function validateToolManifest(
  value: unknown
): ToolValidationResult {
  const errors: string[] = [];

  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value)
  ) {
    return {
      valid: false,
      errors: ["Définition d'outil invalide."],
    };
  }

  const tool = value as Record<string, unknown>;

  if (
    typeof tool.id !== "string" ||
    !TOOL_ID_PATTERN.test(tool.id)
  ) {
    errors.push("Identifiant d'outil invalide.");
  }

  if (
    typeof tool.name !== "string" ||
    !tool.name.trim()
  ) {
    errors.push("Nom de l'outil obligatoire.");
  }

  if (
    typeof tool.description !== "string" ||
    !tool.description.trim()
  ) {
    errors.push("Description de l'outil obligatoire.");
  }

  if (
    !Array.isArray(tool.requiredPermissions) ||
    tool.requiredPermissions.length === 0 ||
    !tool.requiredPermissions.every(
      (permission) =>
        ALLOWED_PERMISSIONS.includes(
          permission as PermissionLevel
        )
    ) ||
    new Set(tool.requiredPermissions).size !==
      tool.requiredPermissions.length
  ) {
    errors.push("Permissions de l'outil invalides.");
  }

  if (
    !tool.inputSchema ||
    typeof tool.inputSchema !== "object" ||
    Array.isArray(tool.inputSchema)
  ) {
    errors.push("Schéma d'entrée de l'outil invalide.");
  } else {
    const schema = tool.inputSchema as Record<
      string,
      unknown
    >;

    if (Object.keys(schema).length > 50) {
      errors.push(
        "Un outil ne peut pas définir plus de 50 paramètres."
      );
    }

    for (const [fieldName, rawField] of Object.entries(schema)) {
      if (
        !/^[a-zA-Z][a-zA-Z0-9_]*$/.test(fieldName) ||
        !rawField ||
        typeof rawField !== "object" ||
        Array.isArray(rawField)
      ) {
        errors.push(`Champ invalide : ${fieldName}.`);
        continue;
      }

      const field = rawField as Record<string, unknown>;

      if (
        Object.keys(field).some(
          (key) => !ALLOWED_FIELD_KEYS.includes(key)
        )
      ) {
        errors.push(
          `Propriété non autorisée pour ${fieldName}.`
        );
      }

      if (
        !ALLOWED_INPUT_TYPES.includes(
          field.type as ToolInputType
        )
      ) {
        errors.push(`Type invalide pour ${fieldName}.`);
      }

      if (typeof field.required !== "boolean") {
        errors.push(
          `Indicateur required invalide pour ${fieldName}.`
        );
      }

      if (
        typeof field.description !== "string" ||
        !field.description.trim() ||
        field.description.length > 500
      ) {
        errors.push(
          `Description obligatoire pour ${fieldName}.`
        );
      }

      if (
        field.maxLength !== undefined &&
        (
          field.type !== "string" ||
          !Number.isInteger(field.maxLength) ||
          (field.maxLength as number) < 1 ||
          (field.maxLength as number) > 10000
        )
      ) {
        errors.push(
          `Longueur maximale invalide pour ${fieldName}.`
        );
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

export function validateToolInput(
  tool: ToolManifest,
  payload: unknown
): ToolValidationResult {
  const errors: string[] = [];

  if (
    !payload ||
    typeof payload !== "object" ||
    Array.isArray(payload)
  ) {
    return {
      valid: false,
      errors: [
        "Les paramètres de l'outil doivent être un objet.",
      ],
    };
  }

  const input = payload as Record<string, unknown>;
  const schema = tool.inputSchema;

  for (const fieldName of Object.keys(input)) {
    if (
      !Object.prototype.hasOwnProperty.call(
        schema,
        fieldName
      )
    ) {
      errors.push(
        `Paramètre non autorisé : ${fieldName}.`
      );
    }
  }

  for (const [fieldName, field] of Object.entries(schema)) {
    const value = input[fieldName];

    if (value === undefined) {
      if (field.required) {
        errors.push(
          `Paramètre obligatoire absent : ${fieldName}.`
        );
      }

      continue;
    }

    if (field.type === "string") {
      if (
        typeof value !== "string" ||
        !value.trim() ||
        (
          field.maxLength !== undefined &&
          value.length > field.maxLength
        )
      ) {
        errors.push(
          `Paramètre texte invalide : ${fieldName}.`
        );
      }

      continue;
    }

    if (field.type === "number") {
      if (
        typeof value !== "number" ||
        !Number.isFinite(value)
      ) {
        errors.push(
          `Paramètre numérique invalide : ${fieldName}.`
        );
      }

      continue;
    }

    if (
      field.type === "boolean" &&
      typeof value !== "boolean"
    ) {
      errors.push(
        `Paramètre booléen invalide : ${fieldName}.`
      );
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}
