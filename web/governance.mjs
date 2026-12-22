import {
  Contract,
  Interface,
  keccak256,
  ZeroAddress,
  ZeroHash,
  id,
  concat,
  zeroPadValue,
} from "ethers";
const safeABI = [
  "function getOwners() view returns(address[])",
  "function getThreshold() view returns(uint256)",
  "function nonce() view returns(uint256)",
  "function approveHash(bytes32)",
  "function approvedHashes(address,bytes32) view returns(uint256)",
  "function getTransactionHash(address,uint256,bytes,uint8,uint256,uint256,uint256,address,address,uint256) view returns(bytes32)",
  "function execTransaction(address,uint256,bytes,uint8,uint256,uint256,uint256,address,address,bytes) returns(bool)",
];
const lockABI = [
  "function getMinDelay() view returns(uint256)",
  "function getTimestamp(bytes32) view returns(uint256)",
  "function schedule(address,uint256,bytes,bytes32,bytes32,uint256)",
  "function execute(address,uint256,bytes,bytes32,bytes32)",
  "function hashOperation(address,uint256,bytes,bytes32,bytes32) view returns(bytes32)",
];

// Each owner signs an on-chain approval. Safe verifies sorted pre-approved hash signatures.
export const signatures = (owners) =>
  concat(
    [...owners]
      .sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()))
      .map((o) => concat([zeroPadValue(o, 32), ZeroHash, "0x01"])),
  );

export function parseRate(input, version) {
  const value = input.trim();
  if (!/^\d{1,3}(?:\.\d{1,2})?$/.test(value))
    throw Error("請輸入百分比，最多兩位小數");
  const [whole, fraction = ""] = value.split(".");
  const bps = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
  if (bps > 10000n || (version < 4 && (bps < 100n || bps > 1000n)))
    throw Error(version < 4 ? "V3 限 1% 至 10%" : "請輸入 0% 至 100%");
  return bps;
}

const actions = new Interface([
  "function setFundingPaused(bool)",
  "function setBondBps(uint16)",
  "function upgradeToAndCall(address,bytes)",
]);

// A link pins the exact action AND Safe nonce. No arbitrary calldata from URLs.
export async function policy(fund, rpc, config, choice, pinned) {
  const safe = new Contract(config.safe, safeABI, rpc),
    lock = new Contract(config.lock, lockABI, rpc);
  const [nonce, rate, delay, owners, threshold, block] = await Promise.all([
    safe.nonce(),
    fund.bondBps(),
    lock.getMinDelay(),
    safe.getOwners(),
    safe.getThreshold(),
    rpc.getBlock("latest"),
  ]);
  if (choice === undefined)
    return {
      safe,
      lock,
      rate,
      nonce,
      delay,
      owners,
      threshold: Number(threshold),
      approved: [],
      action: "",
      next: null,
      eta: 0n,
    };
  const action = choice;
  const next = /^\d{1,5}$/.test(action) ? BigInt(action) : null;
  let data;
  if (next !== null && next <= 10000n)
    data = actions.encodeFunctionData("setBondBps", [next]);
  else if (action === "pause" || action === "resume")
    data = actions.encodeFunctionData("setFundingPaused", [action === "pause"]);
  else if (action === "upgrade")
    data = actions.encodeFunctionData("upgradeToAndCall", [
      config.implementation,
      "0x",
    ]);
  else throw Error("未知提案");
  const serial = pinned ?? nonce;
  const args = [fund.target, 0, data, ZeroHash, id("TrustFund/Bond/" + serial)];
  const eta = await lock.getTimestamp(await lock.hashOperation(...args));
  const queued = eta > 1n;
  const call = lock.interface.encodeFunctionData("schedule", [...args, delay]);
  const tx = [lock.target, 0, call, 0, 0, 0, 0, ZeroAddress, ZeroAddress];
  const hash = await safe.getTransactionHash(...tx, serial);
  const votes = await Promise.all(
    owners.map((o) => safe.approvedHashes(o, hash)),
  );
  const approved = owners.filter((_, i) => votes[i] === 1n);
  return {
    action,
    nonce,
    serial,
    safe,
    lock,
    rate,
    next,
    delay,
    owners,
    threshold: Number(threshold),
    hash,
    tx,
    args,
    approved,
    queued,
    eta,
    seconds: Number(eta) - block.timestamp,
  };
}

import upgrade from "./v4.json" with { type: "json" };
const $ = (s) => document.querySelector(s);
const routePattern = /^#govern\/(upgrade|pause|resume|\d{1,5})\/(\d{1,20})$/;
const description = (action) =>
  ({
    pause: "暫停募資",
    resume: "恢復募資",
    upgrade: "升級至 V4",
  })[action] ?? "履約保證金設為 " + Number(action) / 100 + "%";

async function checkImplementation(provider, blockTag = "latest") {
  const code = await provider.getCode(upgrade.address, blockTag);
  if (code === "0x") return false;
  if (keccak256(code) !== upgrade.runtimeHash)
    throw Error("V4 程式碼不符，停止升級");
  return true;
}

export async function governance({
  fund,
  rpc,
  config,
  who,
  run,
  transact,
  render,
  modal,
  version,
  paused,
  signer,
}) {
  const modern = version >= 4n;
  const route = location.hash.match(routePattern);
  const deployed = !modern && config.live && (await checkImplementation(rpc));
  const g = await policy(
    fund,
    rpc,
    { ...config, implementation: upgrade.address },
    route?.[1],
    route ? BigInt(route[2]) : undefined,
  );
  const {
    action,
    serial,
    nonce,
    rate,
    next,
    delay,
    owners,
    threshold,
    approved,
    queued,
    seconds,
    eta,
    safe,
    lock,
  } = g;
  const canSign = owners.includes(who) && !approved.includes(who);
  const enough = approved.length >= threshold;
  const valid =
    next !== null
      ? next !== rate && (modern || (next >= 100n && next <= 1000n))
      : action === "upgrade"
        ? deployed
        : modern && action === (paused ? "resume" : "pause");
  const key = "trustfund:proposals:" + fund.target;
  let recent = [];
  if (config.live) {
    try {
      const links = JSON.parse(localStorage.getItem(key) || "[]");
      recent = [...new Set([location.hash, ...links])]
        .filter((l) => typeof l === "string" && routePattern.test(l))
        .slice(0, 12);
      localStorage.setItem(key, JSON.stringify(recent));
    } catch {}
  }
  const details =
    next !== null
      ? `<p>目標 1,000 USDC 的新專案需繳 ${Number(next) / 10} USDC。既有專案維持原比例。</p>`
      : action === "upgrade"
        ? `<p>保留代理地址、專案與目前費率。啟用 0–100% 自訂費率及暫停、恢復募資。</p><small>V4 實作地址<br>${upgrade.address}</small>`
        : `<p>${action === "pause" ? "停止發起新案及所有 ETH、USDC 贊助。" : "重新開放發起及未截止專案的贊助。"}原有截止日照常計時，交件、投票、結算、提款及退款不受影響。</p>`;
  const state =
    eta === 1n
      ? "已執行"
      : queued
        ? seconds > 0
          ? "時間鎖等待中"
          : "已解鎖"
        : serial !== nonce
          ? "提案序號失效"
          : !valid
            ? "目前無法執行"
            : enough
              ? "可送交時間鎖"
              : "徵求簽署";
  const controls =
    eta === 1n
      ? '<p class="hint">已完成，請核對上方最新狀態。</p>'
      : queued
        ? `<p>鏈上解鎖時間　${new Date(Number(eta) * 1000).toLocaleString("zh-TW")}</p>
       <button class="primary" id="executePolicy" ${!valid || (config.live && seconds > 0) ? "disabled" : ""}>${seconds > 0 ? (config.live ? "等待解鎖" : "快轉至解鎖時間") : "執行提案"}</button>`
        : serial !== nonce || !valid
          ? '<p class="hint">請返回治理頁依最新狀態重新建立提案。</p>'
          : enough
            ? '<button class="primary" id="queuePolicy">送交時間鎖</button>'
            : canSign
              ? '<button class="primary" id="signPolicy">簽署同意</button>'
              : '<p class="hint">請連接尚未同意的 Safe 簽署人錢包。</p>';
  const review = `<small>Safe 序號 ${serial} ・ ${state}</small>
    <h2>${description(action)}</h2>${details}
    <div class="between"><b>同意簽署</b>${approved.length} / ${threshold} 票</div>
    ${owners.map((o, i) => `<div class="signer"><b>簽署人 ${"ABC"[i]} ${o === who ? "（你）" : ""}</b><code>${o.slice(0, 6)}…${o.slice(-4)}</code><span>${approved.includes(o) ? "✓ 已同意" : "尚未同意"}</span></div>`).join("")}
    ${controls}<small>Safe 交易雜湊<br>${g.hash}</small>
    ${config.live ? '<button id="sharePolicy" class="secondary">複製提案連結</button><p>請保留此網址，供其他簽署人核對、排程和到期後執行。</p>' : ""}
    <a href="#govern">← 返回治理頁</a>`;
  const draft = `<h2>調整履約保證金</h2>
    <form id="rateForm"><label>新專案保證金比例（%）<input id="rateInput" inputmode="decimal" required placeholder="例如 7.25"></label>
    <p>${modern ? "0 至 100，輸入 0 可免收保證金" : "V3 可設定 1 至 10"}，最多兩位小數。既有專案不變。</p>
    <button class="primary">預覽費率提案</button></form>
    <hr><h2>募資服務</h2>
    <p>暫停期間禁止發起新案與贊助。原有期限繼續計時，仍可交件、投票、結算、提款與退款。</p>
    ${
      modern
        ? `<a class="secondary" href="#govern/${paused ? "resume" : "pause"}/${nonce}">預覽${paused ? "恢復" : "暫停"}募資提案</a>`
        : `<p class="hint">需先升級 V4 才能暫停、恢復募資，或將保證金設為 0–100%。</p>
    <small>V4 實作合約<br>${upgrade.address}</small>
    ${
      deployed
        ? `<a class="secondary" href="#govern/upgrade/${nonce}">預覽 V4 升級提案</a>`
        : config.live
          ? '<button class="secondary" id="deployV4">部署 V4 實作合約</button><p>僅需一位錢包支付測試 Gas。部署後仍需多簽排程升級。</p>'
          : ""
    }`
    }`;
  $("#app").innerHTML =
    `<div class="dash gov"><div class="marketTitle"><h1>多簽治理</h1><button data-action="refresh">重新讀取</button></div>
    <p>${config.live ? "Sepolia" : "本機模擬"} ・ V${version}　募資${paused ? "已暫停" : "開放中"}　目前保證金 <b>${Number(rate) / 100}%</b></p>
    <div class="grid"><section class="card">${route ? review : draft}</section>
    <aside class="card"><h2>治理流程</h2><b>${owners.length} 人中至少 ${threshold} 人同意</b>
    <p>先預覽並分享同一提案。簽署後仍須送交時間鎖，同序號只有一份提案能排程。</p>
    <b>延遲 ${Number(delay) / 3600} 小時</b><p>從排程成功起算，期滿後任何人都可執行。暫停及恢復也適用。</p>
    ${
      recent.length
        ? `<h3>此裝置最近開啟</h3>${recent
            .map((l) => {
              const [, a, n] = l.match(routePattern);
              return `<p><a href="${l}">#${n}　${description(a)} ↗</a></p>`;
            })
            .join("")}`
        : ""
    }
    <b>Safe 錢包</b><small>${safe.target}</small><b>時間鎖</b><small>${lock.target}</small></aside></div></div>`;
  if (!route) {
    $("#rateForm").onsubmit = (e) => {
      e.preventDefault();
      run(async () => {
        const bps = parseRate($("#rateInput").value, version);
        if (bps === rate) throw Error("請輸入與目前不同的比例");
        location.hash = "govern/" + bps + "/" + nonce;
      });
    };
    if ($("#deployV4"))
      $("#deployV4").onclick = () =>
        run(async () => {
          const sender = await signer();
          const provider = sender.provider;
          if (await checkImplementation(provider)) return render();
          if (
            keccak256(await provider.getCode(upgrade.factory)) !==
            "0x2fa86add0aed31f33a762c9d88e807c475bd51d0f52bd0955754b2608f7e4989"
          )
            throw Error("部署工廠驗證失敗");
          const tx = { to: upgrade.factory, data: upgrade.data, value: 0n };
          const gas = await sender.estimateGas(tx);
          modal(
            "部署 V4 實作合約",
            `<p>Sepolia ・ 預估 ${gas.toLocaleString()} Gas。金額 0 ETH，不授權代幣。</p><p>工廠 ${upgrade.factory}</p><p>預計地址 ${upgrade.address}</p><button class="primary">開啟錢包確認</button>`,
            async () => {
              const checked = await signer();
              if (await checkImplementation(checked.provider))
                throw Error("已部署，請重新讀取");
              const sent = await checked.sendTransaction(tx);
              $("#modal").innerHTML =
                `<p>等待確認，請勿重送。</p><a target="_blank" rel="noopener" href="https://sepolia.etherscan.io/tx/${sent.hash}">查看交易 ↗</a>`;
              const receipt = await sent.wait(1, 240000);
              if (
                !receipt ||
                !(await checkImplementation(
                  checked.provider,
                  receipt.blockNumber,
                ))
              )
                throw Error("請檢查部署收據");
              $("dialog").close();
              await render();
            },
          );
        });
    return;
  }
  if ($("#sharePolicy"))
    $("#sharePolicy").onclick = () =>
      run(async () => {
        await navigator.clipboard.writeText(location.href);
        $("#sharePolicy").textContent = "已複製提案連結";
      });
  if ($("#signPolicy"))
    $("#signPolicy").onclick = () =>
      run(() => transact(safe, "approveHash", g.hash));
  if ($("#queuePolicy"))
    $("#queuePolicy").onclick = () =>
      run(() =>
        transact(
          safe,
          "execTransaction",
          ...g.tx,
          signatures(approved.slice(0, threshold)),
        ),
      );
  if ($("#executePolicy"))
    $("#executePolicy").onclick = () =>
      seconds <= 0
        ? run(() => transact(lock, "execute", ...g.args))
        : modal(
            "快轉本地鏈時間",
            '<p>所有專案的截止時間也會一起推進。</p><button class="primary">確認快轉</button>',
            async () => {
              await rpc.send("evm_increaseTime", [seconds]);
              await rpc.send("evm_mine", []);
              $("dialog").close();
              await render();
            },
          );
}
