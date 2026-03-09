import { chainState, signatureStatuses } from "./state";
import type { SignatureStatus } from "../types/transaction";

export function setConfirmedSignatureStatus(
  signature: string,
): SignatureStatus {
  const status: SignatureStatus = {
    slot: chainState.slot,
    confirmations: null,
    err: null,
    confirmationStatus: "confirmed",
  };

  signatureStatuses.set(signature, status);
  return status;
}

export function getSignatureStatus(signature: string): SignatureStatus | null {
  return signatureStatuses.get(signature) ?? null;
}
