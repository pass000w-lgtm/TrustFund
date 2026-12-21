const assert = require("node:assert/strict");
const { ethers, upgrades, network } = require("hardhat");
const setup = require("../scripts/setup");
const proposal = require("../scripts/upgrade");
const terms = ["map", "sample", "album"];
const advance = async (days) => {
  await network.provider.send("evm_increaseTime", [86400 * days]);
  await network.provider.send("evm_mine");
};
describe("TrustFund", function () {
  let f, creator, a, b, visitor, lock, admin;
  beforeEach(async () => {
    ({ fund: f, creator, a, b, visitor, lock, admin } = await setup());
    await f.connect(creator).create("Forest", 1000, terms);
  });
  async function fill(x = 600) {
    await f.connect(a).pledge(1, { value: x });
    await f.connect(b).pledge(1, { value: 1000 - x });
  }
  async function approve() {
    await f.connect(creator).submit(1, "ipfs://demo");
    await f.connect(a).vote(1, true);
    await advance(7);
    await f.connect(visitor).settle(1);
  }
  it("caps pledges, rejects self funding, blank terms and unknown projects", async () => {
    await assert.rejects(f.create("bad", 100, ["", "", ""]), /terms/);
    await assert.rejects(
      f.connect(creator).pledge(1, { value: 100 }),
      /invalid pledge/,
    );
    await assert.rejects(f.pledge(1, { value: 1001 }), /invalid pledge/);
    await assert.rejects(f.pledge(99, { value: 1 }), /closed/);
    await fill();
    await assert.rejects(f.pledge(1, { value: 1 }), /closed/);
  });
  it("releases 20/30/50 and allows only creator to collect once", async () => {
    await fill();
    for (const total of [200n, 500n, 1000n]) {
      await approve();
      assert.equal(await f.withdrawable(1), total);
    }
    assert.equal((await f.project(1)).phase, 4n);
    await assert.rejects(f.connect(a).withdraw(1), /nothing/);
    await f.connect(creator).withdraw(1);
    await assert.rejects(f.connect(creator).withdraw(1), /nothing/);
    assert.equal(await ethers.provider.getBalance(f.target), 0n);
  });
  it("funding timeout returns every contribution and isolates projects", async () => {
    await f.create("other", 800, terms);
    await f.connect(a).pledge(1, { value: 199 });
    await f.connect(b).pledge(2, { value: 200 });
    await advance(30);
    await f.settle(1);
    assert.equal(await f.refundOf(1, a.address), 199n);
    await f.connect(a).refund(1);
    assert.equal(await ethers.provider.getBalance(f.target), 200n);
  });
  it("strictly enforces deadline and delivery timeout", async () => {
    await fill();
    await network.provider.send("evm_setNextBlockTimestamp", [
      Number((await f.project(1)).deadline),
    ]);
    await assert.rejects(f.connect(creator).submit(1, "late"), /cannot submit/);
    await f.settle(1);
    assert.equal(await f.refundOf(1, a.address), 600n);
  });
  it("checks submitter, evidence, voter, double votes and early settlement", async () => {
    await fill();
    await assert.rejects(f.connect(a).submit(1, "bad"), /cannot submit/);
    await assert.rejects(f.connect(creator).submit(1, ""), /evidence/);
    await f.connect(creator).submit(1, "proof");
    await assert.rejects(f.connect(visitor).vote(1, true), /ineligible/);
    await f.connect(a).vote(1, true);
    await assert.rejects(f.connect(a).vote(1, false), /ineligible/);
    await assert.rejects(f.settle(1), /not due/);
    await advance(7);
    await assert.rejects(f.connect(b).vote(1, true), /closed/);
  });
  it("tie and abstention cannot approve", async () => {
    await fill(500);
    await approve();
    assert.equal((await f.project(1)).phase, 3n);
  });
  it("keeps approved but unclaimed payout separate from refunds", async () => {
    await fill();
    await approve();
    await f.connect(creator).submit(1, "second");
    await f.connect(a).vote(1, false);
    await advance(7);
    await f.settle(1);
    assert.equal(await f.refundOf(1, a.address), 480n);
    assert.equal(await f.refundOf(1, b.address), 320n);
    await f.connect(a).refund(1);
    await assert.rejects(f.connect(a).refund(1), /nothing/);
    await f.connect(b).refund(1);
    await f.connect(creator).withdraw(1);
    assert.equal(await ethers.provider.getBalance(f.target), 0n);
  });
  it("rejects reinitialization on both implementation and proxy", async () => {
    const impl = f.attach(
      await upgrades.erc1967.getImplementationAddress(f.target),
    );
    for (const instance of [impl, f])
      await assert.rejects(
        instance.initialize(lock.target),
        /InvalidInitialization/,
      );
  });
  it("upgrades only via delayed operation and preserves live vote, balance and entitlements", async () => {
    await fill();
    await approve();
    await f.connect(creator).submit(1, "second");
    await f.connect(b).vote(1, true);
    const before = await f.project(1);
    const { args, next } = await proposal(f, lock);
    await assert.rejects(
      f.connect(admin).upgradeToAndCall(next, "0x"),
      /timelock only/,
    );
    await assert.rejects(
      lock.connect(visitor).schedule(...args, 172800),
      /AccessControl/,
    );
    await lock.schedule(...args, 172800);
    await assert.rejects(
      lock.execute(...args),
      /TimelockUnexpectedOperationState/,
    );
    await advance(2);
    await lock.connect(visitor).execute(...args);
    const v2 = await ethers.getContractAt("TrustFundV2", f.target);
    assert.equal(await v2.version(), 2n);
    assert.deepEqual(
      (await v2.project(1)).toObject(true),
      before.toObject(true),
    );
    assert.equal(await v2.voted(1, 1, b.address), true);
    assert.equal(await v2.pledged(1, a.address), 600n);
    assert.equal(await v2.withdrawable(1), 200n);
    assert.equal(await ethers.provider.getBalance(v2.target), 1000n);
    await v2.connect(a).vote(1, true);
    await advance(5);
    await v2.settle(1);
    assert.equal(await v2.withdrawable(1), 500n);
  });
});
