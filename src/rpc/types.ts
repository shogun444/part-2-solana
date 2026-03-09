export interface RpcMethodHandler {
  (params: unknown[]): unknown;
}

export interface RpcMethodMap {
  [method: string]: RpcMethodHandler;
}
