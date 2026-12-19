
import type {
  AIProvider,
  AIProviderRequest,
} from "./types.js";
import { generateGroqResponse } from "../groq.js";

export class GroqProvider implements AIProvider {
  readonly id = "groq";
  readonly model: string;

  constructor(
    private readonly apiKey: string,
    model = "openai/gpt-oss-120b",
  ) {
    if (!apiKey.trim()) {
      throw new Error("Groq API key is required");
    }

    this.model = model;
  }

  generate(request: AIProviderRequest): Promise<string> {
    return generateGroqResponse(
      request.message,
      this.apiKey,
      request.skills,
      request.mode,
      request.tools ?? [],
      request.history ?? [],
      this.model,
      request.images ?? [],
      request.webSearchContext,
    );
  }
}
