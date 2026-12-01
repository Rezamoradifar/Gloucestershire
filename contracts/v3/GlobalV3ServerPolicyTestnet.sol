// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {GlobalV3PortfolioTestnet} from "./GlobalV3PortfolioTestnet.sol";

/// @notice Test portfolio whose keeper checks account activity off chain.
contract GlobalV3ServerPolicyTestnet is GlobalV3PortfolioTestnet {
    constructor(address manager, address token, address fees)
        GlobalV3PortfolioTestnet(manager, token, fees) {}
}
