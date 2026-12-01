// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {GlobalV3PortfolioTestnet} from "./GlobalV3PortfolioTestnet.sol";

/// @notice Isolated BNB Testnet portfolio with server-managed earning eligibility.
contract GlobalV3ServerActivationTestnet is GlobalV3PortfolioTestnet {
    bytes32 public constant SERVER_ACTIVATOR_ROLE = keccak256("SERVER_ACTIVATOR_ROLE");

    event ServerActivityRevoked(address indexed user, uint256 at);

    constructor(address manager, address token, address fees)
        GlobalV3PortfolioTestnet(manager, token, fees) {}

    function setServerActivity(address who, uint64 expectedCheckIn, bool enabled)
        external onlyRole(SERVER_ACTIVATOR_ROLE)
    {
        User storage account = users[who];
        if (account.lastCheckIn != expectedCheckIn) revert WrongState();
        if (enabled) {
            if (paused) revert ContractPaused();
            if (!_meetsActivityRequirements(account)) revert NotEligible();
            _checkIn(who);
        } else if (expectedCheckIn != 0) {
            account.lastCheckIn = 0;
            emit ServerActivityRevoked(who, block.timestamp);
        }
    }
}
