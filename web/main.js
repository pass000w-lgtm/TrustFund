import { mountFlow } from "./flow";
import { mountRisk } from "./risk";
import {
  Contract,
  JsonRpcProvider,
  BrowserProvider,
  getAddress,
  parseUnits,
  formatEther,
} from "ethers";
import {
  createIcons,
  Wallet,
  Plus,
  FastForward,
  Clock3,
  ShieldCheck,
  ArrowRight,
  Layers,
  Check,
  Copy,
  UserRound,
  RefreshCw,
  Search,
  Sparkles,
  ChevronLeft,
  ChevronRight,
} from "lucide";
import { governance } from "./governance.mjs";
import { wallet } from "./boot.js";
const { config, provider, mode } = window.trustRuntime;
const { address, abi, accounts, lock } = config;
const live = mode === "sepolia";
import { cover, validCID } from "./covers";
import {
  market,
  fmt,
  unit,
  money,
  short,
  esc,
  categories,
  phases,
} from "./market";
const $ = (s) => document.querySelector(s),
  icons = () =>
    createIcons({
      icons: {
        Wallet,
        Plus,
        FastForward,
        Clock3,
        ShieldCheck,
        ArrowRight,
        Layers,
        Check,
        Copy,
        UserRound,
        RefreshCw,
        Search,
        Sparkles,
        ChevronLeft,
        ChevronRight,
      },
    });
const rpc =
  provider ||
  new JsonRpcProvider(location.origin + "/rpc", 31337, {
    cacheTimeout: -1,
  });
rpc.pollingInterval = live ? 3500 : 250;
const fund = new Contract(address, abi, rpc);
const token = new Contract(
  config.token,
  [
    "function balanceOf(address) view returns(uint256)",
    "function allowance(address,address) view returns(uint256)",
    "function approve(address,uint256) returns(bool)",
    "function faucet()",
  ],
  rpc,
);
let stable = false;
const parts = [20, 30, 50];
let id = 1,
  who = accounts[0],
  external = null,
  tab = 0,
  project,
  now,
  busy = false,
  timer;
function notice(s) {
  const o = $("output");
  o.textContent = s;
  o.hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => (o.hidden = true), 5200);
}
async function run(fn) {
  if (busy) return;
  $("#error").textContent = "";
  busy = true;
  document.body.classList.add("busy");
  try {
    await fn();
  } catch (e) {
    console.error(e);
    if ($("dialog").open)
      $("#error").textContent = e.reason || e.shortMessage || e.message;
    notice(
      "操作未完成　" + (e.reason || e.shortMessage || e.message).slice(0, 140),
    );
  } finally {
    busy = false;
    document.body.classList.remove("busy");
  }
}
const modal = (title, body, action) => {
  $("#error").textContent = "";
  $("#modal").innerHTML = `<h2>${title}</h2>${body}`;
  $("#form").onsubmit = (e) => {
    e.preventDefault();
    if (action) run(() => action(new FormData(e.target)));
  };
  $("dialog").showModal();
  icons();
};
$(".close").onclick = () => $("dialog").close();
const send = (name, ...args) => transact(fund, name, ...args);
async function signer() {
  if (live && !external) throw Error("請先連接 Sepolia 錢包");
  if (external) {
    await verifyNetwork(external);
    if (!(await authorizedAccounts()).includes(who))
      throw Error("帳號授權已變更，請重新選擇錢包帳號。");
  }
  return (external || rpc).getSigner(who);
}
async function signed(contract, name, ...args) {
  const tx = await contract.connect(await signer())[name](...args);
  notice("等待鏈上確認…");
  const receipt = await rpc.waitForTransaction(
    tx.hash,
    1,
    live ? 180000 : 30000,
  );
  if (!receipt?.status) throw Error("請重新整理並確認交易狀態");
  return receipt;
}
async function transact(contract, name, ...args) {
  const receipt = await signed(contract, name, ...args);
  if (name === "launch") {
    id = Number(
      fund.interface.parseLog(
        receipt.logs.find(
          (l) => l.address.toLowerCase() === address.toLowerCase(),
        ),
      ).args.id,
    );
    tab = 0;
    history.pushState({}, "", "#project/" + id);
    window.scrollTo(0, 0);
  }
  $("dialog").close();
  await render();
  notice("交易已確認　" + short(receipt.hash));
}
const button = (action, label, style = "primary") =>
  `<button class="${style}" data-action="${action}">${label}</button>`;
let tracksFunding = false;
async function render() {
  const page = location.hash.startsWith("#govern/")
    ? "govern"
    : location.hash.slice(1);
  const version = await fund.version();
  const paused = version >= 4n && (await fund.fundingPaused());
  tracksFunding = version >= 4n;
  $("#new").disabled = paused;
  $("#new").textContent = paused ? "已暫停募資" : "＋ 發起專案";
  $("#pauseNotice").hidden = !paused;
  const match = page.match(/^project\/([1-9][0-9]*)$/);
  const section = match
    ? "project"
    : ["backed", "studio", "govern"].includes(page)
      ? page
      : "list";
  $("#skip").hidden = live || !match;
  $("#role").disabled = !!external;
  $("#wallet").innerHTML =
    '<i data-lucide="wallet"></i>' + (external ? short(who) : "連接錢包");
  document
    .querySelectorAll("nav a:not(.logo)")
    .forEach((link) => link.classList.toggle("selected", link.id === section));
  $("#wallet").title = external ? who + " ・ 切換或斷開連接" : "選擇錢包帳號";
  $("#balance").textContent = live
    ? external
      ? fmt(await token.balanceOf(who), true) + " USDC"
      : "Sepolia USDC"
    : fmt(await token.balanceOf(who), true) + " Mock USDC ＋";
  if (page === "ten" && (mode === "demo" || config.instant))
    return (await import("./ten")).preview({
      fund,
      who,
      signed,
      run,
      live,
      external,
      render,
    });
  if (section === "govern") {
    icons();
    return governance({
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
    });
  }
  if (!match) return market(fund, rpc, who, section, icons);
  id = Number(match[1]);
  if (!Number.isSafeInteger(id) || id > (await fund.count())) {
    $("#app").innerHTML = '<h1>找不到專案</h1><a href="#list">回到探索專案</a>';
    $("#skip").hidden = true;
    icons();
    return;
  }

  const [p, block, mine, refund, due, profile, finance] = await Promise.all([
    fund.project(id),
    rpc.getBlock("latest"),
    fund.pledged(id, who),
    fund.refundOf(id, who),
    fund.withdrawable(id),
    fund.profiles(id),
    fund.financing(id),
  ]);
  now = block.timestamp;
  project = p;
  stable = finance.stable;
  const eth = (n) => fmt(n, stable),
    currency = unit(stable);
  const balance =
    p.raised -
    p.released +
    (finance.status === 4n ? finance.bond : 0n) -
    p.refunded;
  const bondNames = ["免繳", "託管中", "可領回", "已領回", "併入退款"];
  const preset = stable ? 10000000n : parseUnits("0.1", 18);
  const creator = who === p.creator,
    stage = Number(p.stage),
    phase = Number(p.phase),
    expired = phase < 3 && p.deadline <= now;
  const percent = Number((p.raised * 10000n) / p.goal) / 100,
    remaining = eth(p.goal - p.raised);
  const days = Math.ceil((Number(p.deadline) - now) / 86400);
  $("#skip").disabled = phase >= 3 || expired;
  let controls = "";
  if (expired) controls = button("settle", "結算本期");
  else if (phase === 0 && paused) controls = "暫停接受贊助";
  else if (phase === 0)
    controls = creator
      ? "發起人不能贊助自己的專案。"
      : `<label for="amount">贊助金額</label><div class="amount"><input id="amount" value="${p.goal - p.raised < preset ? remaining : eth(preset)}" inputmode="decimal"><strong>${currency}</strong><button data-action="max">補足目標</button></div>${button("pledge", stable ? "授權 USDC 贊助" : '贊助專案 <i data-lucide="arrow-right"></i>')}`;
  else if (phase === 1)
    controls = creator
      ? `<label for="proof">第 ${stage + 1} 期成果說明${mode ? "（可填公開連結）" : ""}</label><textarea id="proof" maxlength="100"></textarea><label>驗收附件（選填）<input type="file" id="attachment" accept="image/png,image/jpeg,image/webp,application/pdf,video/mp4"></label><small>圖片、PDF 或 MP4，上限 10 MiB。檔案暫存本地，識別碼公開上鏈。</small>${button("submit", "提交驗收")}`
      : "等待發起人提交成果。逾期未交件可結算退款。";
  else if (phase === 3)
    controls = refund
      ? button("refund", "領取退款 " + money(refund, stable))
      : "目前沒有可領退款。";
  else if (phase === 4) controls = "三期驗收已完成。";
  if (phase === 2) {
    const voted = await fund.voted(id, stage, who);
    controls =
      `<b>送審內容</b><p>${proofText(p.evidence)}</p>同意 ${eth(p.yes)} ／ 反對 ${eth(p.no)} ${currency}<p>同意權重須超過總出資的 50%。</p>` +
      (expired
        ? controls
        : voted
          ? "已投票"
          : mine
            ? button("yes", "同意撥款") + button("no", "不同意", "secondary")
            : "限本案贊助者投票");
  }
  if (creator && due)
    controls += button(
      "withdraw",
      "提領已核准款 " + money(due, stable),
      "secondary",
    );
  if (creator && finance.status === 2n)
    controls += button(
      "claimBond",
      "領回保證金 " + money(finance.bond, stable),
      "secondary",
    );
  if (!paused && stable && phase === 0 && !creator && !expired)
    controls +=
      "<small>先授權本次金額，再確認贊助。若中途取消，可從頁首餘額撤銷授權。</small>";
  const rows = p.terms
    .map(
      (s, i) =>
        `<article class="${i < stage ? "done" : i === stage && phase < 3 ? "current" : ""}"><strong>${i < stage ? '<i data-lucide="check"></i>' : "0" + (i + 1)}</strong><div>${esc(s)}<small>${i < stage ? "已核准" : phase === 3 ? "已終止" : i === stage && phase !== 0 ? (expired ? "待結算" : phases[phase]) : "待驗收"}</small></div><b>${parts[i]}%</b></article>`,
    )
    .join("");
  $("#app").innerHTML =
    `<div class="crumb"><button data-action="list">探索專案</button>　/　專案 #${String(id).padStart(3, "0")} <button data-action="refresh" title="更新"><i data-lucide="refresh-cw"></i></button></div>
  <h1>${esc(p.title)}</h1>
  <div class="by"><i data-lucide="user-round"></i> 發起人 <code>${short(p.creator)}</code>　·　<i data-lucide="layers"></i> 3 期里程碑 ・ ${categories[profile.category]}</div>
  <div class="grid"><div class="left">
  <div class="art">${cover(id, profile)}<span><b></b> ${expired ? "待結算" : phases[phase]}</span></div>
  <p class="summary">${esc(profile.summary)}</p>
  <section class="flow" aria-label="即時資金流向">同步鏈上資金中…</section>
  <section class="risk"><div class="between"><b>✦ AI 募資風險分析</b><button class="secondary">開始分析</button></div>
  <div class="riskBody" aria-live="polite">點擊後將公開專案內容送至 Google Gemini 分析。無需錢包簽署。</div></section><div class="tabs">${["里程碑", "鏈上紀錄", "合約規則"].map((s, i) => button("tab" + i, s, tab === i ? "active" : "")).join("")}</div>
  <section id="details">${tab === 0 ? rows : tab === 1 ? "讀取中…" : rules()}</section></div>
  <aside><div class="card"><div class="muted">累積贊助金額</div>
  <div class="total">${eth(p.raised)} <span>${currency}</span></div>
  <div class="bar"><div style="width:${percent}%"></div></div>
  <div class="between"><strong>${percent}%</strong>目標 ${eth(p.goal)} ${currency}</div>
  <div class="time"><i data-lucide="clock-3"></i> ${phase >= 3 ? phases[phase] : expired ? "已截止，等待結算" : phases[phase] + "・剩餘 " + days + " 天"}</div>
  <div class="controls">${controls}</div>
  <div class="between">我的贊助 <b>${eth(mine)} ${currency}</b></div>
  <div class="between">已核准撥款 <b>${eth(p.released)} ${currency}</b></div>
  <div class="between">未撥餘額（含補償） <b>${eth(balance)} ${currency}</b></div></div>
  <div class="bondbox"><div class="between"><b>履約保證金 ${Number(finance.rate) / 100}%</b>${bondNames[finance.status]}</div><strong>${money(finance.bond, stable)}</strong><small>${finance.bond ? "達標後逾期未交件，保證金按出資比例加入退款。未達標、驗收未通過或完成履約則退還發起人。" : "本專案免繳保證金。"}</small></div>
  <div class="note"><i data-lucide="shield-check"></i><div><b>智能合約託管</b><p>每期驗收通過才撥款。逾期或未通過時，可按出資比例領回未核准的款項。</p><button data-action="copy">${short(address)} <i data-lucide="copy"></i></button></div></div></aside></div>`;
  mountFlow($(".flow"), {fund,rpc,id,live,money,address});
  mountRisk($(".risk"), { fund, id, p, finance, profile, expired });
  icons();
  if (tab === 1) {
    const logs = await rpc.getLogs({
      address,
      fromBlock: live ? Math.max(0, block.number - 3000) : 0,
      toBlock: "latest",
    });
    const names = {
      Created: "建立專案",
      Pledged: "贊助",
      Submitted: "送審",
      Voted: "投票",
      Approved: "核准撥款",
      Stopped: "開放退款",
      Paid: "提領",
      BondReturned: "保證金已領回",
      BondLocked: "保證金已鎖定",
      BondResolved: "保證金結算",
    };
    $("#details").innerHTML =
      (live ? "<small>最近 3,000 個區塊</small>" : "") +
      logs
        .reverse()
        .map((l) => {
          const e = fund.interface.parseLog(l);
          if (e?.args.id !== BigInt(id)) return "";
          const a = e.args;
          return `<p>#${l.blockNumber}　${a.refund ? "領取退款" : names[e.name]} ${a.who ? short(a.who) : ""} ${a.amount ? money(a.amount, stable) : ""} ${a.approve === undefined ? "" : a.approve ? "同意" : "反對"} ${a.evidence ? proofText(a.evidence) : ""}<small>${live ? `<a href="https://sepolia.etherscan.io/tx/${l.transactionHash}" target="_blank" rel="noopener">${l.transactionHash} ↗</a>` : l.transactionHash}</small></p>`;
        })
        .join("");
  }
}
function rules() {
  return `<p>募資期 30 天，達標即停止收款。未達標可全額取回。每期交件期限 30 天，提交成果後開放投票 7 天。</p><p>按贊助金額計票。同意金額超過全部贊助的 50% 才通過，依序核准 20%、30%、50%。任何人都可於截止後結算。</p><p>發起人需自行墊付首期費用。成果真實性由贊助者審查。拒絕、平票、參與不足或逾期會終止專案。退款按比例向下取整至幣種最小單位。</p><p>${config.instant ? "UUPS 升級經 2/3 Safe 同意即可執行，無等待期。" : "UUPS 合約升級須經 2/3 Safe 多簽與 48 小時時間鎖。"}V4 的暫停、恢復與費率調整由 Safe 多簽立即執行。升級可能影響現有資金。</p>新案可使用 ETH 或${live ? "Sepolia USDC" : "本地 Mock USDC"}，保證金以相同幣種計收，費率為 0% 時免繳。僅達標後逾期未交件才會扣除，已送審但未通過不扣。<p>USDC 合約</p><small>${config.token}</small>代理合約<small>${address}</small>時間鎖<small>${lock ?? "無"}</small>`;
}
$("#guide").onclick = () => modal("募資與驗收規則", rules());
$("#balance").onclick = () =>
  run(async () => {
    const remaining = await token.allowance(who, address);
    if (live) {
      modal(
        "Sepolia 測試 USDC",
        '<p>交易費以 Sepolia ETH 支付。<a href="https://faucet.circle.com/" target="_blank" rel="noopener">前往 Circle 領取測試幣 ↗</a></p>目前授權 ' +
          fmt(remaining, true) +
          " USDC" +
          (remaining ? '<button class="secondary">撤銷剩餘授權</button>' : ""),
        () => transact(token, "approve", address, 0n),
      );
      return;
    }
    modal(
      "測試幣與授權",
      `<p>本地 Mock USDC 僅供演示，沒有真實價值。交易 Gas 仍以測試 ETH 支付。</p>
 <p>平台剩餘授權額度　${fmt(remaining, true)} USDC</p><button class="primary">領取 10,000 Mock USDC</button>${remaining ? '<button type="button" id="revoke" class="secondary">撤銷剩餘授權</button>' : ""}`,
      () => transact(token, "faucet"),
    );
    if (remaining)
      $("#revoke").onclick = () =>
        run(() => transact(token, "approve", address, 0n));
  });
$("#new").onclick = () =>
  run(async () => {
    const rate = await fund.bondBps();
    modal(
      "發起專案",
      '<label>募資幣種<select id="asset" name="asset"><option value="usdc">Mock USDC</option><option value="eth">ETH</option></select></label><div class="pair"><label>分類<select name="category">' +
        categories
          .slice(1)
          .map((c, i) => `<option value="${i + 1}">${c}</option>`)
          .join("") +
        '</select></label><label>專案封面（選填）<input type="file" name="cover" accept="image/png,image/jpeg,image/webp"></label></div><small>JPEG、PNG 或 WebP，上限 10 MiB。檔案僅暫存本地。</small><label>專案簡介<textarea name="summary" required maxlength="180"></textarea></label>' +
        [
          "專案名稱",
          "募資目標",
          "第一期交付項目 · 20%",
          "第二期交付項目 · 30%",
          "第三期交付項目 · 50%",
        ]
          .map(
            (s, i) =>
              `<label>${s}<input name="${i}" required maxlength="${i === 0 ? 30 : 90}"></label>`,
          )
          .join("") +
        '<div class="bondbox" id="quote"></div><small>達標後若逾期未交件，保證金將補償贊助者。其餘結案情形可領回。</small><p>所有欄位公開上鏈，請勿填寫個資。</p><button class="primary">確認建立</button>',
      async (data) => {
        const [name, goal, ...terms] = [0, 1, 2, 3, 4].map((i) =>
          data.get(i).trim(),
        );
        const summary = data.get("summary").trim();
        if (!summary) throw Error("請填寫專案簡介");
        const usdc = data.get("asset") === "usdc";
        const amount = parseInput(goal, usdc);
        if (!name || terms.some((s) => !s) || amount < 100n)
          throw Error("請填齊所有欄位，目標至少 100 個最小單位");
        await ensureOpen();
        if ((await fund.bondBps()) !== rate)
          throw Error("保證金已變更，請重新開啟表單");
        const bond = quote(amount, rate);
        if (
          usdc &&
          bond > 0n &&
          !(await authorized(
            bond,
            $("#modal .primary"),
            "確認繳納保證金並建立",
          ))
        )
          return;
        const cid = await upload(data.get("cover"), true);
        return send(
          "launch",
          name,
          amount,
          terms,
          [Number(data.get("category")), summary, cid],
          usdc,
          rate,
          { value: usdc ? 0n : bond },
        );
      },
    );
    const update = () => {
      const usdc = $("#asset").value === "usdc";
      let total = "—";
      try {
        const n = parseInput($('[name="1"]').value, usdc);
        if (n >= 100n) total = money(quote(n, rate), usdc);
      } catch {}
      $("#quote").textContent =
        "發起人保證金 " + Number(rate) / 100 + "% ・ " + total;
      $("#modal .primary").textContent =
        rate === 0n
          ? "免保證金建立"
          : usdc
            ? "授權 USDC 保證金"
            : "繳納保證金並建立";
    };
    if (live) $("#asset option").textContent = "Sepolia USDC";
    $("#asset").onchange = update;
    $('[name="1"]').oninput = update;
    update();
  });
const quote = (goal, rate) => (goal * rate + 9999n) / 10000n;
async function ensureOpen() {
  if ((await fund.version()) >= 4n && (await fund.fundingPaused()))
    throw Error("已暫停募資，請重新讀取");
}
async function authorized(value, btn, txt) {
  if ((await token.balanceOf(who)) < value)
    throw Error("USDC 餘額不足，請從頁首領取測試幣");
  if ((await token.allowance(who, address)) < value) {
    await signed(token, "approve", address, value);
    notice("已授權 " + money(value, true) + "，請確認下一筆交易");
    btn.dataset.authorized = String(value);
    btn.textContent = txt;
    return false;
  }
  if (btn.dataset.authorized !== String(value)) {
    btn.dataset.authorized = String(value);
    btn.textContent = txt;
    notice("已有足夠授權，請確認金額再送出");
    return false;
  }
  return true;
}
$("#role").onchange = () =>
  run(async () => {
    who = accounts[$("#role").selectedIndex];
    await render();
  });
// Only the injected wallet can authorize accounts. Never select the first one implicitly.
async function authorizedAccounts() {
  const list = await window.ethereum.request({ method: "eth_accounts" });
  return [...new Set(list.map((a) => getAddress(a)))];
}
function disconnectWallet() {
  external = null;
  who = accounts[$("#role").selectedIndex] ?? accounts[0];
}
function showAccounts(list) {
  const entries = list
    .map((addr, index) => {
      const owner = config.owners?.indexOf(addr) ?? -1;
      const label =
        owner >= 0
          ? "簽署人 " + String.fromCharCode(65 + owner)
          : "錢包帳號 " + (index + 1);
      const current = external && who === addr;
      return `<button type="button" class="accountChoice" data-account="${addr}" aria-pressed="${!!current}"><span>${label}${current ? " ・ 使用中" : ""}</span><code>${addr}</code></button>`;
    })
    .join("");
  modal(
    "選擇錢包帳號",
    `<section id="accountPicker">
    <p>點選要使用的帳號。此處只列出錢包已授權給本站的地址。</p>
    ${entries || "<p>目前沒有已授權的帳號。</p>"}
    <button type="button" class="secondary" id="moreAccounts">授權其他帳號</button>
    <small>找不到帳號？在 MetaMask 的網站連線權限中勾選該帳號，再按「重新讀取帳號」。</small>
    <div class="between"><button type="button" id="readAccounts">重新讀取帳號</button>
    ${external ? '<button type="button" id="disconnect">斷開連接</button>' : ""}</div>
    </section>`,
  );
  for (const button of document.querySelectorAll("[data-account]")) {
    button.onclick = () =>
      run(async () => {
        const addr = button.dataset.account;
        if (!(await authorizedAccounts()).includes(addr))
          throw Error("帳號已移除，請重新讀取帳號。");
        const browser = live
          ? await wallet()
          : new BrowserProvider(window.ethereum);
        await verifyNetwork(browser);
        const selected = await browser.getSigner(addr);
        if ((await selected.getAddress()) !== addr)
          throw Error("帳號不符，請重新選擇。");
        external = browser;
        who = addr;
        $("dialog").close();
        await render();
      });
  }
  $("#readAccounts").onclick = () =>
    run(async () => showAccounts(await authorizedAccounts()));
  $("#moreAccounts").onclick = () =>
    run(async () => {
      try {
        await window.ethereum.request({
          method: "wallet_requestPermissions",
          params: [{ eth_accounts: {} }],
        });
      } catch (e) {
        if (e.code === 4001) throw Error("已取消授權。");
        throw Error("請在錢包的網站連線權限中新增帳號，再按「重新讀取帳號」。");
      }
      showAccounts(await authorizedAccounts());
    });
  if ($("#disconnect"))
    $("#disconnect").onclick = () =>
      run(async () => {
        disconnectWallet();
        $("dialog").close();
        await render();
      });
}
$("#wallet").onclick = () =>
  run(async () => {
    if (!window.ethereum)
      return modal(
        "連接測試錢包",
        "<p>請使用有安裝 MetaMask 的瀏覽器，選擇頁首標示的網路。</p>",
      );
    let list = await authorizedAccounts();
    if (!list.length) {
      await window.ethereum.request({ method: "eth_requestAccounts" });
      list = await authorizedAccounts();
    }
    showAccounts(list);
  });

let walletChange = 0;
async function walletChanged(networkChanged = false) {
  const picker = () => $("dialog").open && !!$("#accountPicker");
  if (!external && !picker()) return;
  const change = ++walletChange;
  while (busy) await new Promise((resolve) => setTimeout(resolve, 60));
  if (change !== walletChange || (!external && !picker())) return;
  await run(async () => {
    const list = await authorizedAccounts();
    const wasOpen = picker();
    const removed = external && (networkChanged || !list.includes(who));
    if (removed) {
      disconnectWallet();
      if (!wasOpen) $("dialog").close();
      await render();
    }
    if (wasOpen || (removed && list.length && !networkChanged))
      showAccounts(list);
    else if (removed) notice("錢包連線已變更，請重新選擇帳號。");
    else if (external && list[0] !== who && !$("dialog").open)
      showAccounts(list);
  });
}
if (mode !== "demo") {
  window.ethereum?.on?.("accountsChanged", () => walletChanged());
  window.ethereum?.on?.("chainChanged", (chain) => {
    // Switching to the requested network while picking an account is expected.
    if (chain !== (live ? "0xaa36a7" : "0x7a69")) walletChanged(true);
  });
}
$("#skip").onclick = () =>
  modal(
    "快轉本地鏈時間",
    '<p>這會同步推進所有專案的時間至本期截止。確定要繼續嗎？</p><button class="primary">確認快轉</button>',
    async () => {
      await rpc.send("evm_increaseTime", [
        Math.max(1, Number(project.deadline) - now),
      ]);
      await rpc.send("evm_mine", []);
      $("dialog").close();
      await render();
    },
  );
document.addEventListener("click", (e) => {
  const action = e.target.closest("[data-action]")?.dataset.action;
  if (!action) return;
  e.preventDefault();
  if (action === "list") {
    location.hash = "list";
    return;
  }
  run(async () => {
    if (action.startsWith("tab")) {
      tab = Number(action.slice(3));
      return render();
    }
    if (action === "refresh") return render();
    if (action === "copy") {
      await navigator.clipboard.writeText(address);
      return notice("已複製代理合約地址");
    }
    if (action === "max")
      return ($("#amount").value = fmt(project.goal - project.raised, stable));
    if (action === "pledge") {
      await ensureOpen();
      const value = parseInput($("#amount").value, stable);
      if (value <= 0n || value > project.goal - project.raised)
        throw Error("金額須大於零且不能超過剩餘目標");
      if (stable) {
        if (
          !(await authorized(
            value,
            $('[data-action="pledge"]'),
            "確認贊助 " + money(value, true),
          ))
        )
          return;
        return send("pledgeUSDC", id, value);
      }
      return send(action, id, { value });
    }
    if (action === "submit") {
      const proof = $("#proof").value.trim();
      if (!proof) throw Error("請先填寫成果");
      const cid = await upload($("#attachment").files[0]);
      return send(action, id, cid ? proof + "\nipfs://" + cid : proof);
    }
    if (action === "yes" || action === "no")
      return send("vote", id, action === "yes");
    return send(action, id);
  });
});
run(render);

// Reflect pauses submitted from another wallet without interrupting a form.
// The contract itself enforces the restriction from the execution block.
if (live) {
  let checking = false;
  const idle = () => !document.hidden && !busy && !$("dialog").open;
  async function syncFunding() {
    if (!tracksFunding || checking || !idle()) return;
    checking = true;
    try {
      const paused = await fund.fundingPaused();
      if (idle() && paused !== $("#new").disabled) await run(render);
    } catch {
      // Retry after the next block. Never assume a failed read means open.
    } finally {
      checking = false;
    }
  }
  document.addEventListener("visibilitychange", syncFunding);
  setInterval(syncFunding, 12000);
}
async function upload(file, coverOnly = false) {
  if (!file?.name) return "";
  if (file.size > 10485760) throw Error("上限 10 MiB");
  if (coverOnly && !file.type.startsWith("image/")) throw Error("請選擇圖片");
  const r = await fetch("/files/", {
    method: "POST",
    body: file,
    headers: { "X-TrustFund": "upload" },
  });
  if (!r.ok) throw Error(await r.text());
  return (await r.json()).cid;
}
function proofText(s) {
  if (mode) return esc(s);
  const i = s.lastIndexOf("ipfs://"),
    key = s.slice(i + 7);
  if (i < 0 || !validCID(key)) return esc(s);
  return (
    esc(s.slice(0, i)) +
    '<a class="proofLink" download href="/files/' +
    key +
    '">下載本地附件<small>' +
    key +
    "</small></a>"
  );
}
window.addEventListener("hashchange", async () => {
  while (busy) await new Promise((r) => setTimeout(r, 50));
  $("dialog").close();
  tab = 0;
  window.scrollTo(0, 0);
  await run(render);
});

// Chain IDs and deterministic Hardhat addresses alone do not identify a particular demo session.
async function verifyNetwork(browser) {
  if (live) {
    if (
      (await browser.send("eth_chainId", [])) !== "0xaa36a7" ||
      (await browser.getCode(address)) === "0x"
    )
      throw Error("請連接 Ethereum Sepolia");
    return;
  }
  if ((await browser.getNetwork()).chainId !== 31337n)
    throw Error("請先切換至 Hardhat 31337 網路");
  const reference = await rpc.getBlock("latest");
  const block = await browser.getBlock(reference.number);
  if (!block || block.hash !== reference.hash)
    throw Error("錢包與網頁必須使用同一個本機測試節點");
}

function parseInput(v, usdc) {
  try {
    return parseUnits(v.trim(), usdc ? 6 : 18);
  } catch {
    throw Error(
      usdc
        ? "請輸入 USDC 數字，最多 6 位小數"
        : "請輸入 ETH 數字，最多 18 位小數",
    );
  }
}
