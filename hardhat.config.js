require("@nomicfoundation/hardhat-ethers");
require("@openzeppelin/hardhat-upgrades");
const { subtask } = require("hardhat/config");
const {
  TASK_COMPILE_SOLIDITY_GET_SOLC_BUILD,
} = require("hardhat/builtin-tasks/task-names");
subtask(TASK_COMPILE_SOLIDITY_GET_SOLC_BUILD).setAction(
  async ({ solcVersion }) => {
    const longVersion = require("solc").version();
    if (!longVersion.startsWith(solcVersion + "+"))
      throw Error("Check solc version");
    return {
      solcVersion,
      version: solcVersion,
      longVersion,
      compilerPath: require.resolve("solc/soljson.js"),
      isSolcJs: true,
    };
  },
);
module.exports = {
  solidity: {
    version: "0.8.28",
    settings: { optimizer: { enabled: true, runs: 200 } },
  },
};
// Compile in-process to avoid truncation of large JSON output in sandbox pipes.
subtask(
  require("hardhat/builtin-tasks/task-names").TASK_COMPILE_SOLIDITY_RUN_SOLCJS,
).setAction(async ({ input }) =>
  JSON.parse(require("solc").compile(JSON.stringify(input))),
);
