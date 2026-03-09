import { PublicKey, type TransactionInstruction } from "@solana/web3.js";
import { pubkeyToString } from "../ledger/state";
import {
  getAccount,
  getOrCreateAccount,
  setAccount,
  transferLamports,
} from "../ledger/accounts";

function readU64LE(buf: Buffer, offset: number): number {
  return Number(buf.readBigUInt64LE(offset));
}

export function executeSystemInstruction(
  instruction: TransactionInstruction,
): void {
  if (instruction.data.length < 4) {
    throw new Error("invalid system instruction data length");
  }

  const discriminator = instruction.data.readUInt32LE(0);
  if (discriminator === 0) {
    executeCreateAccount(instruction);
    return;
  }

  if (discriminator === 2) {
    executeTransfer(instruction);
    return;
  }

  throw new Error(
    `unsupported system instruction discriminator ${discriminator}`,
  );
}

function executeCreateAccount(instruction: TransactionInstruction): void {
  if (instruction.keys.length < 2 || instruction.data.length < 52) {
    throw new Error("invalid create account instruction");
  }

  const fundingPubkey = pubkeyToString(instruction.keys[0].pubkey);
  const newPubkey = pubkeyToString(instruction.keys[1].pubkey);

  const lamports = readU64LE(instruction.data, 4);
  const space = readU64LE(instruction.data, 12);
  const owner = new PublicKey(instruction.data.subarray(20, 52)).toBase58();

  const existing = getAccount(newPubkey);
  if (existing && (existing.lamports > 0 || existing.data.length > 0)) {
    throw new Error("account already in use");
  }

  const funding = getOrCreateAccount(fundingPubkey);
  if (funding.lamports < lamports) {
    throw new Error("insufficient funds for create account");
  }

  funding.lamports -= lamports;

  setAccount({
    pubkey: newPubkey,
    lamports,
    owner,
    data: Buffer.alloc(space),
    executable: false,
    rentEpoch: 0,
  });
}

function executeTransfer(instruction: TransactionInstruction): void {
  if (instruction.keys.length < 2 || instruction.data.length < 12) {
    throw new Error("invalid transfer instruction");
  }

  const fromPubkey = pubkeyToString(instruction.keys[0].pubkey);
  const toPubkey = pubkeyToString(instruction.keys[1].pubkey);
  const lamports = readU64LE(instruction.data, 4);

  transferLamports(fromPubkey, toPubkey, lamports);
}
