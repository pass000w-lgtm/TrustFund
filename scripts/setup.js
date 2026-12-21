const { ethers, upgrades } = require("hardhat");
async function setup() {
  const [admin, creator, a, b, visitor] = await ethers.getSigners();
  const lock = await ethers.deployContract("TimelockController", [
    172800,
    [admin.address],
    [ethers.ZeroAddress],
    ethers.ZeroAddress,
  ]);
  await lock.waitForDeployment();
  const fund = await upgrades.deployProxy(
    await ethers.getContractFactory("TrustFund"),
    [await lock.getAddress()],
    { kind: "uups" },
  );
  await fund.waitForDeployment();
  return { admin, creator, a, b, visitor, lock, fund };
}
module.exports = setup;
