export const RPC_ERROR_CODES = {
  METHOD_NOT_FOUND: -32601,
  INVALID_REQUEST: -32600,
  INVALID_PARAMS: -32602,
  TRANSACTION_FAILED: -32003,
} as const;

export class RpcError extends Error {
  public readonly code: number;

  constructor(code: number, message: string) {
    super(message);
    this.code = code;
  }
}

export function rpcError(code: number, message: string): RpcError {
  return new RpcError(code, message);
}
