export interface SignatureStatus {
  slot: number;
  confirmations: null;
  err: null;
  confirmationStatus: "confirmed";
}

export interface InstructionExecutionContext {
  signers: Set<string>;
}
