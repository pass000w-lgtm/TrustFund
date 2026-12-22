const assert = require("node:assert/strict");
const { ethers, network } = require("hardhat");
const setup = require("../scripts/setup");
const migrate = require("../scripts/v3");
const proposal = require("../scripts/upgrade");
const { policy, signatures } = require("../web/governance.mjs");
const units = (n) => ethers.parseUnits(String(n), 6);
const title = ["Test", units(1000), ["a", "b", "c"], [1, "summary", ""]];
const advance = async (days) => {
  await network.provider.send("evm_increaseTime", [days * 86400]);
  await network.provider.send("evm_mine");
};
describe("TrustFund V3", function () {
  let f, creator, a, b, admin, lock, safe, t, owners, snap;
  before(async () => {
    const old = await setup();
    ({ creator, a, b, admin, lock } = old);
    const { args } = await proposal(old.fund, lock);
    await lock.schedule(...args, 172800);
    await advance(2);
    await lock.execute(...args);
    const v2 = await ethers.getContractAt("TrustFundV2", old.fund.target);
    await v2.connect(creator).createDetailed(...title);
    await v2.connect(a).pledge(1, { value: 888 });
    ({ v3: f, owners, safe, token: t } = await migrate(v2, lock));
    for (const user of [creator, a, b]) await t.connect(user).faucet();
  });
  beforeEach(async () => {
    snap = await network.provider.send("evm_snapshot");
  });
  afterEach(async () => {
    await network.provider.send("evm_revert", [snap]);
  });
  async function launch() {
    await t.connect(creator).approve(f.target, units(50));
    await f.connect(creator).launch(...title, true, 500);
  }
  async function support(user, n) {
    await t.connect(user).approve(f.target, units(n));
    await f.connect(user).pledgeUSDC(2, units(n));
  }
  async function fill() {
    await launch();
    await support(a, 600);
    await support(b, 400);
  }
  async function approve() {
    await f.connect(creator).submit(2, "proof");
    await f.connect(a).vote(2, true);
    await advance(7);
    await f.settle(2);
  }
  it("keeps V2 ETH accounts and forbids unbonded creation", async () => {
    assert.equal(await f.version(), 3n);
    assert.equal(await f.pledged(1, a.address), 888n);
    assert.equal((await f.financing(1)).bond, 0n);
    await assert.rejects(f.createDetailed(...title), /use launch/);
    await assert.rejects(f.create(...title.slice(0, 3)), /use launch/);
    await f.connect(b).pledge(1, { value: 2 });
    await advance(30);
    await f.settle(1);
    await f.connect(a).refund(1);
    await f.connect(b).refund(1);
    assert.equal(await ethers.provider.getBalance(f.target), 0n);
  });
  it("enforces exact asset, allowance, rate and cap", async () => {
    await assert.rejects(
      f.connect(creator).launch(...title, true, 500),
      /ERC20InsufficientAllowance/,
    );
    await assert.rejects(
      f.connect(creator).launch(...title, true, 500, { value: 1 }),
      /wrong deposit/,
    );
    await assert.rejects(
      f.connect(creator).launch(...title, true, 400),
      /rate changed/,
    );
    await launch();
    await assert.rejects(
      f.connect(a).pledgeUSDC(2, units(1)),
      /ERC20InsufficientAllowance/,
    );
    await assert.rejects(f.connect(a).pledge(2, { value: 1 }), /USDC only/);
    await assert.rejects(f.connect(a).pledgeUSDC(1, 1), /ETH only/);
    await assert.rejects(support(a, 1001), /invalid pledge/);
    assert.equal((await f.project(2)).raised, 0n);
    assert.equal(await t.balanceOf(f.target), units(50));
  });
  it("returns bond on funding failure with and without contributions", async () => {
    await launch();
    await support(a, 20);
    await launch();
    await advance(30);
    for (const i of [2, 3]) {
      await f.settle(i);
      await f.connect(creator).claimBond(i);
    }
    await f.connect(a).refund(2);
    assert.equal(await t.balanceOf(f.target), 0n);
  });
  it("success pays USDC and releases the bond once", async () => {
    await fill();
    await approve();
    await approve();
    await assert.rejects(f.connect(creator).claimBond(2), /bond unavailable/);
    await approve();
    await assert.rejects(f.connect(a).claimBond(2), /bond unavailable/);
    await f.connect(creator).withdraw(2);
    await f.connect(creator).claimBond(2);
    await assert.rejects(f.connect(creator).claimBond(2), /bond unavailable/);
    assert.equal(await t.balanceOf(creator.address), units(11000));
    assert.equal(await t.balanceOf(f.target), 0n);
  });
  it("rejecting a submitted milestone does not reward voters", async () => {
    await fill();
    await f.connect(creator).submit(2, "proof");
    await f.connect(a).vote(2, false);
    await advance(7);
    await f.settle(2);
    assert.equal(await f.refundOf(2, a.address), units(600));
    await f.connect(creator).claimBond(2);
  });
  it("missed second delivery distributes 800+50 independently of 200 approved", async () => {
    await fill();
    await approve();
    await advance(30);
    await f.settle(2);
    assert.equal(await f.refundOf(2, a.address), units(510));
    assert.equal(await f.refundOf(2, b.address), units(340));
    await assert.rejects(f.connect(creator).claimBond(2), /bond unavailable/);
    await f.connect(a).refund(2);
    await f.connect(b).refund(2);
    await assert.rejects(f.connect(a).refund(2), /nothing/);
    await f.connect(creator).withdraw(2);
    assert.equal(await t.balanceOf(f.target), 0n);
    assert.equal(await ethers.provider.getBalance(f.target), 888n);
  });
  it("ETH bonds round up, cannot be skipped and compensate on timeout", async () => {
    const args = ["native", 101, title[2], title[3], false, 500];
    await assert.rejects(f.launch(...args, { value: 5 }), /wrong deposit/);
    await f.launch(...args, { value: 6 });
    await f.connect(a).pledge(2, { value: 101 });
    await advance(30);
    await f.settle(2);
    assert.equal(await f.refundOf(2, a.address), 107n);
    await f.connect(a).refund(2);
    assert.equal(await ethers.provider.getBalance(f.target), 888n);
  });
  it("Safe alone can propose. Two owners and the full delay change future bonds only", async () => {
    await launch();
    const g = await policy(
      f,
      ethers.provider,
      {
        safe: safe.target,
        lock: lock.target,
      },
      "600",
    );
    assert.equal(g.threshold, 2);
    assert.equal(g.owners.length, 3);
    for (const role of [
      await lock.PROPOSER_ROLE(),
      await lock.CANCELLER_ROLE(),
    ]) {
      assert.equal(await lock.hasRole(role, admin.address), false);
      assert.equal(await lock.hasRole(role, safe.target), true);
    }
    await assert.rejects(lock.schedule(...g.args, 172800), /AccessControl/);
    await assert.rejects(f.upgradeToAndCall(f.target, "0x"), /timelock only/);
    await assert.rejects(f.initializeV3(t.target), /InvalidInitialization/);
    await assert.rejects(f.setBondBps(600), /timelock only/);
    await assert.rejects(safe.connect(a).approveHash(g.hash));
    await safe.connect(owners[0]).approveHash(g.hash);
    const sig = signatures(g.owners.slice(0, 2));
    await assert.rejects(safe.execTransaction(...g.tx, sig));
    await assert.rejects(
      safe.execTransaction(...g.tx, signatures([g.owners[0], g.owners[0]])),
    );
    await safe.connect(owners[1]).approveHash(g.hash);
    await safe.execTransaction(...g.tx, sig);
    await assert.rejects(safe.execTransaction(...g.tx, sig));
    await advance(1);
    await assert.rejects(
      lock.execute(...g.args),
      /TimelockUnexpectedOperationState/,
    );
    await advance(1);
    await lock.connect(b).execute(...g.args);
    assert.equal(await f.bondBps(), 600n);
    assert.equal((await f.financing(2)).rate, 500n);
    await t.connect(creator).approve(f.target, units(60));
    await f.connect(creator).launch(...title, true, 600);
    assert.equal((await f.financing(3)).bond, units(60));
  });
});
