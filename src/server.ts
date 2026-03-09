import express from "express";
import { handleRpcRequest } from "./rpc/handler";

const app = express();
app.use(express.json({ limit: "2mb" }));

app.post("/", handleRpcRequest);

const PORT = 3000;
app.listen(PORT, () => {
  console.log(`Mini Solana Validator running on port ${PORT}`);
});
