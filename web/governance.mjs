import {
  Contract,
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

export async function policy(fund, rpc, config) {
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
  const next = rate === 500n ? 600n : 500n;
  const operation = (n) => [
    fund.target,
    0,
    fund.interface.encodeFunctionData("setBondBps", [next]),
    ZeroHash,
    id("TrustFund/Bond/" + n),
  ];
  const previous = operation(nonce - 1n);
  const eta = nonce
    ? await lock.getTimestamp(await lock.hashOperation(...previous))
    : 0n;
  const queued = eta > 1n;
  const args = queued ? previous : operation(nonce);
  const call = lock.interface.encodeFunctionData("schedule", [...args, delay]);
  const tx = [lock.target, 0, call, 0, 0, 0, 0, ZeroAddress, ZeroAddress];
  const hash = await safe.getTransactionHash(
    ...tx,
    queued ? nonce - 1n : nonce,
  );
  const votes = await Promise.all(
    owners.map((o) => safe.approvedHashes(o, hash)),
  );
  const approved = owners.filter((_, i) => votes[i] === 1n);
  return {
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

export async function governance({
  fund,
  rpc,
  config,
  who,
  run,
  transact,
  render,
  modal,
}) {
  const g = await policy(fund, rpc, config);
  const {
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
  const $ = (s) => document.querySelector(s);
  $("#app").innerHTML =
    `<div class="dash"><div class="marketTitle"><h1>多簽治理</h1><button data-action="refresh">重新讀取</button></div>
 <p>Safe 多簽錢包負責提出合約升級與保證金規則變更。${config.live ? "僅供 Sepolia 測試。" : "示範帳號可切換，請勿使用真實資產。"}</p>
 <div class="grid"><section class="card"><small>新專案規則 ・ ${queued ? (seconds > 0 ? "時間鎖等待中" : "可執行") : enough ? "可送交時間鎖" : "徵求簽署"}</small>
 <h2>調整履約保證金比例</h2><div class="rate">${Number(rate) / 100}% → ${Number(next) / 100}%</div>
 <p>以 1,000 USDC 為例，發起人須繳的保證金將由 ${Number(rate) / 10} 調整為 ${Number(next) / 10} USDC。既有專案維持原比例。</p>
 <div class="between"><b>同意簽署</b>${approved.length} / ${threshold} 票</div>
 ${owners.map((o, i) => `<div class="signer"><b>簽署人 ${"ABC"[i]} ${o === who ? "（你）" : ""}</b><code>${o.slice(0, 6)}…${o.slice(-4)}</code><span>${approved.includes(o) ? "✓ 已同意" : "尚未同意"}</span></div>`).join("")}
 ${
   queued
     ? `<p>鏈上解鎖時間　${new Date(Number(eta) * 1000).toLocaleString("zh-TW")}</p>
 <button class="primary" id="executePolicy" ${config.live && seconds > 0 ? "disabled" : ""}>${seconds > 0 ? (config.live ? "等待解鎖" : "快轉至解鎖時間") : "執行新比例"}</button>`
     : enough
       ? '<button class="primary" id="queuePolicy">送交時間鎖</button>'
       : canSign
         ? '<button class="primary" id="signPolicy">簽署同意</button>'
         : '<p class="hint">請切換至尚未同意的簽署人帳號。</p>'
 }
 <small>Safe 交易雜湊<br>${g.hash}</small></section>
 <aside class="card"><h2>治理權限</h2><b>${owners.length} 人中至少 ${threshold} 人同意</b><p>不同地址各自簽署後，才能將變更排入時間鎖。</p>
 <b>延遲 ${Number(delay) / 3600} 小時</b><p>到期後任何人都能提交已核准的交易。管理者無法直接改動比例。</p>
 <b>Safe 錢包</b><small>${safe.target}</small><b>時間鎖</b><small>${lock.target}</small></aside></div></div>`;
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
