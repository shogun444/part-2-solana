# Mini Solana Validator Condensed Specification

## Runtime And Stack
- TypeScript + Node.js + Express.
- Libraries: `@solana/web3.js`, `tweetnacl`, `bs58`.
- In-memory only state (no database, no disk persistence).
- Server must listen on port `3000`.
- JSON-RPC endpoint: `POST /`.

## JSON-RPC Protocol Rules
- Request shape:
```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "getBalance",
  "params": ["pubkey"]
}
```
- Success response shape:
```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "result": {}
}
```
- Error response shape:
```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "error": {
    "code": -32003,
    "message": "transaction failed"
  }
}
```

## Error Codes
- `-32601` Method not found
- `-32600` Invalid request
- `-32602` Invalid params
- `-32003` Transaction failed

## Required RPC Methods
- Cluster: `getVersion`, `getSlot`, `getBlockHeight`, `getHealth`
- Blockhash: `getLatestBlockhash`
- Account Queries: `getBalance`, `getAccountInfo`, `getMinimumBalanceForRentExemption`
- Token Queries: `getTokenAccountBalance`, `getTokenAccountsByOwner`
- Transactions: `requestAirdrop`, `sendTransaction`, `getSignatureStatuses`

## Account Model
- TypeScript `Account` interface:
```ts
{
  pubkey: string;
  lamports: number;
  owner: string;
  data: Buffer;
  executable: boolean;
  rentEpoch: number;
}
```
- Accounts storage: `Map<string, Account>`.

## Slot And Block Height
- Maintain global `slot` and `blockHeight` values.
- Every successfully processed transaction increments both.

## Blockhash Handling
- `getLatestBlockhash` generates a base58 blockhash and stores it in memory.
- `sendTransaction` must reject any transaction using an unknown/unissued recent blockhash.

## sendTransaction Processing Flow
1. Decode base64 transaction bytes.
2. Deserialize via `Transaction.from()`.
3. Verify ed25519 signatures with `tweetnacl`.
4. Reject if signature missing, invalid, or all-zero.
5. Validate recent blockhash against issued set.
6. Execute instructions sequentially via program routing.
7. Update in-memory ledger state.
8. Store signature status.
9. Return first transaction signature.

## Program Routing
- System Program: `11111111111111111111111111111111`
- Token Program: `TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA`
- ATA Program: `ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL`

## System Program Instructions
- Discriminator: `u32` little-endian.
- `CreateAccount (0)` data:
  - `[u32 discriminator]`
  - `[u64 lamports]`
  - `[u64 space]`
  - `[32-byte owner]`
- `Transfer (2)` data:
  - `[u32 discriminator]`
  - `[u64 lamports]`

## SPL Token Program
- Discriminator: `u8`.
- Token account layout (165 bytes):
  - `[32 mint] [32 owner] [8 amount] [36 delegate option] [1 state] [12 isNative option] [8 delegatedAmount] [36 closeAuthority option]`
- Mint layout (82 bytes):
  - `[4 mintAuthorityOption] [32 mintAuthority] [8 supply] [1 decimals] [1 isInitialized] [4 freezeAuthorityOption] [32 freezeAuthority]`
- Required instructions:
  - `InitializeMint2`
  - `InitializeAccount3`
  - `MintTo`
  - `Transfer`
  - `TransferChecked`
  - `Burn`
  - `CloseAccount`

## ATA Program
- Required instruction: Create ATA.
- Accounts: `[payer, ata, owner, mint, systemProgram, tokenProgram]`.
- Derivation check:
  - `findProgramAddress([owner, TOKEN_PROGRAM_ID, mint], ATA_PROGRAM_ID)`
- Derived address must equal provided ATA account.
- Create token account and initialize with owner/mint, amount `0`, initialized state.

## Signature Status Tracking
- Maintain `Map<string, SignatureStatus>`.
- For known signatures, return:
```json
{
  "slot": 10,
  "confirmations": null,
  "err": null,
  "confirmationStatus": "confirmed"
}
```
- Return `null` for unknown signatures.
