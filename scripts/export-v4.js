const { ethers, artifacts, upgrades } = require("hardhat");
const { writeFileSync } = require("node:fs");
const { factory } = require("../web/sepolia.json");
async function main() {
  const v4 = await ethers.getContractFactory("TrustFundV4");
  for (const name of ["SepoliaLogic", "TrustFundV3"]) {
    await upgrades.validateUpgrade(await ethers.getContractFactory(name), v4, {
      kind: "uups",
    });
  }
  const salt = ethers.id("TrustFund/Sepolia/Implementation/V4");
  const address = ethers.getCreate2Address(
    factory,
    salt,
    ethers.keccak256(v4.bytecode),
  );
  // UUPS embeds the implementation's own address as its sole immutable.
  const info = await artifacts.getBuildInfo(
    "contracts/TrustFundV4.sol:TrustFundV4",
  );
  const { object, immutableReferences } =
    info.output.contracts["contracts/TrustFundV4.sol"].TrustFundV4.evm
      .deployedBytecode;
  if (Object.keys(immutableReferences).length !== 1)
    throw Error("Review immutables");
  const runtime = Buffer.from(object, "hex");
  for (const { start, length } of Object.values(immutableReferences)[0]) {
    runtime.set(ethers.getBytes(ethers.zeroPadValue(address, length)), start);
  }
  const manifest = {
    address,
    factory,
    data: ethers.concat([salt, v4.bytecode]),
    runtimeHash: ethers.keccak256(runtime),
  };
  writeFileSync("web/v4.json", JSON.stringify(manifest));
  console.log(address, manifest.runtimeHash);
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
