// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import "./TrustFundV2.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";

interface IFundingSafe {
    function nonce() external view returns (uint256);
    function getThreshold() external view returns (uint256);
}

/// @custom:oz-upgrades-from TrustFundV3
// Keep V3 frozen for reproducible Sepolia CREATE2 builds. Preserve every V3 slot.
contract TrustFundV4 is TrustFundV2 {
    using SafeERC20 for IERC20;

    enum BondStatus { Legacy, Locked, Returnable, Returned, Compensation }
    struct Terms {
        bool stable;
        BondStatus status;
        uint16 rate;
        uint256 bond;
    }
    // All legacy projects default to native ETH with no retroactive deposit.
    mapping(uint256 => Terms) public financing;
    IERC20 public usdc;
    uint16 public bondBps;

    bool public fundingPaused;
    IFundingSafe public operationsSafe;
    mapping(uint256 => bytes32) public executedPolicy;
    event OperationsSafeBound(address indexed safe);
    event FundingPausedChanged(bool paused);

    modifier fundingOpen() {
        require(!fundingPaused, "funding paused");
        _;
    }

    // Bound atomically through the original timelock's upgradeToAndCall.
    function initializeOperations(address safe) external reinitializer(4) {
        require(msg.sender == authority, "timelock only");
        TimelockController lock = TimelockController(payable(authority));
        require(lock.hasRole(lock.PROPOSER_ROLE(), safe), "unknown proposer");
        require(IFundingSafe(safe).getThreshold() >= 2, "multisig required");
        operationsSafe = IFundingSafe(safe);
        emit OperationsSafeBound(safe);
    }

    // Safe increments its nonce before calling the target. Keep an on-chain
    // receipt so a competing proposal with the same nonce is never shown as executed.
    modifier onlyOperationsSafe() {
        require(msg.sender == address(operationsSafe), "Safe only");
        uint256 serial = operationsSafe.nonce() - 1;
        require(executedPolicy[serial] == bytes32(0), "already applied");
        executedPolicy[serial] = keccak256(msg.data);
        _;
    }

    function setFundingPaused(bool paused) external onlyOperationsSafe {
        require(paused != fundingPaused, "unchanged");
        fundingPaused = paused;
        emit FundingPausedChanged(paused);
    }

    event BondLocked(uint256 indexed id, bool stable, uint256 amount, uint16 rate);
    event BondResolved(uint256 indexed id, bool compensation, uint256 amount);
    event BondReturned(uint256 indexed id, address indexed who, uint256 amount);
    event RateChanged(uint16 rate);

    function initialize(address controller) external override initializer {
        __TrustFund_init(controller);
    }

    function version() external pure override returns (uint256) { return 4; }

    function setBondBps(uint16 next) external onlyOperationsSafe {
        require(next <= 10000, "rate");
        bondBps = next;
        emit RateChanged(next);
    }

    // V1/V2 creation selectors cannot be used to bypass bonding.
    function create(string calldata, uint256, string[3] calldata) public pure override returns (uint256) {
        revert("use launch");
    }
    function createDetailed(string calldata, uint256, string[3] calldata, Profile calldata) external pure override returns (uint256) {
        revert("use launch");
    }

    function launch(string calldata title, uint256 goal, string[3] calldata terms,
                    Profile calldata profile, bool stable, uint16 expectedRate)
        external payable fundingOpen nonReentrant returns (uint256 id)
    {
        require(bondBps == expectedRate, "rate changed");
        require(goal >= 100 && goal <= type(uint128).max, "goal");
        uint256 bond = Math.mulDiv(goal, bondBps, 10000, Math.Rounding.Ceil);
        require(msg.value == (stable ? 0 : bond), "wrong deposit");
        id = _createProfile(title,goal,terms,profile);
        financing[id] = Terms(stable, bond == 0 ? BondStatus.Legacy : BondStatus.Locked, bondBps, bond);
        if (stable && bond != 0) _collect(bond);
        emit BondLocked(id, stable, bond, bondBps);
    }

    function pledge(uint256 id) external payable override fundingOpen nonReentrant {
        require(!financing[id].stable, "USDC only");
        _pledge(id,msg.value);
    }

    function pledgeUSDC(uint256 id, uint256 amount) external fundingOpen nonReentrant {
        require(financing[id].stable, "ETH only");
        _pledge(id,amount);
        _collect(amount);
    }

    function _collect(uint256 amount) private {
        uint256 beforeBalance = usdc.balanceOf(address(this));
        usdc.safeTransferFrom(msg.sender,address(this),amount);
        require(usdc.balanceOf(address(this)) == beforeBalance + amount, "short receipt");
    }

    function settle(uint256 id) public override {
        Project storage p = projects[id];
        bool missed = p.phase == Phase.Delivery;
        super.settle(id);
        Terms storage t = financing[id];
        if (t.status != BondStatus.Locked || p.phase < Phase.Refunding) return;
        // Only objective non-delivery forfeits the bond. Voters cannot earn it by rejecting.
        t.status = missed ? BondStatus.Compensation : BondStatus.Returnable;
        emit BondResolved(id,missed,t.bond);
    }

    function refundOf(uint256 id, address who) public view override returns (uint256) {
        Terms storage t = financing[id];
        if (t.status != BondStatus.Compensation) return super.refundOf(id,who);
        if (claimed[id][who]) return 0;
        Project storage p = projects[id];
        return Math.mulDiv(pledged[id][who],p.raised - p.released + t.bond,p.raised);
    }

    function claimBond(uint256 id) external nonReentrant {
        Terms storage t = financing[id];
        require(msg.sender == projects[id].creator && t.status == BondStatus.Returnable,"bond unavailable");
        t.status = BondStatus.Returned;
        _transfer(id,t.bond);
        emit BondReturned(id,msg.sender,t.bond);
    }

    function _pay(uint256 id,uint256 amount,bool isRefund) internal override {
        _transfer(id,amount);
        emit Paid(id,msg.sender,amount,isRefund);
    }

    function _transfer(uint256 id,uint256 amount) private {
        if (financing[id].stable) usdc.safeTransfer(msg.sender,amount);
        else {
            (bool ok,) = payable(msg.sender).call{value:amount}("");
            require(ok,"transfer failed");
        }
    }
}
