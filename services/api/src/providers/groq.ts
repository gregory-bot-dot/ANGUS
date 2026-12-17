
import type {
  AIProvider,
  AIProviderRequest,
} from "./types.js";
import { generateGroqResponse } from "../groq.js";

export class GroqProvider implements AIProvider {
  readonly id = "groq";
  readonly model = "openai/gpt-oss-120b";

  constructor(private readonly apiKey: string) {
    if (!apiKey.trim()) {
      throw new Error("Groq API key is required");
    }
  }

  generate(request: AIProviderRequest): Promise<string> {
    return generateGroqResponse(
      request.message,
      this.apiKey,
      request.skills,
      request.mode,
      request.tools ?? [],
      request.history ?? []
    );
  }
}
