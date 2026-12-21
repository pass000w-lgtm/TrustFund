// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;
import "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// Local test asset only. Never use as a substitute for real USDC.
contract MockUSDC is ERC20 {
    constructor() ERC20("TrustFund Mock USDC", "USDC") {
        require(block.chainid == 31337, "local only");
    }
    function decimals() public pure override returns (uint8) { return 6; }
    function faucet() external { _mint(msg.sender, 10_000 * 1e6); }
}
