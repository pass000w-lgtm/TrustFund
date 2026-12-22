const { ethers, network, upgrades } = require("hardhat");
const { policy, signatures } = require("../web/governance.mjs");
module.exports = async function demoUpgrade(fund, safe, lock, owners) {
  if ((await ethers.provider.getNetwork()).chainId !== 31337n)
    throw Error("local only");
  const v4 = await ethers.getContractFactory("TrustFundV4");
  const implementation = await upgrades.prepareUpgrade(fund.target, v4, {
    kind: "uups",
  });
  const g = await policy(
    fund,
    ethers.provider,
    { safe: safe.target, lock: lock.target, implementation },
    "upgrade",
  );
  for (const signer of owners.slice(0, 2))
    await (await safe.connect(signer).approveHash(g.hash)).wait();
  await (
    await safe.execTransaction(...g.tx, signatures(g.owners.slice(0, 2)))
  ).wait();
  await network.provider.send("evm_increaseTime", [Number(g.delay)]);
  await (await lock.execute(...g.args)).wait();
  return v4.attach(fund.target);
};
