// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {ISemaphore} from "@semaphore-protocol/contracts/interfaces/ISemaphore.sol";
import {ISemaphoreGroups} from "@semaphore-protocol/contracts/interfaces/ISemaphoreGroups.sol";

/// Small views of contracts we do not own: OpenFour, WBNB and PancakeSwap V2.

struct Estimate {
    uint256 curveQuote;
    uint256 totalFee;
    uint256 userPays;
    uint256 userReceives;
    uint256 tokenAmount;
    uint256 executionPrice;
}

interface IOpenFourCore {
    function buyByBudget(address token, uint256 maxPay, uint256 minOut, uint256 options, bytes calldata proof) external payable;
    function sell(address token, uint256 amount, uint256 minReceive, uint256 options, bytes calldata proof) external;
    function tokens(address token)
        external
        view
        returns (
            uint32, address, uint256, address, string memory, string memory, uint256, uint256, uint256,
            address, address vault, address, address, address, address, address, uint256, bool, bool, bool
        );
}

interface IOpenFourTools {
    function estimateSell(address token, address trader, uint256 amount, uint256 options, bytes calldata proof)
        external
        returns (Estimate memory);
}

interface IOpenFourCurveVault {
    /// 3 = the coin has left the bonding curve and trades on PancakeSwap.
    function phase() external view returns (uint8);
    function totalRaised() external view returns (uint256);
}

interface ITaxedCoin {
    function sellFeeRate() external view returns (uint256);
}

interface IWBNB is IERC20 {
    function deposit() external payable;
    function withdraw(uint256) external;
}

interface IPancakeRouter {
    function factory() external view returns (address);
    function getAmountsOut(uint256 amountIn, address[] calldata path) external view returns (uint256[] memory);
    function swapExactTokensForTokensSupportingFeeOnTransferTokens(
        uint256 amountIn, uint256 amountOutMin, address[] calldata path, address to, uint256 deadline
    ) external;
}

interface IPancakeFactory {
    function getPair(address, address) external view returns (address);
}

/// The membership-proof system. Semaphore v4 today. Anything with the same interface can replace it.
interface IMembership is ISemaphore, ISemaphoreGroups {}
