export interface SkillInstruction {
  name: string;
  description: string;
  instructions: string;
}

export interface AIProviderRequest {
  message: string;
  skills: readonly SkillInstruction[];
}

export interface AIProvider {
  readonly id: string;
  readonly model: string;

  generate(request: AIProviderRequest): Promise<string>;
}