import type { AuthenticatedIdentity } from "../../../packages/contracts/src/index.js";
import { verifyFirebaseIdToken } from "../../../packages/security/src/index.js";

export interface ApiEnvironment {
  ANGUS_FIREBASE_PROJECT_ID: string;
}

/**
 * Authentifie une requête à partir de son jeton Firebase.
 * Retourne null si le jeton ou la configuration est invalide.
 */
export async function authenticateRequest(
  request: Request,
  env: ApiEnvironment
): Promise<AuthenticatedIdentity | null> {
  const authorization = request.headers.get("Authorization");
  const match = authorization?.match(/^Bearer\s+(.+)$/i);

  if (!match || !env.ANGUS_FIREBASE_PROJECT_ID?.trim()) {
    return null;
  }

  const token = match[1].trim();

  if (!token) {
    return null;
  }

  try {
    return await verifyFirebaseIdToken(
      token,
      env.ANGUS_FIREBASE_PROJECT_ID
    );
  } catch {
    return null;
  }
}
