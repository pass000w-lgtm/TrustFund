// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import "./TrustFundV4.sol";
import "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";

interface IExistingSafe is IFundingSafe {
    function getOwners() external view returns (address[] memory);
}

// Fresh proxy only. The Safe itself is the UUPS authority.
contract InstantLogic is TrustFundV4 {
    function initializeInstant() external initializer {
        require(block.chainid == 11155111, "Sepolia only");
        IExistingSafe safe = IExistingSafe(0xE880Ce1D87f82Dd0fc4010f4b6915D2A5A131B54);
        address[] memory owners = safe.getOwners();
        require(safe.getThreshold() == 2 && owners.length == 3 &&
            owners[0] == 0xE06e7F3f9DF7C863f91b872B0872d4d77A8aCC11 &&
            owners[1] == 0xc18dE3415a7880723B50159061CaD2A169DDae80 &&
            owners[2] == 0xF7693be0220Edea21Bb4d7A075D7322b0d3C6141, "Safe mismatch");
        __ReentrancyGuard_init();
        __UUPSUpgradeable_init();
        authority = address(safe);
        operationsSafe = safe;
        usdc = IERC20(0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238);
        require(IERC20Metadata(address(usdc)).decimals() == 6, "USDC");
        bondBps = 500;
        emit OperationsSafeBound(address(safe));
    }
}

contract InstantSepolia is ERC1967Proxy {
    constructor() ERC1967Proxy(address(new InstantLogic()), abi.encodeCall(InstantLogic.initializeInstant, ())) {}
}
