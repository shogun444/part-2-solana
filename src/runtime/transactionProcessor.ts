import bs58 from "bs58";
import nacl from "tweetnacl";
import { Transaction } from "@solana/web3.js";
import { incrementSlotAndBlockHeight } from "../ledger/state";
import { isKnownBlockhash } from "../ledger/blockhash";
import { setConfirmedSignatureStatus } from "../ledger/signatures";
import { routeInstruction } from "./instructionRouter";

function verifySignatures(transaction: Transaction): void {
  const message = transaction.serializeMessage();

  for (const signaturePair of transaction.signatures) {
    if (!signaturePair.signature || signaturePair.signature.length === 0) {
      throw new Error("signature missing");
    }

    const signatureBytes = Uint8Array.from(signaturePair.signature);
    if (signatureBytes.every((byte) => byte === 0)) {
      throw new Error("signature all zeros");
    }

    const valid = nacl.sign.detached.verify(
      Uint8Array.from(message),
      signatureBytes,
      Uint8Array.from(signaturePair.publicKey.toBytes()),
    );

    if (!valid) {
      throw new Error("signature invalid");
    }
  }
}

function firstSignature(transaction: Transaction): string {
  const first = transaction.signatures[0];
  if (!first || !first.signature) {
    throw new Error("signature missing");
  }
  return bs58.encode(first.signature);
}

export function processSerializedTransaction(base64Tx: string): string {
  let transaction: Transaction;

  try {
    const raw = Buffer.from(base64Tx, "base64");
    transaction = Transaction.from(raw);
  } catch {
    throw new Error("failed to decode or deserialize transaction");
  }

  verifySignatures(transaction);

  const recentBlockhash = transaction.recentBlockhash;
  if (!recentBlockhash || !isKnownBlockhash(recentBlockhash)) {
    throw new Error("unknown recent blockhash");
  }

  const context = {
    signers: new Set<string>(
      transaction.signatures.map((s) => s.publicKey.toBase58()),
    ),
  };

  for (const instruction of transaction.instructions) {
    routeInstruction(instruction, context);
  }

  incrementSlotAndBlockHeight();

  const signature = firstSignature(transaction);
  setConfirmedSignatureStatus(signature);
  return signature;
}
