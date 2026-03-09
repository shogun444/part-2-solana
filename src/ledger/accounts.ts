import { PublicKey } from "@solana/web3.js";
import type { Account } from "../types/account";
import {
  accounts,
  getRentExemptionLamports,
  makeEmptyAccount,
  pubkeyToString,
} from "./state";

export function getAccount(pubkey: string | PublicKey): Account | null {
  return accounts.get(pubkeyToString(pubkey)) ?? null;
}

export function getOrCreateAccount(pubkey: string | PublicKey): Account {
  const key = pubkeyToString(pubkey);
  const existing = accounts.get(key);
  if (existing) {
    return existing;
  }

  const created = makeEmptyAccount(key);
  accounts.set(key, created);
  return created;
}

export function setAccount(account: Account): void {
  accounts.set(pubkeyToString(account.pubkey), account);
}

export function deleteAccount(pubkey: string | PublicKey): void {
  accounts.delete(pubkeyToString(pubkey));
}

export function transferLamports(
  fromPubkey: string | PublicKey,
  toPubkey: string | PublicKey,
  lamports: number,
): void {
  if (!Number.isFinite(lamports) || lamports < 0) {
    throw new Error("invalid lamport amount");
  }

  const from = getOrCreateAccount(fromPubkey);
  const to = getOrCreateAccount(toPubkey);

  if (from.lamports < lamports) {
    throw new Error("insufficient funds");
  }

  from.lamports -= lamports;
  to.lamports += lamports;
}

export function ensureRentFunded(account: Account): void {
  const min = getRentExemptionLamports(account.data.length);
  if (account.lamports < min) {
    account.lamports = min;
  }
}

export function accountInfoResponseValue(account: Account | null): unknown {
  if (!account) {
    return null;
  }

  return {
    data: [account.data.toString("base64"), "base64"],
    executable: account.executable,
    lamports: account.lamports,
    owner: account.owner,
    rentEpoch: account.rentEpoch,
    space: account.data.length,
  };
}

export function decodePubkeyBytes32(buf: Buffer, offset: number): string {
  return new PublicKey(buf.subarray(offset, offset + 32)).toBase58();
}
