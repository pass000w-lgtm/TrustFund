// Expose only demo operations, never arbitrary Hardhat administration methods.
const {
  accounts,
  address,
  token,
  safe,
  lock,
} = require("../web/deployment.json");
const reads = new Set([
  "eth_blockNumber",
  "eth_getBlockByNumber",
  "eth_getTransactionReceipt",
  "eth_getTransactionByHash",
  "eth_getLogs",
  "eth_chainId",
  "eth_accounts",
  "eth_estimateGas",
  "eth_getCode",
  "eth_call",
  "eth_getBalance",
  "eth_getStorageAt",
  "eth_gasPrice",
]);
function allowed({ method, params = [] }) {
  const tx = params[0];
  if (reads.has(method)) return true;
  if (method === "evm_increaseTime")
    return Number.isSafeInteger(tx) && tx >= 0 && tx <= 31 * 86400;
  if (method === "evm_mine") return params.length === 0;
  return (
    method === "eth_sendTransaction" &&
    accounts.some((a) => a.toLowerCase() === tx?.from?.toLowerCase()) &&
    [address, token, safe, lock].some(
      (a) => a.toLowerCase() === tx.to?.toLowerCase(),
    )
  );
}
module.exports = {
  name: "local-rpc",
  configurePreviewServer(server) {
    server.middlewares.use("/rpc", async (req, res) => {
      try {
        if (
          req.method !== "POST" ||
          req.headers["sec-fetch-site"] === "cross-site" ||
          !req.headers["content-type"]?.includes("application/json")
        )
          throw Error();
        let body = "";
        for await (const part of req) {
          body += part;
          if (body.length > 65536) throw Error();
        }
        if (![JSON.parse(body)].flat().every(allowed)) throw Error();
        const r = await fetch("http://127.0.0.1:8545", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body,
        });
        res.setHeader("Content-Type", "application/json");
        res.end(await r.text());
      } catch {
        res.statusCode = 403;
        res.end("Demo RPC only");
      }
    });
  },
};
