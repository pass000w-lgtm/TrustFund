const setup = require("./setup");
const proposal = require("./upgrade");
const { ethers, artifacts, network } = require("hardhat");
const catalog = [
  [
    "島嶼聲景・台灣山林錄音計畫",
    10,
    1,
    "跟著錄音師走進台灣的山林，從黎明鳥鳴到夜晚的溪流，為島嶼留下十二段聲音記憶。",
    [
      "完成三處山林的田野試錄與採集地圖",
      "交付十二段原始錄音及聲音樣帶",
      "公開完整數位專輯與授權說明",
    ],
    4,
    2.5,
  ],
  [
    "潮間帶觀察室・東海岸生態圖鑑",
    5,
    2,
    "從花蓮到台東，記錄潮池裡常被忽略的小生物，製作一本適合親子共讀的野外手冊。",
    ["踏查四處潮池", "完成四十張物種插圖", "出版圖鑑並捐贈海線小學"],
    2,
    1.8,
  ],
  [
    "拾光陶所・在地陶土日用器",
    8,
    3,
    "以苗栗在地陶土試燒，讓手作的溫度從窯場回到每一天的餐桌。",
    ["採土與釉色實驗", "完成兩款杯器打樣", "公開燒製成果與製程紀錄"],
    2.8,
    0.8,
  ],
  [
    "星空教室・偏鄉巡迴觀星車",
    12,
    4,
    "把望遠鏡和天文課帶到六所山區小學，陪孩子找到自己的第一顆星。",
    [
      "公開移動觀測設備清單",
      "完成巡迴教案與首場活動",
      "完成六校巡迴及成果報告",
    ],
    7,
    5,
  ],
  [
    "綠屋頂・城市傳粉花園",
    4,
    2,
    "在社區屋頂建造原生植物花園，邀請居民一起記錄蝴蝶與野蜂。",
    ["公開種植與維護計畫", "完成三座原生花台", "公開首季訪花昆蟲紀錄"],
    1,
    0.2,
  ],
  [
    "霓虹街角・老戲院紀錄片",
    6,
    1,
    "訪談放映師與觀眾，從膠卷、招牌到散場的長巷，留下老戲院最後一季的日常。",
    ["發布訪談提綱與預告", "交付粗剪與授權清單", "舉辦放映會並發布短片"],
    3,
    3,
  ],
];
async function main() {
  if ((await ethers.provider.getNetwork()).chainId !== 31337n)
    throw Error("Local demo only");
  const { creator, a, b, visitor, lock, fund } = await setup();
  const { args } = await proposal(fund, lock);
  const delay = await lock.getMinDelay();
  await (await lock.schedule(...args, delay)).wait();
  await network.provider.send("evm_increaseTime", [Number(delay)]);
  await (await lock.execute(...args)).wait();
  const v2 = await ethers.getContractAt("TrustFundV2", fund.target);
  const eth = (n) => ethers.parseEther(String(n));
  const project = v2.connect(creator);
  for (const [
    i,
    [name, goal, category, summary, terms, x, y],
  ] of catalog.entries()) {
    await (
      await project.createDetailed(name, eth(goal), terms, [
        category,
        summary,
        "",
      ])
    ).wait();
    await (await v2.connect(a).pledge(i + 1, { value: eth(x) })).wait();
    await (await v2.connect(b).pledge(i + 1, { value: eth(y) })).wait();
  }
  await (
    await project.submit(
      4,
      "模擬驗收：已備妥兩支折射式望遠鏡、三腳架與可攜式星圖。",
    )
  ).wait();
  const { safe, token, owners, v3 } = await require("./v3")(v2, lock);
  for (const user of [creator, a, b, visitor, ...owners])
    await (await token.connect(user).faucet()).wait();
  const unit = (n) => ethers.parseUnits(String(n), 6);
  await (await token.connect(creator).approve(fund.target, unit(50))).wait();
  await (
    await v3
      .connect(creator)
      .launch(
        "海風書屋・離島行動圖書館",
        unit(1000),
        [
          "提出巡迴路線與書單",
          "完成兩站試辦並提交紀錄",
          "完成五站活動與公開收支",
        ],
        [4, "帶一千本書前往離島，讓孩子在放學後有一間流動的圖書館。", ""],
        true,
        500,
      )
  ).wait();
  for (const [user, amount] of [
    [a, 400],
    [b, 250],
  ]) {
    await (await token.connect(user).approve(fund.target, unit(amount))).wait();
    await (await v3.connect(user).pledgeUSDC(7, unit(amount))).wait();
  }
  await require("./demo-v4")(v3, safe, lock, owners);
  const deployment = {
    safe: safe.target,
    token: token.target,
    owners: owners.map((o) => o.address),
    address: fund.target,
    lock: lock.target,
    accounts: [
      visitor.address,
      creator.address,
      a.address,
      b.address,
      ...owners.map((o) => o.address),
    ],
    abi: (await artifacts.readArtifact("TrustFundV4")).abi,
  };
  require("fs").writeFileSync(
    "web/deployment.json",
    JSON.stringify(deployment),
  );
  console.log("V4 Proxy", fund.target, "Timelock", lock.target);
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
