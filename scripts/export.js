const {
  id,
  concat,
  keccak256,
  getCreate2Address,
  AbiCoder,
} = require("ethers");
const fs = require("fs");
const factory = "0x4e59b44847b379578588920cA78FbF26c0B4956C";
const owners = [
  "0xE06e7F3f9DF7C863f91b872B0872d4d77A8aCC11",
  "0xc18dE3415a7880723B50159061CaD2A169DDae80",
  "0xF7693be0220Edea21Bb4d7A075D7322b0d3C6141",
];
const {
  bytecode,
} = require("../artifacts/contracts/TrustFundSepolia.sol/TrustFundSepolia.json");
const init = concat([
  bytecode,
  AbiCoder.defaultAbiCoder().encode(["address[]"], [owners]),
]);
const salt = id("TrustFund Sepolia 2026 v1");
const address = getCreate2Address(factory, salt, keccak256(init));
const data = concat([salt, init]);
const config = {
  address,
  owners,
  factory,
  data,
  token: "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238",
};
const file = "web/sepolia.json";
if (fs.existsSync(file) && require("../web/sepolia.json").address !== address)
  throw Error(
    "Pinned launch differs. Keep original launch manifest for upgrades.",
  );
fs.writeFileSync(file, JSON.stringify(config));
console.log("Sepolia target", address, "init bytes", init.length / 2 - 1);
