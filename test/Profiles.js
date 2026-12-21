const { ethers, network } = require("hardhat");
const assert = require("node:assert/strict");
const setup = require("../scripts/setup");
const proposal = require("../scripts/upgrade");
describe("V2 profiles", function () {
  let f, owner, backer;
  const terms = ["one", "two", "three"];
  beforeEach(async () => {
    const { fund, creator, a, lock } = await setup();
    owner = creator;
    backer = a;
    await fund.connect(creator).create("V1", 1000, terms);
    await fund.connect(a).pledge(1, { value: 300 });
    const { args } = await proposal(fund, lock);
    await lock.schedule(...args, 172800);
    await network.provider.send("evm_increaseTime", [172800]);
    await lock.execute(...args);
    f = await ethers.getContractAt("TrustFundV2", fund.target, creator);
  });
  it("preserves old project and funds alongside immutable profile", async () => {
    await f.createDetailed("V2", 400, terms, [2, "new summary", "cid"]);
    assert.equal((await f.profiles(1)).category, 0n);
    assert.equal((await f.profiles(2)).summary, "new summary");
    assert.equal((await f.project(2)).creator, owner.address);
    await f.connect(backer).pledge(1, { value: 700 });
    await f.connect(backer).pledge(2, { value: 400 });
    assert.equal((await f.project(1)).raised, 1000n);
    assert.equal(await ethers.provider.getBalance(f.target), 1400n);
  });
  it("rejects invalid metadata, rolls back creation and enforces original terms", async () => {
    for (const profile of [
      [0, "a", ""],
      [6, "a", ""],
      [3, "", ""],
      [1, "字".repeat(241), ""],
      [1, "ok", "c".repeat(101)],
    ]) {
      await assert.rejects(
        f.createDetailed("bad", 400, terms, profile),
        /category|summary|cover/,
      );
    }
    await assert.rejects(
      f.createDetailed("bad", 400, ["one", "", "three"], [2, "ok", ""]),
      /terms/,
    );
    assert.equal(await f.count(), 1n);
  });
  it("still enforces the timelock and initialization guard after upgrade", async () => {
    await assert.rejects(f.initialize(owner.address), /InvalidInitialization/);
    await assert.rejects(f.upgradeToAndCall(f.target, "0x"), /timelock only/);
  });
});
