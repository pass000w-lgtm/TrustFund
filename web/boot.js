import {
  BrowserProvider,
  Contract,
  ZeroAddress,
  getCreateAddress,
  formatEther,
  keccak256,
} from "ethers";
import legacy from "./sepolia.json";
import instant from "./instant.json";
import demo from "./demo.json";
import catalog from "./catalog.json";
import { market } from "./market";
import {
  createIcons,
  Plus,
  FastForward,
  Search,
  ArrowRight,
  Sparkles,
  ChevronLeft,
  ChevronRight,
} from "lucide";
async function initialMarket() {
  const seed = {
    count: () => catalog.length,
    project: (i) => {
      const r = catalog[i - 1];
      return {
        ...r,
        goal: BigInt(r.goal),
        raised: BigInt(r.raised),
        deadline: (r.phase === 2 ? 7 : 30) * 86400,
      };
    },
    profiles: (i) => ({ ...catalog[i - 1], coverCID: "" }),
    financing: (i) => ({
      ...catalog[i - 1],
      bond: BigInt(catalog[i - 1].bond),
    }),
  };
  await market(
    seed,
    { getBlock: () => ({ number: 0, timestamp: 0 }) },
    null,
    "list",
    () =>
      createIcons({
        icons: {
          Plus,
          FastForward,
          Search,
          ArrowRight,
          Sparkles,
          ChevronLeft,
          ChevronRight,
        },
      }),
  );
}

const $ = (s) => document.querySelector(s);
const status = (msg) => ($("#app").textContent = msg);
const live = import.meta.env.MODE === "hosted";
const endpoints = [
  "https://ethereum-sepolia-rpc.publicnode.com",
  "https://sepolia.drpc.org",
];
async function read(method, params) {
  for (const url of endpoints) {
    try {
      const reply = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: 1, jsonrpc: "2.0", method, params }),
        signal: AbortSignal.timeout(6000),
      });
      const r = await reply.json();
      if (r.result !== undefined) return r.result;
    } catch {}
  }
  throw Error("Sepolia 節點暫時無回應，請重新整理。");
}
export async function wallet() {
  if (!window.ethereum)
    throw Error("請用已安裝 MetaMask 的瀏覽器，或用錢包內建瀏覽器開啟。");
  if (!(await window.ethereum.request({ method: "eth_accounts" })).length)
    await window.ethereum.request({ method: "eth_requestAccounts" });
  if ((await window.ethereum.request({ method: "eth_chainId" })) !== "0xaa36a7")
    await window.ethereum.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: "0xaa36a7" }],
    });
  const p = new BrowserProvider(window.ethereum);
  if ((await p.getNetwork()).chainId !== 11155111n)
    throw Error("請切換至 Ethereum Sepolia");
  return p;
}
function setupPage() {
  const plan = instant;
  document.body.classList.add("launch");
  $("#app").innerHTML =
    `<div class="dash"><a href="/">← 回到 TrustFund</a><h1>部署至 Ethereum Sepolia</h1>
 <div class="grid"><section class="card"><h2>重新部署 V4 即時治理版</h2>
 <p>建立新的 UUPS 代理與實作合約，沿用原有 Safe。兩人同意即可立即調整費率、暫停、恢復及升級合約，沒有等待期。舊案和資產不會移轉。只支付測試網 Gas，不轉入 ETH 或 USDC，不要求代幣授權。</p>
 <b>沿用 2/3 Safe</b><p>${plan.safe}</p>
 ${plan.owners.map((o, i) => `<p>${i ? "簽署人 " + "ABC"[i] : "簽署人 A ・ 部署錢包"}<br><code>${o}</code></p>`).join("")}
 <button class="primary" id="check">連接主要錢包並估算 Gas</button><p id="cost" role="status"></p>
 <button hidden class="primary" id="deploy">確認資料並開啟錢包簽署</button>
 <a id="receipt" target="_blank" rel="noopener"></a></section>
 <aside class="card"><h2>核對交易</h2><b>交易接收地址 ・ CREATE2 工廠</b><p>${plan.factory}</p><b>預計代理地址</b><p>${plan.address}</p><b>Circle 測試 USDC</b><p>${plan.token}</p>
 <p>完成確認後，首頁會自動讀取這個代理地址。請勿提供助記詞或私鑰。</p><a href="/?demo=1">先體驗模擬版 →</a></aside></div></div>`;
  const cost = $("#cost"),
    check = $("#check"),
    send = $("#deploy");
  const tx = {
    from: plan.owners[0],
    to: plan.factory,
    value: "0x0",
    data: plan.data,
  };
  async function verify() {
    const p = await wallet();
    if (!(await p.hasSigner(tx.from)))
      throw Error("請切換至上方指定的部署錢包。");
    if ((await p.getCode(plan.address)) !== "0x")
      throw Error("此地址已有合約，請直接回到首頁。");
    if (
      keccak256(await p.getCode(plan.factory)) !==
      "0x2fa86add0aed31f33a762c9d88e807c475bd51d0f52bd0955754b2608f7e4989"
    )
      throw Error("部署工廠驗證失敗。");
    return p;
  }
  check.onclick = async () => {
    check.disabled = true;
    send.hidden = true;
    try {
      const p = await verify();
      const gas = await p.estimateGas(tx);
      cost.textContent =
        "預估 " +
        gas.toLocaleString() +
        " Gas。測試餘額 " +
        formatEther(await p.getBalance(tx.from)) +
        " ETH。費用以錢包報價為準。";
      send.hidden = false;
    } catch (e) {
      cost.textContent = e.shortMessage || e.message;
    } finally {
      check.disabled = false;
    }
  };
  send.onclick = async () => {
    send.disabled = check.disabled = true;
    try {
      const p = await verify();
      const hash = await p.send("eth_sendTransaction", [tx]);
      $("#receipt").href = "https://sepolia.etherscan.io/tx/" + hash;
      $("#receipt").textContent = "查看交易 " + hash;
      cost.textContent = "等待 Sepolia 確認，請勿重送。";
      const receipt = await p.waitForTransaction(hash, 1, 240000);
      if (
        !receipt ||
        receipt.status !== 1 ||
        (await p.getCode(plan.address, receipt.blockNumber)) === "0x"
      )
        throw Error("請先檢查交易收據與地址，切勿重複送出。");
      location.assign("/");
    } catch (e) {
      cost.textContent = e.shortMessage || e.message;
      if (!$("#receipt").href) send.disabled = check.disabled = false;
    }
  };
}
async function simulator() {
  await initialMarket();
  const progress = $("#balance");
  progress.textContent = "啟動模擬鏈…";
  for (const el of document.querySelectorAll("nav button,#role,#skip,#balance"))
    el.disabled = true;
  $("#skip").hidden = true;
  const script = document.createElement("script");
  script.src = "/evm.js";
  await new Promise((ok, no) => {
    script.onload = ok;
    script.onerror = () => no(Error("模擬器載入失敗"));
    document.head.append(script);
  });
  const senders = [
    ...new Set(demo.txs.map((t) => t.from).concat(demo.config.accounts)),
  ];
  const engine = window.Ganache.provider({
    chain: { chainId: 31337, hardfork: "shanghai" },
    wallet: { unlockedAccounts: senders },
    logging: { quiet: true },
  });
  const call = (method, ...params) => engine.request({ method, params });
  for (const who of senders)
    await call("evm_setAccountBalance", who, "0x21e19e0c9bab2400000");
  for (const [i, { advance, ...tx }] of demo.txs.entries()) {
    if (i % 4 === 0)
      progress.textContent =
        "啟動模擬鏈 " + Math.round((i / demo.txs.length) * 100) + "%";
    if (advance) await call("evm_increaseTime", advance);
    if (!tx.to) delete tx.to;
    const receipt = await call(
      "eth_getTransactionReceipt",
      await call("eth_sendTransaction", { ...tx, gas: "0x989680" }),
    );
    if (receipt.status !== "0x1") throw Error("示範初始化失敗 #" + i);
  }
  if (new URLSearchParams(location.search).get("demo") === "10") {
    const { ten } = await import("./ten");
    const fund = new Contract(demo.config.address, demo.config.abi);
    for (const [i, item] of ten.entries()) {
      progress.textContent = "建立示範專案 " + (i + 1) + "/10";
      const hash = await call("eth_sendTransaction", {
        from: demo.config.accounts[1],
        to: fund.target,
        data: fund.interface.encodeFunctionData("launch", item.args),
        value: "0x" + item.value.toString(16),
        gas: "0x200000",
      });
      if ((await call("eth_getTransactionReceipt", hash)).status !== "0x1")
        throw Error("示範發起失敗");
    }
  }
  for (const el of document.querySelectorAll("nav button,#role,#skip,#balance"))
    el.disabled = false;
  const rpc = new BrowserProvider(engine, 31337, { cacheTimeout: -1 });
  rpc.pollingInterval = 150;
  return rpc;
}
async function boot() {
  const opts = new URLSearchParams(location.search);
  if (!live) {
    const { default: config } = await import("./deployment.json");
    return { config };
  }
  document.body.classList.add("hosted");
  if (opts.has("deploy")) {
    setupPage();
    return;
  }
  $(".local").textContent = "連線中";
  $(".wide").textContent = "正在確認網路";
  $("#skip").hidden = true;
  const sim = opts.has("demo");
  let plan =
    opts.has("legacy") || location.hash.startsWith("#govern/upgrade/")
      ? legacy
      : instant;
  let deployed = false,
    failed = false;
  if (!sim) {
    status("檢查 Sepolia 合約…");
    try {
      if (
        plan === instant &&
        (await read("eth_getCode", [instant.address, "latest"])) === "0x"
      )
        plan = legacy;
      deployed = (await read("eth_getCode", [plan.address, "latest"])) !== "0x";
    } catch {
      failed = true;
    }
  }
  const badge = $(".local"),
    note = $(".wide");
  if (!deployed) {
    badge.textContent = "模擬鏈";
    note.textContent = "僅在此分頁執行，重新整理會重設";
    $("#wallet").hidden = true;
    const link = document.createElement("a");
    link.className = "dark";
    link.href = sim ? "/" : "/?deploy=1";
    link.textContent = sim
      ? "返回首頁"
      : failed
        ? "檢查 Sepolia"
        : "部署至 Sepolia";
    $("nav").append(link);
    if (failed) status("Sepolia 暫時無法連線，正在載入模擬版。");
    const provider = await simulator();
    return { config: demo.config, provider, mode: "demo" };
  }
  badge.textContent = "Sepolia";
  note.innerHTML = '<a href="/?demo=1">體驗模擬版 ↗</a>';
  $("#role").closest("label").hidden = true;
  const provider = new BrowserProvider(
    { request: ({ method, params }) => read(method, params) },
    11155111,
    { cacheTimeout: -1 },
  );
  const { abi } = demo.config;
  const fund = new Contract(plan.address, abi, provider);
  const lock = await fund.authority();
  if (plan === instant) {
    if (
      lock !== plan.safe ||
      (await fund.operationsSafe()) !== plan.safe ||
      (await fund.usdc()) !== plan.token ||
      (await fund.version()) < 4n
    )
      throw Error("新代理設定不符，暫停連接。");
    note.innerHTML =
      '<a href="/?demo=1">體驗模擬版 ↗</a> · <a href="/?legacy=1">舊版平台</a>';
    return {
      config: {
        ...plan,
        instant: true,
        abi,
        accounts: [ZeroAddress],
        live: true,
      },
      provider,
      mode: "sepolia",
    };
  }
  badge.textContent = "Sepolia 舊版";
  note.innerHTML =
    '<a href="/">首頁</a> · <a href="/?deploy=1">部署新版</a> · <a href="/?demo=1">模擬版</a>';
  const timelock = new Contract(
    lock,
    [
      "function hasRole(bytes32,address) view returns(bool)",
      "function PROPOSER_ROLE() view returns(bytes32)",
    ],
    provider,
  );

  const safe = getCreateAddress({ from: plan.address, nonce: 2 });
  if (
    (await fund.usdc()) !== plan.token ||
    !(await timelock.hasRole(await timelock.PROPOSER_ROLE(), safe))
  )
    throw Error("Sepolia 治理或代幣設定不符，暫停連接。");
  return {
    config: { ...plan, lock, safe, abi, accounts: [ZeroAddress], live: true },
    provider,
    mode: "sepolia",
  };
}
boot()
  .then(async (runtime) => {
    if (runtime) {
      window.trustRuntime = runtime;
      await import("./main.js");
    }
  })
  .catch((e) => {
    console.error(e);
    status(e.message + "　可使用上方連結或重新整理。");
  });
