
export class ProviderError extends Error {
  constructor(
    public readonly provider: string,
    public readonly status: number,
    public readonly detail?: string,
    public readonly retryAfterMs?: number
  ) {
    super(`${provider} request failed with status ${status}${detail ? ": " + detail : ""}`);
    this.name = "ProviderError";
  }
}

export function isFallbackEligible(error: unknown): boolean {
  if (error instanceof ProviderError) {
    return (
      error.status === 408 ||
      error.status === 429 ||
      (error.status >= 500 && error.status <= 599)
    );
  }

  return (
    error instanceof TypeError ||
    (error instanceof Error && error.name === "TimeoutError")
  );
}
