const { ethers, upgrades, network } = require("hardhat");
const safeArtifact = require("@safe-global/safe-smart-account/build/artifacts/contracts/Safe.sol/Safe.json");
const factoryArtifact = require("@safe-global/safe-smart-account/build/artifacts/contracts/proxies/SafeProxyFactory.sol/SafeProxyFactory.json");

async function deploySafe(owners) {
  const signer = (await ethers.getSigners())[0];
  const deploy = async (artifact) => {
    const instance = await new ethers.ContractFactory(
      artifact.abi,
      artifact.bytecode,
      signer,
    ).deploy();
    return instance.waitForDeployment();
  };
  const singleton = await deploy(safeArtifact);
  const factory = await deploy(factoryArtifact);
  const zero = ethers.ZeroAddress;
  const init = singleton.interface.encodeFunctionData("setup", [
    owners,
    2,
    zero,
    "0x",
    zero,
    zero,
    0,
    zero,
  ]);
  const receipt = await (
    await factory.createProxyWithNonce(singleton.target, init, 3)
  ).wait();
  const proxy = receipt.logs.find((l) => l.fragment?.name === "ProxyCreation")
    .args.proxy;
  return singleton.attach(proxy);
}

// Local-only V2 migration. One delayed batch upgrades and atomically removes bootstrap privileges.
module.exports = async function migrate(fund, lock) {
  if ((await ethers.provider.getNetwork()).chainId !== 31337n)
    throw Error("local demo only");
  const [admin, , , , , ...rest] = await ethers.getSigners();
  const owners = rest.slice(0, 3);
  const safe = await deploySafe(owners.map((o) => o.address));
  const token = await ethers.deployContract("MockUSDC");
  await token.waitForDeployment();
  const v3 = await ethers.getContractFactory("TrustFundV3");
  await upgrades.validateUpgrade(fund.target, v3, { kind: "uups" });
  const impl = await upgrades.prepareUpgrade(fund.target, v3, { kind: "uups" });
  const init = v3.interface.encodeFunctionData("initializeV3", [token.target]);
  const calls = [
    fund.interface.encodeFunctionData("upgradeToAndCall", [impl, init]),
  ];
  for (const role of [
    await lock.PROPOSER_ROLE(),
    await lock.CANCELLER_ROLE(),
  ]) {
    calls.push(
      lock.interface.encodeFunctionData("grantRole", [role, safe.target]),
    );
    calls.push(
      lock.interface.encodeFunctionData("revokeRole", [role, admin.address]),
    );
  }
  const batch = [
    calls.map((_, i) => (i ? lock.target : fund.target)),
    calls.map(() => 0),
    calls,
    ethers.ZeroHash,
    ethers.id("TrustFundV3"),
  ];
  const delay = await lock.getMinDelay();
  await (await lock.scheduleBatch(...batch, delay)).wait();
  await network.provider.send("evm_increaseTime", [Number(delay)]);
  await (await lock.executeBatch(...batch)).wait();
  return { safe, token, owners, v3: v3.attach(fund.target) };
};
