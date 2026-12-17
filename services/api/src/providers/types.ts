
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
  | "mission_plan";
export interface ConversationHistoryMessage {
  role: "user" | "assistant";
  content: string;
}
export interface AIProviderRequest {
  message: string;
  history?: readonly ConversationHistoryMessage[];
  skills: readonly SkillInstruction[];
  tools?: readonly ToolInstruction[];
  mode?: AIProviderMode;
}

export interface AIProvider {
  readonly id: string;
  readonly model: string;

  generate(request: AIProviderRequest): Promise<string>;
}
