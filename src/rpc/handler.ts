import type { Request, Response } from "express";
import type {
  JsonRpcErrorResponse,
  JsonRpcRequest,
  JsonRpcSuccessResponse,
} from "../types/rpc";
import { invokeMethod } from "./methods";
import { RPC_ERROR_CODES, RpcError } from "../utils/rpcErrors";

function makeErrorResponse(
  id: string | number | null,
  code: number,
  message: string,
): JsonRpcErrorResponse {
  return {
    jsonrpc: "2.0",
    id,
    error: { code, message },
  };
}

function isValidJsonRpcRequest(body: unknown): body is JsonRpcRequest {
  if (!body || typeof body !== "object") {
    return false;
  }

  const candidate = body as Partial<JsonRpcRequest>;
  return (
    candidate.jsonrpc === "2.0" &&
    Object.prototype.hasOwnProperty.call(candidate, "id") &&
    typeof candidate.method === "string"
  );
}

export function handleRpcRequest(req: Request, res: Response): void {
  const requestBody = req.body as unknown;
  const id =
    requestBody &&
    typeof requestBody === "object" &&
    Object.prototype.hasOwnProperty.call(requestBody, "id")
      ? (requestBody as { id: string | number | null }).id
      : null;

  if (!isValidJsonRpcRequest(requestBody)) {
    res.json(
      makeErrorResponse(id, RPC_ERROR_CODES.INVALID_REQUEST, "Invalid request"),
    );
    return;
  }

  try {
    const params = requestBody.params ?? [];
    if (!Array.isArray(params)) {
      throw new RpcError(
        RPC_ERROR_CODES.INVALID_PARAMS,
        "params must be an array",
      );
    }

    const result = invokeMethod(requestBody.method, params);
    const response: JsonRpcSuccessResponse = {
      jsonrpc: "2.0",
      id: requestBody.id,
      result,
    };

    res.json(response);
  } catch (err) {
    if (err instanceof RpcError) {
      res.json(makeErrorResponse(requestBody.id, err.code, err.message));
      return;
    }

    const message = err instanceof Error ? err.message : "transaction failed";
    res.json(
      makeErrorResponse(
        requestBody.id,
        RPC_ERROR_CODES.TRANSACTION_FAILED,
        message,
      ),
    );
  }
}
