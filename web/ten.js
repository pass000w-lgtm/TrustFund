import { parseEther, formatEther } from "ethers";
const rows = [
  [
    "霧林筆記・山徑苔蘚圖誌",
    2,
    12,
    "沿三條中海拔步道拍攝微距影像，讓登山者認識腳下的苔蘚。",
    "公開三條調查路線",
    "完成二十種苔蘚圖卡",
    "發布可下載的步道圖誌",
  ],
  [
    "潮汐信箱・海邊的聲音明信片",
    1,
    7,
    "採集漁港清晨與黃昏的環境音，搭配手繪明信片收藏海岸記憶。",
    "完成兩段錄音樣本",
    "交付六張插畫初稿",
    "公開六組圖像與聲音作品",
  ],
  [
    "木光・剩料閱讀燈",
    3,
    15,
    "把家具工坊裁切後的小塊木料做成可拆修的閱讀燈。",
    "公布結構設計圖",
    "完成三款可用原型",
    "發布組裝影片和材料清單",
  ],
  [
    "星河教室・校園觀星箱",
    4,
    9,
    "設計可巡迴借用的星座盤、紅光燈及觀測手冊，讓孩子實際找星星。",
    "完成器材清單和教案",
    "組裝兩套觀星箱",
    "公開試教紀錄與修訂手冊",
  ],
  [
    "屋頂食堂・原生蜂花園",
    2,
    6,
    "在城市屋頂種植不同花期的蜜源植物，記錄訪花昆蟲。",
    "公布植栽配置與花期表",
    "完成十二盆蜜源植栽",
    "分享三週觀察紀錄",
  ],
  [
    "最後一場・老戲院口述史",
    1,
    13,
    "訪問放映師與售票員，以聲音短片保存地方戲院的工作日常。",
    "確認三位受訪者授權",
    "完成訪談逐字稿",
    "發布三集附字幕短片",
  ],
  [
    "小島書車・繪本接力",
    4,
    8,
    "整理二手繪本並設計親子共讀活動，讓分散的書籍在社區流動。",
    "完成書籍募集與分齡清單",
    "整理五十本繪本與借閱卡",
    "公布兩場共讀紀錄",
  ],
  [
    "雨天同行・共享傘修理站",
    3,
    5,
    "為廢棄雨傘更換傘骨與握柄，設置可自由借還的社區傘架。",
    "完成損壞分類與維修指南",
    "修復十五把雨傘",
    "公布借還站與使用紀錄",
  ],
  [
    "河岸夜巡・蛙鳴地圖",
    2,
    11,
    "用手機採集河岸蛙鳴，製作不揭露敏感棲地的聲音地圖。",
    "發布採樣流程",
    "完成五個區域的錄音",
    "上線互動地圖和辨識小測驗",
  ],
  [
    "巷口食譜・三代人的餐桌",
    1,
    14,
    "邀請不同世代分享一道家庭料理，將食材、手勢與故事編成插畫食譜。",
    "完成六道菜的採訪",
    "公開三篇試讀與插畫",
    "交付完整電子食譜",
  ],
];
export const ten = rows.map(([title, category, n, summary, ...steps]) => {
  const goal = parseEther("0.0001") * BigInt(n);
  return {
    title,
    goal,
    args: [
      title,
      goal,
      steps,
      [category, "【課堂示範・虛構專案】" + summary, ""],
      false,
      500,
    ],
    value: goal / 20n,
  };
});
export async function preview({
  fund,
  who,
  signed,
  run,
  live,
  external,
  render,
}) {
  const app = document.querySelector("#app");
  const count = Number(await fund.count());
  const ids = new Map();
  for (let i = 1; i <= count; i++) {
    const project = await fund.project(i);
    const profile = await fund.profiles(i);
    if (
      ten.some(
        (x) => x.title === project.title && x.args[3][1] === profile.summary,
      )
    )
      ids.set(project.title, i);
  }
  const remaining = ten.filter((x) => !ids.has(x.title));
  const total = remaining.reduce((sum, x) => sum + x.value, 0n);
  const enabled =
    live &&
    external &&
    (await fund.bondBps()) === 500n &&
    !(await fund.fundingPaused());
  app.innerHTML = `<div class="dash"><h1>十個募資示範專案</h1><p>已建立 ${10 - remaining.length} / 10 案　${live ? "待繳保證金 " + formatEther(total) + " Sepolia ETH，另計 Gas。" : "模擬鏈資料，重新整理會重設。"}</p>
${live ? `<p>每案需各自確認交易。資料公開上鏈，發起人不能贊助自己的專案。所有專案均為虛構，無實際商品或服務。</p><button id="chooseCreator" class="secondary">${external ? "切換發起人 " + who : "連接發起人錢包"}</button>${external && !enabled ? "請確認平台開放且費率為 5%。" : ""}` : ""}
<div class="tenGrid">${ten
    .map(
      (
        { title, goal, args, value },
        i,
      ) => `<section class="card"><h2>${title}</h2><p>${args[3][1]}</p><ol>${args[2].map((t) => "<li>" + t + "</li>").join("")}</ol><p>目標 ${formatEther(goal)} ETH · 保證金 ${formatEther(value)} ETH</p>
${ids.has(title) ? `<a href="#project/${ids.get(title)}">查看專案 #${ids.get(title)} →</a>` : `<button class="primary" data-create="${i}" ${enabled ? "" : "disabled"}>發起第 ${i + 1} 案</button>`}</section>`,
    )
    .join("")}</div></div>`;
  const btn = document.querySelector("#chooseCreator");
  if (btn) btn.onclick = () => document.querySelector("#wallet").click();
  for (const el of app.querySelectorAll("[data-create]"))
    el.onclick = () =>
      run(async () => {
        if (!enabled) return;
        if (Number(await fund.count()) !== count) return render();
        const item = ten[Number(el.dataset.create)];
        await signed(fund, "launch", ...item.args, { value: item.value });
        await render();
      });
}
