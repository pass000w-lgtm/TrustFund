const assert = require("node:assert/strict");
const { ethers, network, upgrades } = require("hardhat");
const { policy, signatures, parseRate } = require("../web/governance.mjs");
const manifest = require("../web/v4.json");
const setup = require("../scripts/setup");
const unit = (n) => ethers.parseUnits(String(n), 6);
const sample = ["V4", unit(1000), ["A", "B", "C"], [2, "description", ""]];
const advance = async (days) => {
  await network.provider.send("evm_increaseTime", [days * 86400]);
  await network.provider.send("evm_mine");
};

describe("V4 governance", function () {
  let creator, a, b, lock, safe, owners, token, f, config, snap;
  before(async () => {
    const old = await setup();
    ({ creator, a, b, lock } = old);
    const { args } = await require("../scripts/upgrade")(old.fund, lock);
    await lock.schedule(...args, 172800);
    await advance(2);
    await lock.execute(...args);
    const v2 = await ethers.getContractAt("TrustFundV2", old.fund.target);
    const result = await require("../scripts/v3")(v2, lock);
    ({ safe, owners, token } = result);
    for (const u of [creator, a, b]) await token.connect(u).faucet();
    await token.connect(creator).approve(v2.target, unit(50));
    await result.v3.connect(creator).launch(...sample, true, 500);
    await token.connect(a).approve(v2.target, unit(1100));
    await result.v3.connect(a).pledgeUSDC(1, unit(100));
    f = await require("../scripts/demo-v4")(result.v3, safe, lock, owners);
    config = { safe: safe.target, lock: lock.target };
  });
  beforeEach(async () => {
    snap = await network.provider.send("evm_snapshot");
  });
  afterEach(async () => {
    await network.provider.send("evm_revert", [snap]);
  });
  async function pass(action) {
    const g = await policy(f, ethers.provider, config, action);
    const sig = signatures(g.owners.slice(0, 2));
    await safe.connect(owners[0]).approveHash(g.hash);
    await assert.rejects(safe.connect(a).execTransaction(...g.tx, sig));
    assert.equal(g.direct, true);
    assert.equal(g.tx[0], f.target);
    assert.equal(g.args, undefined);
    await assert.rejects(safe.connect(owners[0]).execTransaction(...g.tx, sig));
    const before = await ethers.provider.getBlock("latest");
    await safe.connect(owners[1]).execTransaction(...g.tx, sig);
    const after = await ethers.provider.getBlock("latest");
    assert.equal(after.number, before.number + 1);
    assert(after.timestamp - before.timestamp < 60);
    const loaded = await policy(f, ethers.provider, config, action, g.serial);
    assert.equal(loaded.hash, g.hash);
    assert.equal(loaded.applied, true);
    assert.equal(loaded.queued, false);
    assert.equal(loaded.eta, 0n);
    const competing = await policy(
      f,
      ethers.provider,
      config,
      "1234",
      g.serial,
    );
    assert.equal(competing.applied, false);
    await assert.rejects(safe.connect(owners[1]).execTransaction(...g.tx, sig));
  }
  it("binds the original Safe once, without granting immediate upgrade rights", async () => {
    assert.equal(await f.operationsSafe(), safe.target);
    await assert.rejects(
      f.initializeOperations(a.address),
      /InvalidInitialization/,
    );
    await assert.rejects(
      f.connect(owners[0]).setFundingPaused(true),
      /Safe only/,
    );
    await network.provider.send("hardhat_setBalance", [
      safe.target,
      "0x100000000000000000",
    ]);
    const controller = await ethers.getImpersonatedSigner(safe.target);
    await assert.rejects(
      f.connect(controller).upgradeToAndCall(f.target, "0x"),
      /timelock only/,
    );
    await network.provider.send("hardhat_stopImpersonatingAccount", [
      safe.target,
    ]);
  });
  it("rejects conflicting approvals and honors the second owner's execution", async () => {
    const first = await policy(f, ethers.provider, config, "pause");
    const second = await policy(f, ethers.provider, config, "950");
    const sig = signatures(first.owners.slice(0, 2));
    await safe.connect(owners[0]).approveHash(first.hash);
    await assert.rejects(
      safe.connect(owners[1]).execTransaction(...second.tx, sig),
    );
    await safe.connect(owners[1]).execTransaction(...first.tx, sig);
    assert.equal(await f.fundingPaused(), true);
    assert.equal(await f.bondBps(), 500n);
  });
  it("preserves V3 accounting, enforces immediate Safe governance, fractional rates and stale quotes", async () => {
    assert.equal(await f.version(), 4n);
    assert.equal(await f.authority(), lock.target);
    assert.equal(await f.usdc(), token.target);
    assert.equal(await f.pledged(1, a.address), unit(100));
    assert.equal(await f.fundingPaused(), false);
    await assert.rejects(f.setFundingPaused(true), /Safe only/);
    await assert.rejects(f.setBondBps(8), /Safe only/);
    await assert.rejects(f.initialize(lock.target), /InvalidInitialization/);
    await pass("725");
    assert.equal((await f.financing(1)).rate, 500n);
    await assert.rejects(f.launch(...sample, false, 500), /rate changed/);
    await f.launch(...sample, false, 725, { value: unit(72.5) });
    assert.equal((await f.financing(2)).bond, unit(72.5));
    await pass("1");
    await f.launch("min", 101, sample[2], sample[3], false, 1, { value: 1 });
    assert.equal((await f.financing(3)).bond, 1n);
  });
  it("allows 0 without token approval, 100% with full deposit and rejects over 100%", async () => {
    await pass("0");
    await f.connect(creator).launch(...sample, true, 0);
    await f.connect(creator).launch(...sample, false, 0);
    assert.equal((await f.financing(2)).bond, 0n);
    await pass("10000");
    await f
      .connect(creator)
      .launch(...sample, false, 10000, { value: unit(1000) });
    assert.equal((await f.financing(4)).bond, unit(1000));
    const badData = f.interface.encodeFunctionData("setBondBps", [10001]);
    const sig = signatures(owners.slice(0, 2).map((o) => o.address));
    const tx = [
      f.target,
      0,
      badData,
      0,
      0,
      0,
      0,
      ethers.ZeroAddress,
      ethers.ZeroAddress,
    ];
    const hash = await safe.getTransactionHash(...tx, await safe.nonce());
    await safe.connect(owners[0]).approveHash(hash);
    await assert.rejects(safe.connect(owners[1]).execTransaction(...tx, sig));
    assert.equal(await f.bondBps(), 10000n);
  });
  it("blocks both assets while paused and resumes existing funding", async () => {
    await f.connect(creator).launch(...sample, false, 500, { value: unit(50) });
    await pass("pause");
    for (const stable of [false, true])
      await assert.rejects(f.launch(...sample, stable, 500), /funding paused/);
    await assert.rejects(f.connect(a).pledgeUSDC(1, unit(1)), /funding paused/);
    await assert.rejects(
      f.connect(a).pledge(2, { value: 1 }),
      /funding paused/,
    );
    await pass("resume");
    await f.connect(a).pledgeUSDC(1, unit(1));
    await f.connect(a).pledge(2, { value: 1 });
    await f.launch(...sample, false, 500, { value: unit(50) });
  });
  it("keeps delivery, voting, payouts, refunds and bond returns open during pause", async () => {
    await f.connect(a).pledgeUSDC(1, unit(900));
    await f.connect(creator).launch(...sample, false, 500, { value: unit(50) });
    await f.connect(b).pledge(2, { value: 100 });
    await pass("pause");
    await f.connect(creator).submit(1, "proof");
    await f.connect(a).vote(1, true);
    await advance(7);
    await f.settle(1);
    await f.connect(creator).withdraw(1);
    assert.equal(await token.balanceOf(f.target), unit(850));
    await advance(30);
    await f.settle(2);
    await f.connect(b).refund(2);
    await f.connect(creator).claimBond(2);
    await f.settle(1);
    await f.connect(a).refund(1);
    assert.equal(await token.balanceOf(f.target), 0n);
    assert.equal(await ethers.provider.getBalance(f.target), 0n);
  });
  it("parses exact basis points with version-aware limits", () => {
    for (const bad of ["", "NaN", "-1", "0.005", "100.01", "1e1"])
      assert.throws(() => parseRate(bad, 4n));
    assert.throws(() => parseRate("0", 3n));
    assert.throws(() => parseRate("10.01", 3n));
    assert.equal(parseRate("7.25", 3n), 725n);
    assert.equal(parseRate("0.01", 4n), 1n);
    assert.equal(parseRate("100", 4n), 10000n);
  });
  it("checks Sepolia layout and the exact deterministic implementation bytecode", async () => {
    const v4 = await ethers.getContractFactory("TrustFundV4");
    await upgrades.validateUpgrade(
      await ethers.getContractFactory("SepoliaLogic"),
      v4,
      { kind: "uups" },
    );
    assert.equal("0x" + manifest.data.slice(66), v4.bytecode);
    const factoryRuntime =
      "0x7fffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffe03601600081602082378035828234f58015156039578182fd5b8082525050506014600cf3";
    await network.provider.send("hardhat_setCode", [
      manifest.factory,
      factoryRuntime,
    ]);
    await a.sendTransaction({ to: manifest.factory, data: manifest.data });
    assert.equal(
      ethers.keccak256(await ethers.provider.getCode(manifest.address)),
      manifest.runtimeHash,
    );
  });
});
