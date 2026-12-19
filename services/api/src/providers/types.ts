
export interface SkillInstruction {
  id?: string;
  name: string;
  description: string;
  instructions: string;
}

export interface ToolInstruction {
  id: string;
  name: string;
  description: string;
}

export type AIProviderMode =
  | "conversation"
  | "mission_plan"
  | "image_analysis"
  | "document_analysis";

export interface ConversationHistoryMessage {
  role: "user" | "assistant";
  content: string;
}

/**
 * Image transmise à un fournisseur multimodal.
 * Les données sont encodées en Base64.
 */
export interface AIProviderImage {
  mimeType: string;
  data: string;
  name?: string;
}

export interface AIProviderRequest {
  message: string;
  history?: readonly ConversationHistoryMessage[];
  skills: readonly SkillInstruction[];
  tools?: readonly ToolInstruction[];
  mode?: AIProviderMode;

  /**
   * Images facultatives pour les analyses visuelles.
   */
  images?: readonly AIProviderImage[];
    /**
   * Résultats de recherche Internet transmis au modèle IA.
   */
  webSearchContext?: string;
}

export interface AIProvider {
  readonly id: string;
  readonly model: string;

  generate(request: AIProviderRequest): Promise<string>;
}
