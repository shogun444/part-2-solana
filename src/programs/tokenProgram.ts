import { PublicKey, type TransactionInstruction } from "@solana/web3.js";
import { TOKEN_PROGRAM_ID, pubkeyToString } from "../ledger/state";
import {
  getAccount,
  getOrCreateAccount,
  setAccount,
  deleteAccount,
} from "../ledger/accounts";
import type { InstructionExecutionContext } from "../types/transaction";

export const TOKEN_ACCOUNT_SIZE = 165;
export const MINT_SIZE = 82;
const TOKEN_ACCOUNT_INITIALIZED = 1;

const TOKEN_INSTRUCTION = {
  Transfer: 3,
  MintTo: 7,
  Burn: 8,
  CloseAccount: 9,
  TransferChecked: 12,
  InitializeAccount3: 18,
  InitializeMint2: 20,
} as const;

interface MintInfo {
  mintAuthority: string | null;
  supply: number;
  decimals: number;
  isInitialized: number;
  freezeAuthority: string | null;
}

interface TokenAccountInfo {
  mint: string;
  owner: string;
  amount: number;
  state: number;
}

function readU64LE(buf: Buffer, offset: number): number {
  return Number(buf.readBigUInt64LE(offset));
}

function writeU64LE(buf: Buffer, value: number, offset: number): void {
  buf.writeBigUInt64LE(BigInt(value), offset);
}

function writePubkey(buf: Buffer, pubkey: string, offset: number): void {
  Buffer.from(new PublicKey(pubkey).toBytes()).copy(buf, offset);
}

export function parseMintData(data: Buffer): MintInfo {
  if (data.length < MINT_SIZE) {
    throw new Error("invalid mint account data length");
  }

  const mintAuthorityOption = data.readUInt32LE(0);
  const freezeAuthorityOption = data.readUInt32LE(46);

  return {
    mintAuthority:
      mintAuthorityOption === 1
        ? new PublicKey(data.subarray(4, 36)).toBase58()
        : null,
    supply: readU64LE(data, 36),
    decimals: data.readUInt8(44),
    isInitialized: data.readUInt8(45),
    freezeAuthority:
      freezeAuthorityOption === 1
        ? new PublicKey(data.subarray(50, 82)).toBase58()
        : null,
  };
}

function buildMintData(mint: MintInfo): Buffer {
  const out = Buffer.alloc(MINT_SIZE);

  if (mint.mintAuthority) {
    out.writeUInt32LE(1, 0);
    writePubkey(out, mint.mintAuthority, 4);
  }

  writeU64LE(out, mint.supply, 36);
  out.writeUInt8(mint.decimals, 44);
  out.writeUInt8(mint.isInitialized, 45);

  if (mint.freezeAuthority) {
    out.writeUInt32LE(1, 46);
    writePubkey(out, mint.freezeAuthority, 50);
  }

  return out;
}

export function parseTokenAccountData(data: Buffer): TokenAccountInfo {
  if (data.length < TOKEN_ACCOUNT_SIZE) {
    throw new Error("invalid token account data length");
  }

  return {
    mint: new PublicKey(data.subarray(0, 32)).toBase58(),
    owner: new PublicKey(data.subarray(32, 64)).toBase58(),
    amount: readU64LE(data, 64),
    state: data.readUInt8(108),
  };
}

export function buildTokenAccountData(account: TokenAccountInfo): Buffer {
  const out = Buffer.alloc(TOKEN_ACCOUNT_SIZE);
  writePubkey(out, account.mint, 0);
  writePubkey(out, account.owner, 32);
  writeU64LE(out, account.amount, 64);
  out.writeUInt8(account.state, 108);
  return out;
}

function assertSigner(
  context: InstructionExecutionContext,
  pubkey: string,
): void {
  if (!context.signers.has(pubkey)) {
    throw new Error("missing required signature");
  }
}

export function executeTokenInstruction(
  instruction: TransactionInstruction,
  context: InstructionExecutionContext,
): void {
  if (instruction.data.length < 1) {
    throw new Error("invalid token instruction data");
  }

  const discriminator = instruction.data.readUInt8(0);

  switch (discriminator) {
    case TOKEN_INSTRUCTION.InitializeMint2:
      initializeMint2(instruction);
      return;
    case TOKEN_INSTRUCTION.InitializeAccount3:
      initializeAccount3(instruction);
      return;
    case TOKEN_INSTRUCTION.MintTo:
      mintTo(instruction, context);
      return;
    case TOKEN_INSTRUCTION.Transfer:
      transfer(instruction, context);
      return;
    case TOKEN_INSTRUCTION.TransferChecked:
      transferChecked(instruction, context);
      return;
    case TOKEN_INSTRUCTION.Burn:
      burn(instruction, context);
      return;
    case TOKEN_INSTRUCTION.CloseAccount:
      closeAccount(instruction, context);
      return;
    default:
      throw new Error(
        `unsupported token instruction discriminator ${discriminator}`,
      );
  }
}

function initializeMint2(instruction: TransactionInstruction): void {
  if (instruction.keys.length < 1 || instruction.data.length < 38) {
    throw new Error("invalid initialize mint2 instruction");
  }

  const mintPubkey = pubkeyToString(instruction.keys[0].pubkey);
  const decimals = instruction.data.readUInt8(1);
  const mintAuthority = new PublicKey(
    instruction.data.subarray(2, 34),
  ).toBase58();

  const freezeAuthorityOption = instruction.data.readUInt32LE(34);
  let freezeAuthority: string | null = null;
  if (freezeAuthorityOption === 1) {
    if (instruction.data.length < 70) {
      throw new Error("invalid freeze authority in initialize mint2");
    }
    freezeAuthority = new PublicKey(
      instruction.data.subarray(38, 70),
    ).toBase58();
  }

  const mint = getOrCreateAccount(mintPubkey);
  mint.owner = TOKEN_PROGRAM_ID;
  mint.data = buildMintData({
    mintAuthority,
    supply: 0,
    decimals,
    isInitialized: 1,
    freezeAuthority,
  });
  setAccount(mint);
}

function initializeAccount3(instruction: TransactionInstruction): void {
  if (instruction.keys.length < 2 || instruction.data.length < 33) {
    throw new Error("invalid initialize account3 instruction");
  }

  const tokenAccountPubkey = pubkeyToString(instruction.keys[0].pubkey);
  const mint = pubkeyToString(instruction.keys[1].pubkey);
  const owner = new PublicKey(instruction.data.subarray(1, 33)).toBase58();

  const tokenAccount = getOrCreateAccount(tokenAccountPubkey);
  tokenAccount.owner = TOKEN_PROGRAM_ID;
  tokenAccount.data = buildTokenAccountData({
    mint,
    owner,
    amount: 0,
    state: TOKEN_ACCOUNT_INITIALIZED,
  });
  setAccount(tokenAccount);
}

function mintTo(
  instruction: TransactionInstruction,
  context: InstructionExecutionContext,
): void {
  if (instruction.keys.length < 3 || instruction.data.length < 9) {
    throw new Error("invalid mintTo instruction");
  }

  const mintPubkey = pubkeyToString(instruction.keys[0].pubkey);
  const destinationPubkey = pubkeyToString(instruction.keys[1].pubkey);
  const authorityPubkey = pubkeyToString(instruction.keys[2].pubkey);
  const amount = readU64LE(instruction.data, 1);

  const mintAccount = getAccount(mintPubkey);
  const destination = getAccount(destinationPubkey);
  if (!mintAccount || !destination) {
    throw new Error("mintTo account missing");
  }

  const mintInfo = parseMintData(mintAccount.data);
  const destinationInfo = parseTokenAccountData(destination.data);

  if (mintInfo.mintAuthority !== authorityPubkey) {
    throw new Error("mint authority mismatch");
  }
  assertSigner(context, authorityPubkey);

  mintInfo.supply += amount;
  destinationInfo.amount += amount;

  mintAccount.data = buildMintData(mintInfo);
  destination.data = buildTokenAccountData(destinationInfo);

  setAccount(mintAccount);
  setAccount(destination);
}

function transfer(
  instruction: TransactionInstruction,
  context: InstructionExecutionContext,
): void {
  if (instruction.keys.length < 3 || instruction.data.length < 9) {
    throw new Error("invalid token transfer instruction");
  }

  const sourcePubkey = pubkeyToString(instruction.keys[0].pubkey);
  const destinationPubkey = pubkeyToString(instruction.keys[1].pubkey);
  const authorityPubkey = pubkeyToString(instruction.keys[2].pubkey);
  const amount = readU64LE(instruction.data, 1);

  moveTokenAmount(
    sourcePubkey,
    destinationPubkey,
    authorityPubkey,
    amount,
    context,
  );
}

function transferChecked(
  instruction: TransactionInstruction,
  context: InstructionExecutionContext,
): void {
  if (instruction.keys.length < 4 || instruction.data.length < 10) {
    throw new Error("invalid transferChecked instruction");
  }

  const sourcePubkey = pubkeyToString(instruction.keys[0].pubkey);
  const mintPubkey = pubkeyToString(instruction.keys[1].pubkey);
  const destinationPubkey = pubkeyToString(instruction.keys[2].pubkey);
  const authorityPubkey = pubkeyToString(instruction.keys[3].pubkey);
  const amount = readU64LE(instruction.data, 1);
  const decimals = instruction.data.readUInt8(9);

  moveTokenAmount(
    sourcePubkey,
    destinationPubkey,
    authorityPubkey,
    amount,
    context,
    mintPubkey,
    decimals,
  );
}

function moveTokenAmount(
  sourcePubkey: string,
  destinationPubkey: string,
  authorityPubkey: string,
  amount: number,
  context: InstructionExecutionContext,
  checkedMint?: string,
  checkedDecimals?: number,
): void {
  const source = getAccount(sourcePubkey);
  const destination = getAccount(destinationPubkey);
  if (!source || !destination) {
    throw new Error("token transfer account missing");
  }

  const sourceInfo = parseTokenAccountData(source.data);
  const destinationInfo = parseTokenAccountData(destination.data);

  if (sourceInfo.owner !== authorityPubkey) {
    throw new Error("token owner mismatch");
  }
  assertSigner(context, authorityPubkey);

  if (checkedMint) {
    if (
      sourceInfo.mint !== checkedMint ||
      destinationInfo.mint !== checkedMint
    ) {
      throw new Error("transferChecked mint mismatch");
    }
    const mintAccount = getAccount(checkedMint);
    if (!mintAccount) {
      throw new Error("mint missing for transferChecked");
    }
    const mintInfo = parseMintData(mintAccount.data);
    if (mintInfo.decimals !== checkedDecimals) {
      throw new Error("transferChecked decimals mismatch");
    }
  } else if (sourceInfo.mint !== destinationInfo.mint) {
    throw new Error("token transfer mint mismatch");
  }

  if (sourceInfo.amount < amount) {
    throw new Error("insufficient token funds");
  }

  sourceInfo.amount -= amount;
  destinationInfo.amount += amount;

  source.data = buildTokenAccountData(sourceInfo);
  destination.data = buildTokenAccountData(destinationInfo);
  setAccount(source);
  setAccount(destination);
}

function burn(
  instruction: TransactionInstruction,
  context: InstructionExecutionContext,
): void {
  if (instruction.keys.length < 3 || instruction.data.length < 9) {
    throw new Error("invalid burn instruction");
  }

  const tokenAccountPubkey = pubkeyToString(instruction.keys[0].pubkey);
  const mintPubkey = pubkeyToString(instruction.keys[1].pubkey);
  const ownerPubkey = pubkeyToString(instruction.keys[2].pubkey);
  const amount = readU64LE(instruction.data, 1);

  const tokenAccount = getAccount(tokenAccountPubkey);
  const mintAccount = getAccount(mintPubkey);
  if (!tokenAccount || !mintAccount) {
    throw new Error("burn account missing");
  }

  const tokenInfo = parseTokenAccountData(tokenAccount.data);
  const mintInfo = parseMintData(mintAccount.data);

  if (tokenInfo.owner !== ownerPubkey) {
    throw new Error("burn owner mismatch");
  }
  assertSigner(context, ownerPubkey);

  if (tokenInfo.mint !== mintPubkey) {
    throw new Error("burn mint mismatch");
  }
  if (tokenInfo.amount < amount || mintInfo.supply < amount) {
    throw new Error("insufficient amount to burn");
  }

  tokenInfo.amount -= amount;
  mintInfo.supply -= amount;

  tokenAccount.data = buildTokenAccountData(tokenInfo);
  mintAccount.data = buildMintData(mintInfo);
  setAccount(tokenAccount);
  setAccount(mintAccount);
}

function closeAccount(
  instruction: TransactionInstruction,
  context: InstructionExecutionContext,
): void {
  if (instruction.keys.length < 3) {
    throw new Error("invalid closeAccount instruction");
  }

  const tokenAccountPubkey = pubkeyToString(instruction.keys[0].pubkey);
  const destinationPubkey = pubkeyToString(instruction.keys[1].pubkey);
  const ownerPubkey = pubkeyToString(instruction.keys[2].pubkey);

  const tokenAccount = getAccount(tokenAccountPubkey);
  const destination = getOrCreateAccount(destinationPubkey);

  if (!tokenAccount) {
    throw new Error("close account target missing");
  }

  const tokenInfo = parseTokenAccountData(tokenAccount.data);
  if (tokenInfo.owner !== ownerPubkey) {
    throw new Error("close account owner mismatch");
  }
  assertSigner(context, ownerPubkey);

  if (tokenInfo.amount !== 0) {
    throw new Error("cannot close non-empty token account");
  }

  destination.lamports += tokenAccount.lamports;
  setAccount(destination);
  deleteAccount(tokenAccountPubkey);
}
