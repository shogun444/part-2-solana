import { PublicKey } from "@solana/web3.js";
import type { Account } from "../types/account";
import type { SignatureStatus } from "../types/transaction";

export const SYSTEM_PROGRAM_ID = "11111111111111111111111111111111";
export const TOKEN_PROGRAM_ID = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
export const ATA_PROGRAM_ID = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL";

export const chainState = {
  slot: 0,
  blockHeight: 0,
};

export const accounts: Map<string, Account> = new Map<string, Account>();
export const issuedBlockhashes: Set<string> = new Set<string>();
export const signatureStatuses: Map<string, SignatureStatus> = new Map<
  string,
  SignatureStatus
>();

export function incrementSlotAndBlockHeight(): void {
  chainState.slot += 1;
  chainState.blockHeight += 1;
}

export function getRentExemptionLamports(dataLen: number): number {
  // Simplified deterministic in-memory rent model.
  return Math.max(1, Math.floor(dataLen) * 10);
}

export function makeEmptyAccount(
  pubkey: string,
  owner = SYSTEM_PROGRAM_ID,
): Account {
  return {
    pubkey,
    lamports: 0,
    owner,
    data: Buffer.alloc(0),
    executable: false,
    rentEpoch: 0,
  };
}

export function pubkeyToString(input: string | PublicKey | Uint8Array): string {
  if (typeof input === "string") {
    return input;
  }
  if (input instanceof PublicKey) {
    return input.toBase58();
  }
  return new PublicKey(input).toBase58();
}
