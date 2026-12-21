
const consumedProofs = new WeakSet<object>();

declare const approvalProofBrand: unique symbol;

/**
 * Preuve opaque créée uniquement après consommation
 * effective d'une approbation par le circuit serveur.
 */
export interface ConsumedApprovalProof {
  readonly [approvalProofBrand]: true;
}

/**
 * Réservé au module qui gère les approbations.
 * Ne pas exporter cette fonction.
 */
export function registerConsumedApproval(): ConsumedApprovalProof {
  const proof = Object.freeze({});

  consumedProofs.add(proof);

  return proof as ConsumedApprovalProof;
}

/**
 * Vérifie l'identité réelle de la preuve.
 * Un objet recréé ou copié est refusé.
 */
export function isConsumedApprovalProof(
  value: unknown
): value is ConsumedApprovalProof {
  return (
    typeof value === "object" &&
    value !== null &&
    consumedProofs.has(value)
  );
}
