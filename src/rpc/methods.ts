import crypto from "crypto";
import bs58 from "bs58";
import { PublicKey } from "@solana/web3.js";
import type { RpcMethodMap } from "./types";
import {
  accounts,
  chainState,
  getRentExemptionLamports,
  TOKEN_PROGRAM_ID,
} from "../ledger/state";
import { issueBlockhash } from "../ledger/blockhash";
import {
  getAccount,
  getOrCreateAccount,
  accountInfoResponseValue,
} from "../ledger/accounts";
import { parseMintData, parseTokenAccountData } from "../programs/tokenProgram";
import {
  getSignatureStatus,
  setConfirmedSignatureStatus,
} from "../ledger/signatures";
import { processSerializedTransaction } from "../runtime/transactionProcessor";
import { RPC_ERROR_CODES, RpcError } from "../utils/rpcErrors";

function withContext<T>(value: T): { context: { slot: number }; value: T } {
  return {
    context: { slot: chainState.slot },
    value,
  };
}

function requireArrayParams(params: unknown[]): unknown[] {
  if (!Array.isArray(params)) {
    throw new RpcError(
      RPC_ERROR_CODES.INVALID_PARAMS,
      "params must be an array",
    );
  }
  return params;
}

function requirePubkey(value: unknown, field: string): string {
  if (typeof value !== "string") {
    throw new RpcError(
      RPC_ERROR_CODES.INVALID_PARAMS,
      `invalid pubkey in ${field}`,
    );
  }

  try {
    return new PublicKey(value).toBase58();
  } catch {
    throw new RpcError(
      RPC_ERROR_CODES.INVALID_PARAMS,
      `invalid pubkey in ${field}`,
    );
  }
}

function methodGetVersion(): unknown {
  return {
    "solana-core": "1.18.0-mini",
    "feature-set": 1,
  };
}

function methodGetSlot(): number {
  return chainState.slot;
}

function methodGetBlockHeight(): number {
  return chainState.blockHeight;
}

function methodGetHealth(): string {
  return "ok";
}

function methodGetLatestBlockhash(): unknown {
  return issueBlockhash();
}

function methodGetBalance(params: unknown[]): unknown {
  const [pubkeyRaw] = requireArrayParams(params);
  const pubkey = requirePubkey(pubkeyRaw, "getBalance");
  const account = getAccount(pubkey);

  return withContext(account ? account.lamports : 0);
}

function methodGetAccountInfo(params: unknown[]): unknown {
  const [pubkeyRaw] = requireArrayParams(params);
  const pubkey = requirePubkey(pubkeyRaw, "getAccountInfo");
  const account = getAccount(pubkey);

  return withContext(accountInfoResponseValue(account));
}

function methodGetMinimumBalanceForRentExemption(params: unknown[]): number {
  const [sizeRaw] = requireArrayParams(params);
  const size = Number(sizeRaw);

  if (!Number.isFinite(size) || size < 0) {
    throw new RpcError(
      RPC_ERROR_CODES.INVALID_PARAMS,
      "invalid account data length",
    );
  }

  return getRentExemptionLamports(size);
}

function methodGetTokenAccountBalance(params: unknown[]): unknown {
  const [tokenAccountRaw] = requireArrayParams(params);
  const tokenAccountPubkey = requirePubkey(
    tokenAccountRaw,
    "getTokenAccountBalance",
  );
  const tokenAccount = getAccount(tokenAccountPubkey);

  if (!tokenAccount) {
    return withContext(null);
  }

  const tokenInfo = parseTokenAccountData(tokenAccount.data);
  const mint = getAccount(tokenInfo.mint);
  const decimals = mint ? parseMintData(mint.data).decimals : 0;
  const divisor = decimals === 0 ? 1 : 10 ** decimals;
  const uiAmount = tokenInfo.amount / divisor;

  return withContext({
    amount: String(tokenInfo.amount),
    decimals,
    uiAmount,
    uiAmountString: uiAmount.toString(),
  });
}

function methodGetTokenAccountsByOwner(params: unknown[]): unknown {
  const parsed = requireArrayParams(params);
  const owner = requirePubkey(parsed[0], "getTokenAccountsByOwner");

  const filter = (parsed[1] ?? {}) as { mint?: string; programId?: string };

  let mintFilter: string | null = null;
  let programIdFilter: string | null = null;

  if (filter.mint) {
    mintFilter = requirePubkey(
      filter.mint,
      "getTokenAccountsByOwner.filter.mint",
    );
  }
  if (filter.programId) {
    programIdFilter = requirePubkey(
      filter.programId,
      "getTokenAccountsByOwner.filter.programId",
    );
  }

  const value: Array<{ pubkey: string; account: unknown }> = [];

  for (const [pubkey, account] of accounts.entries()) {
    if (account.owner !== TOKEN_PROGRAM_ID) {
      continue;
    }

    if (programIdFilter && account.owner !== programIdFilter) {
      continue;
    }

    if (account.data.length < 165) {
      continue;
    }

    const tokenInfo = parseTokenAccountData(account.data);

    if (tokenInfo.owner !== owner) {
      continue;
    }

    if (mintFilter && tokenInfo.mint !== mintFilter) {
      continue;
    }

    value.push({
      pubkey,
      account: {
        data: [account.data.toString("base64"), "base64"],
        executable: account.executable,
        lamports: account.lamports,
        owner: account.owner,
        rentEpoch: account.rentEpoch,
        space: account.data.length,
      },
    });
  }

  return withContext(value);
}

function methodRequestAirdrop(params: unknown[]): string {
  const [pubkeyRaw, lamportsRaw] = requireArrayParams(params);
  const pubkey = requirePubkey(pubkeyRaw, "requestAirdrop");
  const lamports = Number(lamportsRaw);

  if (!Number.isFinite(lamports) || lamports <= 0) {
    throw new RpcError(
      RPC_ERROR_CODES.INVALID_PARAMS,
      "invalid airdrop amount",
    );
  }

  const account = getOrCreateAccount(pubkey);
  account.lamports += lamports;

  const signature = bs58.encode(crypto.randomBytes(64));
  setConfirmedSignatureStatus(signature);
  return signature;
}

function methodSendTransaction(params: unknown[]): string {
  const [payload] = requireArrayParams(params);
  if (typeof payload !== "string") {
    throw new RpcError(
      RPC_ERROR_CODES.INVALID_PARAMS,
      "sendTransaction expects base64 transaction string",
    );
  }

  return processSerializedTransaction(payload);
}

function methodGetSignatureStatuses(params: unknown[]): unknown {
  const [signaturesRaw] = requireArrayParams(params);

  if (!Array.isArray(signaturesRaw)) {
    throw new RpcError(
      RPC_ERROR_CODES.INVALID_PARAMS,
      "signature list must be an array",
    );
  }

  const values = signaturesRaw.map((signature) => {
    if (typeof signature !== "string") {
      return null;
    }
    return getSignatureStatus(signature);
  });

  return withContext(values);
}

const METHODS: RpcMethodMap = {
  getVersion: methodGetVersion,
  getSlot: methodGetSlot,
  getBlockHeight: methodGetBlockHeight,
  getHealth: methodGetHealth,
  getLatestBlockhash: methodGetLatestBlockhash,
  getBalance: methodGetBalance,
  getAccountInfo: methodGetAccountInfo,
  getMinimumBalanceForRentExemption: methodGetMinimumBalanceForRentExemption,
  getTokenAccountBalance: methodGetTokenAccountBalance,
  getTokenAccountsByOwner: methodGetTokenAccountsByOwner,
  requestAirdrop: methodRequestAirdrop,
  sendTransaction: methodSendTransaction,
  getSignatureStatuses: methodGetSignatureStatuses,
};

export function invokeMethod(method: string, params: unknown[]): unknown {
  const handler = METHODS[method];

  if (!handler) {
    throw new RpcError(RPC_ERROR_CODES.METHOD_NOT_FOUND, "Method not found");
  }

  return handler(params);
}
