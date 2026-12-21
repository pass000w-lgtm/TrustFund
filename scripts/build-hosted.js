const fs = require("fs");
(async () => {
  if (!fs.existsSync("web/deployment.json"))
    fs.writeFileSync(
      "web/deployment.json",
      JSON.stringify(require("../web/demo.json").config),
    );
  const { build } = await import("vite");
  await build({
    root: "web",
    mode: "hosted",
    build: { outDir: "../dist", emptyOutDir: true, target: "es2022" },
  });
  fs.copyFileSync(
    "node_modules/ganache/dist/web/ganache.min.js",
    "dist/evm.js",
  );
  fs.copyFileSync(
    "node_modules/ganache/dist/web/ganache.min.js.LICENSE.txt",
    "dist/evm.js.LICENSE.txt",
  );
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
