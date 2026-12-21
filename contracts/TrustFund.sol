// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/utils/ReentrancyGuardUpgradeable.sol";
import "@openzeppelin/contracts/governance/TimelockController.sol";
import "@openzeppelin/contracts/utils/math/Math.sol";

contract TrustFund is UUPSUpgradeable, ReentrancyGuardUpgradeable {
    enum Phase { Funding, Delivery, Voting, Refunding, Complete }
    struct Project {
        address creator;
        string title;
        string[3] terms;
        uint256 goal;
        uint256 raised;
        uint256 released;
        uint256 deadline;
        uint256 stage;
        Phase phase;
        string evidence;
        uint256 yes;
        uint256 no;
        uint256 refunded;
    }

    address public authority;
    uint256 public count;
    mapping(uint256 => Project) internal projects;
    mapping(uint256 => mapping(address => uint256)) public pledged;
    mapping(uint256 => mapping(uint256 => mapping(address => bool))) public voted;
    mapping(uint256 => mapping(address => bool)) public claimed;
    mapping(uint256 => uint256) public withdrawable;

    event Created(uint256 indexed id, address indexed creator, uint256 goal);
    event Pledged(uint256 indexed id, address indexed who, uint256 amount);
    event Submitted(uint256 indexed id, uint256 stage, string evidence);
    event Voted(uint256 indexed id, address indexed who, uint256 stage, bool approve, uint256 weight);
    event Approved(uint256 indexed id, uint256 stage, uint256 amount);
    event Stopped(uint256 indexed id, uint256 pool);
    event Paid(uint256 indexed id, address indexed who, uint256 amount, bool refund);

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() { _disableInitializers(); }

    function initialize(address controller) external virtual initializer {
        __TrustFund_init(controller);
    }

    function __TrustFund_init(address controller) internal onlyInitializing {
        require(controller.code.length != 0 && TimelockController(payable(controller)).getMinDelay() >= 2 days, "delay");
        __ReentrancyGuard_init();
        __UUPSUpgradeable_init();
        authority = controller;
    }

    function _authorizeUpgrade(address) internal view override {
        require(msg.sender == authority, "timelock only");
    }

    function project(uint256 id) public view returns (Project memory) {
        require(id > 0 && id <= count, "unknown");
        return projects[id];
    }

    function create(string calldata title, uint256 goal, string[3] calldata terms) public virtual returns (uint256 id) {
        return _create(title,goal,terms);
    }

    function _create(string calldata title, uint256 goal, string[3] calldata terms) internal returns (uint256 id) {
        require(goal >= 5 && bytes(title).length > 0 && bytes(title).length <= 120, "invalid");
        id = ++count;
        Project storage p = projects[id];
        p.creator = msg.sender;
        p.title = title;
        p.goal = goal;
        p.deadline = block.timestamp + 30 days;
        for (uint256 i; i < 3; ++i) {
            require(bytes(terms[i]).length > 0 && bytes(terms[i]).length <= 360, "terms");
            p.terms[i] = terms[i];
        }
        emit Created(id, msg.sender, goal);
    }

    function pledge(uint256 id) external payable virtual {
        _pledge(id,msg.value);
    }

    function _pledge(uint256 id, uint256 value) internal {
        Project storage p = projects[id];
        require(p.phase == Phase.Funding && block.timestamp < p.deadline, "closed");
        require(msg.sender != p.creator && value > 0 && p.raised + value <= p.goal, "invalid pledge");
        pledged[id][msg.sender] += value;
        p.raised += value;
        if (p.raised == p.goal) _startStage(p);
        emit Pledged(id, msg.sender, value);
    }

    function _startStage(Project storage p) private {
        p.phase = Phase.Delivery;
        p.deadline = block.timestamp + 30 days;
        delete p.evidence;
        p.yes = 0;
        p.no = 0;
    }

    function submit(uint256 id, string calldata evidence) external {
        Project storage p = projects[id];
        require(msg.sender == p.creator && p.phase == Phase.Delivery && block.timestamp < p.deadline, "cannot submit");
        require(bytes(evidence).length > 0 && bytes(evidence).length <= 512, "evidence");
        p.evidence = evidence;
        p.phase = Phase.Voting;
        p.deadline = block.timestamp + 7 days;
        emit Submitted(id, p.stage, evidence);
    }

    function vote(uint256 id, bool approve) external {
        Project storage p = projects[id];
        require(p.phase == Phase.Voting && block.timestamp < p.deadline, "closed");
        uint256 weight = pledged[id][msg.sender];
        require(weight != 0 && !voted[id][p.stage][msg.sender], "ineligible");
        voted[id][p.stage][msg.sender] = true;
        if (approve) p.yes += weight;
        else p.no += weight;
        emit Voted(id, msg.sender, p.stage, approve, weight);
    }

    // No keeper dependency. Expired campaigns can be settled by anyone.
    function settle(uint256 id) public virtual {
        Project storage p = projects[id];
        require(p.creator != address(0) && p.phase <= Phase.Voting && block.timestamp >= p.deadline, "not due");
        if (p.phase != Phase.Voting || p.yes <= p.raised / 2) {
            p.phase = Phase.Refunding;
            emit Stopped(id, p.raised - p.released);
            return;
        }
        // Cumulative targets avoid losing wei across stages.
        uint256 target = p.stage == 0 ? p.goal / 5 : p.stage == 1 ? p.goal / 2 : p.goal;
        uint256 amount = target - p.released;
        withdrawable[id] += amount;
        p.released = target;
        emit Approved(id, p.stage, amount);
        if (++p.stage == 3) p.phase = Phase.Complete;
        else _startStage(p);
    }

    function refundOf(uint256 id, address who) public view virtual returns (uint256) {
        Project storage p = projects[id];
        if (p.phase != Phase.Refunding || claimed[id][who] || p.raised == 0) return 0;
        return Math.mulDiv(pledged[id][who], p.raised - p.released, p.raised);
    }

    function refund(uint256 id) external nonReentrant {
        uint256 amount = refundOf(id, msg.sender);
        require(amount > 0, "nothing");
        claimed[id][msg.sender] = true;
        projects[id].refunded += amount;
        _pay(id, amount, true);
    }

    function withdraw(uint256 id) external nonReentrant {
        uint256 amount = withdrawable[id];
        require(msg.sender == projects[id].creator && amount > 0, "nothing");
        withdrawable[id] = 0;
        _pay(id, amount, false);
    }

    function _pay(uint256 id, uint256 amount, bool isRefund) internal virtual {
        (bool ok,) = payable(msg.sender).call{value: amount}("");
        require(ok, "transfer failed");
        emit Paid(id, msg.sender, amount, isRefund);
    }
}
