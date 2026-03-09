import crypto from "crypto";
import bs58 from "bs58";
import { chainState, issuedBlockhashes } from "./state";

export interface LatestBlockhashResult {
  context: { slot: number };
  value: {
    blockhash: string;
    lastValidBlockHeight: number;
  };
}

export function issueBlockhash(): LatestBlockhashResult {
  const blockhash = bs58.encode(crypto.randomBytes(32));
  issuedBlockhashes.add(blockhash);

  return {
    context: { slot: chainState.slot },
    value: {
      blockhash,
      lastValidBlockHeight: chainState.blockHeight + 150,
    },
  };
}

export function isKnownBlockhash(blockhash: string): boolean {
  return issuedBlockhashes.has(blockhash);
}
