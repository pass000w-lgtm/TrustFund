// Export only the reproducible local seed. No signing keys or RPC credentials.
const { JsonRpcProvider } = require("ethers");
const { writeFileSync } = require("node:fs");
async function snapshot(rpc) {
  const txs = [];
  let prev = 0;
  for (let n = 1; n <= 50; n++) {
    const b = await rpc.getBlock(n, true);
    const t = b.prefetchedTransactions[0];
    if (!t) throw Error("Expected seed transaction " + n);
    txs.push({
      from: t.from,
      to: t.to,
      data: t.data,
      value: "0x" + t.value.toString(16),
      advance: prev && b.timestamp - prev > 86400 ? 172801 : 0,
    });
    prev = b.timestamp;
  }
  writeFileSync(
    "web/demo.json",
    JSON.stringify({ config: require("../web/deployment.json"), txs }),
  );
}
if (require.main === module)
  snapshot(new JsonRpcProvider("http://127.0.0.1:8545")).catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
module.exports = snapshot;
