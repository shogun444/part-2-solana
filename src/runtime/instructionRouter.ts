import type { TransactionInstruction } from "@solana/web3.js";
import {
  ATA_PROGRAM_ID,
  SYSTEM_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
} from "../ledger/state";
import { executeSystemInstruction } from "../programs/systemProgram";
import { executeTokenInstruction } from "../programs/tokenProgram";
import { executeAtaInstruction } from "../programs/ataProgram";
import type { InstructionExecutionContext } from "../types/transaction";

export function routeInstruction(
  instruction: TransactionInstruction,
  context: InstructionExecutionContext,
): void {
  const programId = instruction.programId.toBase58();

  if (programId === SYSTEM_PROGRAM_ID) {
    executeSystemInstruction(instruction);
    return;
  }

  if (programId === TOKEN_PROGRAM_ID) {
    executeTokenInstruction(instruction, context);
    return;
  }

  if (programId === ATA_PROGRAM_ID) {
    executeAtaInstruction(instruction);
    return;
  }

  throw new Error(`unsupported program id ${programId}`);
}
