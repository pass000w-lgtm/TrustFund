// The managed preview has a read-only user home. Keep local-chain caches in the workspace.
if (process.env.CODEX_PREVIEW_HOST) {
  process.env.HOME = require("node:path").resolve("cache/demo-home");
  process.env.CI = "true";
}
const { spawn } = require("node:child_process");
const net = require("node:net");
const npm = process.platform === "win32" ? "npm.cmd" : "npm";
const opts = { shell: process.platform === "win32", stdio: "inherit" };
const probe = net.createServer();
probe.once("error", (err) => {
  console.error(err.message);
  console.error("Cannot bind port 8545.");
  process.exit(1);
});
probe.listen(8545, "127.0.0.1", () => probe.close(start));
async function start() {
  // Answer early while rebuilding the disposable demo on slower machines.
  const boot = require("node:http").createServer((req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Type", "text/html; charset=UTF-8");
    res.end(
      '<meta http-equiv="refresh" content="3"><title>TrustFund</title><main style="font:18px sans-serif;margin:12%;color:#14654e"><h1>TrustFund</h1>正在啟動測試鏈、部署 Safe 並載入示範專案，完成後將自動重新整理。</main>',
    );
  });
  boot.listen(3000, "0.0.0.0");
  const chain = spawn(
    process.execPath,
    [
      "node_modules/hardhat/internal/cli/cli.js",
      "node",
      "--hostname",
      "127.0.0.1",
    ],
    { stdio: ["ignore", "ignore", "inherit"] },
  );
  const stop = () => chain.kill();
  process.on("exit", stop);
  process.on("SIGINT", () => process.exit());
  process.on("SIGTERM", () => process.exit());
  for (let i = 0; i < 100; i++) {
    if (chain.exitCode !== null) throw Error("Chain failed");
    try {
      await fetch("http://127.0.0.1:8545");
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 200));
    }
  }
  for (const script of ["deploy", "build"]) {
    await new Promise((resolve, reject) => {
      const job = spawn(npm, ["run", script], opts);
      job.once("error", reject);
      job.once("exit", (code) =>
        code === 0 ? resolve() : reject(Error(script + " failed")),
      );
    });
  }
  const { preview } = await import("vite");
  await new Promise((resolve) => boot.close(resolve));
  const server = await preview({
    root: "web",
    plugins: [require("./rpc"), (await import("./files.mjs")).default],
    preview: {
      host: "0.0.0.0",
      port: 3000,
      strictPort: true,
      allowedHosts: process.env.CODEX_PREVIEW_HOST
        ? [process.env.CODEX_PREVIEW_HOST]
        : [],
    },
  });
  server.printUrls();
  chain.once("exit", () => process.exit(1));
}
