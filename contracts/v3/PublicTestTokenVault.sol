// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @notice Independent, no-fee BNB Testnet token exercise.
/// No owner, operator payouts, profit, referrals, upgrade or asset sweep.
/// Never use as an investment product or as proof of commercial solvency.
contract PublicTestTokenVault is ReentrancyGuard {
    using SafeERC20 for IERC20;
    uint256 public constant TEST_CHAIN = 97;
    address public constant TEST_TOKEN = 0x000Cdf5F6E3B4761721a5F76205bAE6c8523Ab89;
    bytes32 public constant TEST_TOKEN_HASH = 0xbf2b1d4facfd078c696c0b96e69c3956fc1bd4530d18f4097996aba8f4051561;
    uint256 public constant MAX_PRINCIPAL = 10_000 ether;
    mapping(address => uint256) public principal;
    mapping(address => bool) public registered;
    uint256 public totalPrincipal;
    uint256 public memberCount;
    error WrongTestnet();
    error InvalidAmount();
    error ReserveMismatch();
    event Registered(address indexed member);
    event Deposited(address indexed member, uint256 amount, uint256 remainingPrincipal);
    event Withdrawn(address indexed member, uint256 amount, uint256 remainingPrincipal);

    constructor() { _checkTestnet(); }
    function _checkTestnet() private view {
        if (block.chainid != TEST_CHAIN || TEST_TOKEN.codehash != TEST_TOKEN_HASH) revert WrongTestnet();
    }
    function reserveStatus() external view returns (uint256 cash, uint256 claims, bool covered) {
        _checkTestnet();
        cash = IERC20(TEST_TOKEN).balanceOf(address(this));
        claims = totalPrincipal;
        covered = cash >= claims;
    }
    function deposit(uint256 amount) external nonReentrant {
        _checkTestnet();
        if (amount == 0 || amount > MAX_PRINCIPAL - principal[msg.sender]) revert InvalidAmount();
        IERC20 token = IERC20(TEST_TOKEN);
        uint256 beforeBalance = token.balanceOf(address(this));
        if (beforeBalance < totalPrincipal) revert ReserveMismatch();
        if (!registered[msg.sender]) {
            registered[msg.sender] = true;
            memberCount++;
            emit Registered(msg.sender);
        }
        principal[msg.sender] += amount;
        totalPrincipal += amount;
        token.safeTransferFrom(msg.sender, address(this), amount);
        if (token.balanceOf(address(this)) != beforeBalance + amount) revert ReserveMismatch();
        emit Deposited(msg.sender, amount, principal[msg.sender]);
    }
    function withdraw(uint256 amount) external nonReentrant {
        _checkTestnet();
        if (amount == 0 || amount > principal[msg.sender]) revert InvalidAmount();
        IERC20 token = IERC20(TEST_TOKEN);
        uint256 beforeBalance = token.balanceOf(address(this));
        uint256 beforeUser = token.balanceOf(msg.sender);
        if (beforeBalance < totalPrincipal) revert ReserveMismatch();
        principal[msg.sender] -= amount;
        totalPrincipal -= amount;
        token.safeTransfer(msg.sender, amount);
        if (token.balanceOf(address(this)) != beforeBalance - amount ||
            token.balanceOf(msg.sender) != beforeUser + amount) revert ReserveMismatch();
        emit Withdrawn(msg.sender, amount, principal[msg.sender]);
    }
}
