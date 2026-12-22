const {
  id,
  concat,
  getCreate2Address,
  keccak256,
  getCreateAddress,
} = require("ethers");
const {
  factory,
  owners,
  token,
  address: legacy,
} = require("../web/sepolia.json");
const {
  bytecode,
} = require("../artifacts/contracts/InstantSepolia.sol/InstantSepolia.json");
const safe = getCreateAddress({ from: legacy, nonce: 2 });
const salt = id("TrustFund Sepolia V4 instant 1");
const address = getCreate2Address(factory, salt, keccak256(bytecode));
const plan = {
  factory,
  address,
  owners,
  token,
  safe,
  data: concat([salt, bytecode]),
};
require("fs").writeFileSync("web/instant.json", JSON.stringify(plan));
console.log(address);
