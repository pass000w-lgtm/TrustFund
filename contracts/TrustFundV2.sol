// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;
import "./TrustFund.sol";

/// @custom:oz-upgrades-from TrustFund
contract TrustFundV2 is TrustFund {
    struct Profile {
        uint8 category;
        string summary;
        string coverCID;
    }

    // Append-only storage. Legacy projects get the empty profile (category 0).
    mapping(uint256 => Profile) public profiles;

    function initialize(address controller) external virtual override initializer {
        __TrustFund_init(controller);
    }

    function version() external virtual pure returns (uint256) { return 2; }

    function createDetailed(
        string calldata title,
        uint256 goal,
        string[3] calldata terms,
        Profile calldata profile
    ) external virtual returns (uint256 id) {
        return _createProfile(title,goal,terms,profile);
    }

    function _createProfile(string calldata title, uint256 goal, string[3] calldata terms, Profile calldata profile) internal returns (uint256 id) {
        require(profile.category > 0 && profile.category <= 5, "category");
        require(bytes(profile.summary).length > 0 && bytes(profile.summary).length <= 720, "summary");
        require(bytes(profile.coverCID).length <= 100, "cover");
        // Internal call retains the actual creator and enforces the V1 rules.
        id = _create(title, goal, terms);
        profiles[id] = profile;
    }
}
