import { cover } from "./covers";
import { formatUnits } from "ethers";
export const categories = [
  "未分類",
  "藝術文化",
  "環境生態",
  "生活設計",
  "教育公益",
  "其他",
];
export const phases = [
  "募資中",
  "待交件",
  "驗收投票",
  "開放退款",
  "已完成",
  "待結算",
];
export const fmt = (n, stable = false) =>
  formatUnits(n, stable ? 6 : 18).replace(/\.0$/, "");
export const unit = (stable) => (stable ? "USDC" : "ETH");
export const money = (n, stable) => fmt(n, stable) + " " + unit(stable);
export const short = (a) => a.slice(0, 6) + "…" + a.slice(-4);
export function esc(s) {
  const el = document.createElement("span");
  el.textContent = s;
  return el.innerHTML;
}
const $ = (s) => document.querySelector(s);
const icon = (name) => `<i data-lucide="${name}"></i>`;
const pct = (p) => Number((p.raised * 10000n) / p.goal) / 100;
const bar = (p) =>
  `<div class="bar"><div style="width:${pct(p)}%"></div></div>`;
const open = (id, txt, css = "") =>
  `<a href="#project/${id}" class="${css}">${txt}</a>`;
const title = (p) => esc(p.title);
let query = "",
  filter = -1,
  phase = -1,
  slide = 0;
export async function market(fund, rpc, who, page, icons) {
  const [count, block] = await Promise.all([
    fund.count(),
    rpc.getBlock("latest"),
  ]);
  const snapshot = { blockTag: block.number };
  const items = await Promise.all(
    Array.from({ length: Number(count) }, async (_, i) => {
      const id = i + 1;
      const [p, meta, finance, mine] = await Promise.all([
        fund.project(id, snapshot),
        fund.profiles(id, snapshot),
        fund.financing(id, snapshot),
        page === "list" ? 0n : fund.pledged(id, who, snapshot),
      ]);
      const days = Math.ceil((Number(p.deadline) - block.timestamp) / 86400);
      const status = p.phase < 3n && days <= 0 ? 5 : Number(p.phase);
      return {
        id,
        p,
        meta,
        mine,
        days,
        status,
        stable: finance.stable,
        finance,
      };
    }),
  );
  if (page !== "list") {
    const managing = page === "studio";
    const selected = items.filter((x) =>
      managing ? x.p.creator === who : x.mine > 0n,
    );
    await Promise.all(
      selected.map(async (x) => {
        x.due = managing
          ? await fund.withdrawable(x.id, snapshot)
          : await fund.refundOf(x.id, who, snapshot);
        x.bondDue = managing && x.finance.status === 2n;
        x.canVote =
          !managing &&
          x.status === 2 &&
          !(await fund.voted(x.id, x.p.stage, who, snapshot));
      }),
    );
    dashboard(selected, who, managing, icons);
    icons();
    return;
  }
  $("#app").innerHTML = `<section id="feature"></section>
 <section class="market"><div class="marketTitle"><h1>探索專案</h1>
 <label class="search">${icon("search")}<input aria-label="搜尋專案" id="query" type="search" placeholder="搜尋專案或關鍵字"></label>
 <select id="phase" aria-label="專案狀態"><option value="-1">全部狀態</option>${phases.map((s, i) => `<option value="${i}">${s}</option>`).join("")}</select></div>
 <div class="chips">${["全部", ...categories.slice(1)].map((c, i) => `<button data-cat="${i || -1}">${c}</button>`).join("")}<small id="found"></small></div>
 <div id="results"></div></section>`;
  if (!items.length) {
    $("#feature").innerHTML = !$("#pauseNotice").hidden
      ? '<div class="pitch"><h2>募資暫停中</h2><p>恢復後即可發起專案。</p><a class="see" href="/?demo=1">體驗模擬版</a></div>'
      : '<div class="pitch"><h2>開始第一個募資專案</h2><p>連接 Sepolia 錢包後即可發起專案。想先熟悉操作，可以用模擬版體驗募資與退款。</p><a class="see" href="/?demo=1">體驗模擬版</a></div>';
  }
  const picks = items.slice(0, 3);
  function feature() {
    if (!picks.length) return;
    slide %= picks.length;
    const { p, id, meta } = picks[slide];
    $("#feature").innerHTML =
      `${cover(id, meta)}<div class="veil"></div><div class="pitch">
   <div class="tagline">${icon("sparkles")} 精選專案 <span></span> ${categories[meta.category]}</div>
   <h2>${title(p).replace("・", "<br>")}</h2>
   <p>${esc(meta.summary)}</p>
   ${open(id, "查看專案" + icon("arrow-right"), "see")}</div>
   <div class="pager"><b>0${slide + 1}</b><em></em>0${picks.length}<button id="prev" aria-label="上一個精選">${icon("chevron-left")}</button><button id="next" aria-label="下一個精選">${icon("chevron-right")}</button></div>`;
    $("#prev").onclick = () => {
      slide = (slide + picks.length - 1) % picks.length;
      feature();
    };
    $("#next").onclick = () => {
      slide++;
      feature();
    };
    icons();
  }
  function show() {
    const filtered = items.filter(
      ({ p, meta, status, id, stable }) =>
        (filter === -1 || Number(meta.category) === filter) &&
        (phase === -1 || status === phase) &&
        [unit(stable), p.title, meta.summary, ...p.terms, p.creator, "#" + id]
          .join(" ")
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
    );
    document
      .querySelectorAll("[data-cat]")
      .forEach((b) =>
        b.setAttribute("aria-pressed", Number(b.dataset.cat) === filter),
      );
    $("#found").textContent = filtered.length + " 個專案";
    $("#results").innerHTML =
      filtered
        .sort((a, b) => Number(b.stable) - Number(a.stable))
        .map(({ p, meta, days, status, id, stable, finance }) =>
          open(
            id,
            `<div class="thumb">${cover(id, meta)}<span class="badge s${status}">${phases[status]}</span></div>
 <div class="info"><small>${categories[meta.category]} <span>／</span> #${String(id).padStart(3, "0")}${finance.bond ? " ・ 保證金 " + Number(finance.rate) / 100 + "%" : ""}</small>
 <h3>${title(p)}</h3>
 <div class="between"><strong>${money(p.raised, stable)}</strong><b>${pct(p)}%</b></div>${bar(p)}
 <div class="between"><span>目標 ${money(p.goal, stable)}</span>${status < 3 ? "剩餘 " + days + " 天" : phases[status]}</div></div>`,
            "tile",
          ),
        )
        .join("") ||
      '<div class="blank">找不到符合條件的專案。<button id="clear" class="secondary">清除篩選</button></div>';
    if ($("#clear"))
      $("#clear").onclick = () => {
        filter = phase = -1;
        query = $("#query").value = "";
        $("#phase").value = "-1";
        show();
      };
  }
  $("#query").value = query;
  $("#phase").value = phase;
  $("#query").oninput = (e) => {
    query = e.target.value;
    show();
  };
  $("#phase").onchange = (e) => {
    phase = Number(e.target.value);
    show();
  };
  document.querySelectorAll("[data-cat]").forEach(
    (b) =>
      (b.onclick = () => {
        filter = Number(b.dataset.cat);
        show();
      }),
  );
  feature();
  show();
  icons();
}
function dashboard(items, who, managing, icons) {
  const total = (fn, stable) =>
    money(
      items.filter((x) => x.stable === stable).reduce((n, x) => n + fn(x), 0n),
      stable,
    );
  const needs = (x) =>
    x.status === 5 ||
    x.canVote ||
    x.due > 0n ||
    x.bondDue ||
    (managing && x.status === 1);
  const stat = (name, fn) =>
    `<div><small>${name}</small><strong>${total(fn, false)}</strong><br>${total(fn, true)}</div>`;
  $("#app").innerHTML =
    `<div class="dash"><div class="marketTitle"><h1>${managing ? "發起人後台" : "我的贊助"}</h1>
 <code>${short(who)}</code><button title="重新讀取" data-action="refresh">${icon("refresh-cw")}</button></div>
 <div class="metrics">${stat(managing ? "累計募得" : "累計贊助", (x) => (managing ? x.p.raised : x.mine))}${stat(managing ? "可提領" : "可退款", (x) => x.due)}${managing ? stat("可領回保證金", (x) => (x.bondDue ? x.finance.bond : 0n)) : "<div><small>待投票</small><strong>" + items.filter((x) => x.canVote).length + " 案</strong></div>"}</div>
 <div class="tabs"><button class="active" id="all">全部專案（${items.length}）</button><button id="tasks">待處理（${items.filter(needs).length}）</button></div>
 <section id="work"></section></div>`;
  function draw(pending) {
    $("#tasks").classList.toggle("active", pending);
    $("#all").classList.toggle("active", !pending);
    $("#work").innerHTML =
      items
        .filter((x) => !pending || needs(x))
        .map((x) => {
          const { p, meta, id, status, mine, due, canVote, stable, bondDue } =
            x;
          const actions = [
            status === 5 && "結算本期",
            canVote && "前往投票",
            bondDue && "領回保證金",
            managing && status === 1 && "提交驗收",
            due > 0n && (managing ? "提領 " : "退款 ") + money(due, stable),
          ].filter(Boolean);
          return open(
            id,
            `<div class="mini">${cover(id, meta)}</div><div class="projectTitle"><small>${phases[status]} ・ 已通過 ${p.stage}/3 期</small><h3>${title(p)}</h3></div>
  <div class="sums">${managing ? "募得 " + fmt(p.raised, stable) + " / " + money(p.goal, stable) : "已贊助 " + money(mine, stable)}${bar(p)}</div>
  <span class="task">${actions.join(" ／ ") || "查看專案"} ${icon("arrow-right")}</span>`,
            "workRow",
          );
        })
        .join("") ||
      `<div class="blank">${pending ? "目前沒有待處理的專案" : managing ? "這個地址尚未發起專案" : "這個地址尚未贊助專案"}<p>${managing ? '<button class="secondary" id="start">發起專案</button>' : '<a href="#list">探索專案 →</a>'}</p></div>`;
    if ($("#start")) {
      $("#start").disabled = $("#new").disabled;
      if ($("#new").disabled) $("#start").textContent = "募資已暫停";
      $("#start").onclick = () => $("#new").click();
    }
  }
  $("#all").onclick = () => {
    draw(false);
    icons();
  };
  $("#tasks").onclick = () => {
    draw(true);
    icons();
  };
  draw(false);
}
