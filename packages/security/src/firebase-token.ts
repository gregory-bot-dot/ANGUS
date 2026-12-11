
import {
  createRemoteJWKSet,
  jwtVerify,
} from "jose";

import type {
  AuthenticatedIdentity,
} from "../../contracts/src/index.js";

/**
 * Clés publiques Google utilisées pour vérifier
 * les jetons d'identité Firebase.
 */
const FIREBASE_JWKS_URL = new URL(
  "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com"
);

const firebaseKeys = createRemoteJWKSet(
  FIREBASE_JWKS_URL
);

/**
 * Vérifie un jeton Firebase et retourne une identité
 * authentifiée uniquement après validation cryptographique.
 */
export async function verifyFirebaseIdToken(
  token: string,
  projectId: string
): Promise<AuthenticatedIdentity> {
  if (
    typeof token !== "string" ||
    !token.trim() ||
    typeof projectId !== "string" ||
    !projectId.trim()
  ) {
    throw new Error("Jeton ou projet Firebase invalide.");
  }

  const issuer =
    `https://securetoken.google.com/${projectId}`;

  const { payload } = await jwtVerify(
    token,
    firebaseKeys,
    {
      algorithms: ["RS256"],
      audience: projectId,
      issuer,
      requiredClaims: [
        "exp",
        "iat",
        "aud",
        "iss",
        "sub",
        "auth_time",
      ],
    }
  );

  if (
    typeof payload.sub !== "string" ||
    !payload.sub.trim()
  ) {
    throw new Error("Identifiant utilisateur invalide.");
  }

  if (
    typeof payload.auth_time !== "number" ||
    !Number.isFinite(payload.auth_time) ||
    payload.auth_time > Date.now() / 1000
  ) {
    throw new Error("Date d'authentification invalide.");
  }

  return {
    userId: payload.sub,
    issuer,
    authenticatedAt: new Date(
      payload.auth_time * 1000
    ).toISOString(),
  };
}
