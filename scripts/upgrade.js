const { ethers, upgrades } = require("hardhat");
async function proposal(fund, lock) {
  const proxy = await fund.getAddress();
  const V2 = await ethers.getContractFactory("TrustFundV2");
  await upgrades.validateUpgrade(proxy, V2, { kind: "uups" });
  const next = await upgrades.prepareUpgrade(proxy, V2, { kind: "uups" });
  const data = fund.interface.encodeFunctionData("upgradeToAndCall", [
    next,
    "0x",
  ]);
  const args = [proxy, 0, data, ethers.ZeroHash, ethers.id("TrustFundV2")];
  return { args, next, id: await lock.hashOperation(...args) };
}
module.exports = proposal;
