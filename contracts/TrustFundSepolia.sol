// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import "./TrustFundV3.sol";
import "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";
import "@safe-global/safe-smart-account/contracts/proxies/SafeProxy.sol";

interface ISafeSetup {
    function setup(address[] calldata, uint256, address, bytes calldata, address, address, uint256, address payable) external;
}

// Fresh deployments initialize in the ERC1967Proxy constructor, with no bootstrap EOA.
contract SepoliaLogic is TrustFundV3 {
    function initializeFresh(address controller) external initializer {
        __TrustFund_init(controller);
        usdc = IERC20(0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238);
        require(IERC20Metadata(address(usdc)).decimals() == 6, "USDC");
        bondBps = 500;
    }
}

contract TrustFundSepolia is ERC1967Proxy {
    constructor(address[] memory owners)
        ERC1967Proxy(address(new SepoliaLogic()), _config(owners)) {}

    function _config(address[] memory owners) private returns(bytes memory) {
        require(block.chainid == 11155111 && owners.length == 3, "Sepolia 2/3");
        address singleton=0xFf51A5898e281Db6DfC7855790607438dF2ca44b;
        require(singleton.codehash == 0xdda019cbd7c867a533a2a86e5c53434fdc50b13122b5a5ddb4a8df61b31c20f2, "Safe version");
        address safe=address(new SafeProxy(singleton));
        ISafeSetup(safe).setup(owners,2,address(0),"",address(0),address(0),0,payable(address(0)));
        address[] memory proposers=new address[](1);
        proposers[0]=safe;
        address[] memory executors=new address[](1);
        TimelockController controller=new TimelockController(2 days,proposers,executors,address(0));
        return abi.encodeCall(SepoliaLogic.initializeFresh,(address(controller)));
    }
}
