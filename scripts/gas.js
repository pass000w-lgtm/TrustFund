const { ethers, network } = require("hardhat");
const setup = require("./setup");
const proposal = require("./upgrade");
const assert = require("node:assert/strict");
const fs = require("node:fs");
async function advance(days) {
  await network.provider.send("evm_increaseTime", [days * 86400]);
  await network.provider.send("evm_mine");
}
async function run() {
  if (network.name !== "hardhat")
    throw Error("Run only on a separate in-process test chain");
  const { fund, lock, creator } = await setup();
  const { args } = await proposal(fund, lock);
  await lock.schedule(...args, 172800);
  await advance(2);
  await lock.execute(...args);
  const v2 = await ethers.getContractAt("TrustFundV2", fund.target, creator);
  const { v3, token } = await require("./v3")(v2, lock);
  const app = v3.connect(creator);
  const signers = (await ethers.getSigners()).slice(2);
  const gas = async (tx) => Number((await (await tx).wait()).gasUsed);
  for (const signer of [creator, ...signers.slice(0, 10)])
    await token.connect(signer).faucet();
  const table = [];
  for (const size of [2, 5, 10]) {
    const initial = await network.provider.send("evm_snapshot", []);
    const backers = signers.slice(0, size);
    const project = (await app.count()) + 1n;
    const goal = 1000n * 1000000n;
    const bondApproval = await gas(
      token.connect(creator).approve(app.target, goal / 20n),
    );
    const create = await gas(
      app.launch(
        "Study",
        goal,
        ["sample", "prototype", "deliver"],
        [1, "Field recording", ""],
        true,
        500,
      ),
    );
    const pledge = [],
      approvals = [];
    for (const user of backers) {
      const share = goal / BigInt(size);
      approvals.push(await gas(token.connect(user).approve(app.target, share)));
      pledge.push(await gas(app.connect(user).pledgeUSDC(project, share)));
    }
    const submit = await gas(app.submit(project, "sample"));
    const votes = [];
    for (const user of backers)
      votes.push(await gas(app.connect(user).vote(project, true)));
    await advance(7);
    const approve = await gas(app.settle(project));
    const withdraw = await gas(app.withdraw(project));
    await advance(30);
    const timeout = await gas(app.settle(project));
    const refunds = [];
    for (const user of backers)
      refunds.push(await gas(app.connect(user).refund(project)));
    const p = await app.project(project);
    assert.equal(p.released, 200000000n);
    assert.equal(p.refunded, 850000000n);
    assert.equal(await token.balanceOf(fund.target), 0n);
    table.push({
      backers: size,
      bondApproval,
      create,
      pledgeApproval: approvals[0],
      pledgeFirst: pledge[0],
      submit,
      voteFirst: votes[0],
      approve,
      withdraw,
      timeout,
      refundFirst: refunds[0],
      refundTotal: refunds.reduce((s, n) => s + n, 0),
    });
    await network.provider.send("evm_revert", [initial]);
  }
  console.table(table);
  fs.mkdirSync("verification", { recursive: true });
  fs.writeFileSync(
    "verification/gas-v3.csv",
    Object.keys(table[0]).join(",") +
      "\n" +
      table.map((row) => Object.values(row).join(",")).join("\n") +
      "\n",
  );
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
