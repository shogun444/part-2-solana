import { PublicKey, type TransactionInstruction } from "@solana/web3.js";
import {
  ATA_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  getRentExemptionLamports,
  pubkeyToString,
} from "../ledger/state";
import { getAccount, getOrCreateAccount, setAccount } from "../ledger/accounts";
import { TOKEN_ACCOUNT_SIZE, buildTokenAccountData } from "./tokenProgram";

export function executeAtaInstruction(
  instruction: TransactionInstruction,
): void {
  if (instruction.keys.length < 6) {
    throw new Error("invalid ATA create instruction");
  }

  const payer = pubkeyToString(instruction.keys[0].pubkey);
  const ata = pubkeyToString(instruction.keys[1].pubkey);
  const owner = pubkeyToString(instruction.keys[2].pubkey);
  const mint = pubkeyToString(instruction.keys[3].pubkey);

  const [derivedAta] = PublicKey.findProgramAddressSync(
    [
      new PublicKey(owner).toBuffer(),
      new PublicKey(TOKEN_PROGRAM_ID).toBuffer(),
      new PublicKey(mint).toBuffer(),
    ],
    new PublicKey(ATA_PROGRAM_ID),
  );

  if (derivedAta.toBase58() !== ata) {
    throw new Error("associated token address mismatch");
  }

  const existing = getAccount(ata);
  if (existing) {
    throw new Error("associated token account already exists");
  }

  const payerAccount = getOrCreateAccount(payer);
  const requiredLamports = getRentExemptionLamports(TOKEN_ACCOUNT_SIZE);

  if (payerAccount.lamports < requiredLamports) {
    throw new Error("insufficient funds to create associated token account");
  }

  payerAccount.lamports -= requiredLamports;
  setAccount(payerAccount);

  setAccount({
    pubkey: ata,
    lamports: requiredLamports,
    owner: TOKEN_PROGRAM_ID,
    data: buildTokenAccountData({
      mint,
      owner,
      amount: 0,
      state: 1,
    }),
    executable: false,
    rentEpoch: 0,
  });
}
