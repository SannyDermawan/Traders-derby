// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {IOpenFourCore, IPancakeRouter, IWBNB} from "./Interfaces.sol";
import {Contest} from "./Contest.sol";
import {DerbyVault} from "./DerbyVault.sol";
import {PayoutPool} from "./PayoutPool.sol";

/// @title ContestAccount
/// @notice A player's contest wallet. It can buy and sell one coin during one contest, then pay
///         everything into the shared payout pool. It follows orders signed by the contest key and
///         nothing else, so anyone may deliver them and the player needs no gas.
/// @dev `cash` and `coins` are our own ledger. BNB, WBNB or coins sent in from outside never count
///      toward the score, cannot be traded, and cannot enter the payout pool.
contract ContestAccount is EIP712 {
    bytes32 private constant TRADE =
        keccak256("Trade(uint256 nonce,bool isBuy,uint256 amount,uint256 minOut,uint256 deadline)");
    bytes32 private constant CASH_OUT =
        keccak256("CashOut(uint256 nonce,bytes32 coupons,uint256 minOut,uint256 deadline)");

    Contest public contest;
    address public key;
    bytes32 public name;
    uint256 public cash;
    uint256 public coins;
    uint256 public nonce;
    bool public cashedOut;

    event Traded(bool isBuy, uint256 bnb, uint256 coins, uint256 cashAfter, uint256 coinsAfter);
    event CashedOut(uint256 total, uint256 big, uint256 small, uint256 dust);

    constructor() EIP712("Traders Derby", "1") {
        contest = Contest(payable(address(1)));
    }

    receive() external payable {}

    function initialize(address key_, bytes32 name_) external payable {
        require(address(contest) == address(0), "already set");
        contest = Contest(payable(msg.sender));
        key = key_;
        name = name_;
        cash = msg.value;
        IWBNB(_config().wbnb).deposit{value: msg.value}();
    }

    function trade(bool isBuy, uint256 amount, uint256 minOut, uint256 deadline, bytes calldata sig) external {
        _check(keccak256(abi.encode(TRADE, nonce, isBuy, amount, minOut, deadline)), deadline, sig);
        require(contest.trading(), "trading closed");
        require(amount > 0, "amount");
        if (isBuy) _buy(amount, minOut);
        else _sell(amount, minOut);
    }

    /// Sells what is left, adds any prize, and pays the total into the payout pool as coupons.
    /// @param big Commitments for large coupons. At most this many are used. Pass fewer to get more small ones.
    /// @param small Commitments for small coupons. Pass spares: only as many as needed are used.
    function cashOut(
        uint256[] calldata big,
        uint256[] calldata small,
        uint256 minOut,
        uint256 deadline,
        bytes calldata sig
    ) external {
        bytes32 coupons = keccak256(abi.encode(big, small));
        _check(keccak256(abi.encode(CASH_OUT, nonce, coupons, minOut, deadline)), deadline, sig);
        require(contest.scored(), "not scored yet");
        require(!cashedOut, "already cashed out");
        cashedOut = true;
        if (coins > 0) _sell(coins, minOut);

        DerbyVault.Config memory c = _config();
        uint256 total = cash;
        cash = 0;
        IWBNB(c.wbnb).withdraw(total);
        total += contest.takePrize();

        PayoutPool pool = PayoutPool(c.payoutPool);
        uint256 nBig = total / pool.BIG();
        if (nBig > big.length) nBig = big.length;
        uint256 nSmall = (total - nBig * pool.BIG()) / pool.SMALL();
        require(small.length >= nSmall, "not enough coupons");
        uint256 inCoupons = nBig * pool.BIG() + nSmall * pool.SMALL();
        // What is smaller than the smallest coupon goes to the gas fund.
        pool.put{value: total}(big[:nBig], small[:nSmall]);
        emit CashedOut(total, nBig, nSmall, total - inCoupons);
    }

    function _buy(uint256 amount, uint256 minOut) private {
        require(amount <= cash, "more than you have");
        DerbyVault.Config memory c = _config();
        IERC20 coin = IERC20(contest.token());
        IERC20 wbnb = IERC20(c.wbnb);
        uint256 q0 = wbnb.balanceOf(address(this));
        uint256 t0 = coin.balanceOf(address(this));
        if (contest.vault().migrated()) {
            wbnb.approve(c.router, amount);
            _swap(c.router, address(wbnb), address(coin), amount, minOut);
        } else {
            wbnb.approve(c.core, amount);
            IOpenFourCore(c.core).buyByBudget(address(coin), amount, minOut, 0, "");
            wbnb.approve(c.core, 0);
        }
        uint256 spent = q0 - wbnb.balanceOf(address(this));
        uint256 got = coin.balanceOf(address(this)) - t0;
        require(got >= minOut && got > 0, "price moved");
        cash -= spent;
        coins += got;
        emit Traded(true, spent, got, cash, coins);
    }

    function _sell(uint256 amount, uint256 minOut) private {
        require(amount <= coins, "more than you have");
        DerbyVault.Config memory c = _config();
        IERC20 coin = IERC20(contest.token());
        IERC20 wbnb = IERC20(c.wbnb);
        uint256 q0 = wbnb.balanceOf(address(this));
        uint256 t0 = coin.balanceOf(address(this));
        if (contest.vault().migrated()) {
            coin.approve(c.router, amount);
            _swap(c.router, address(coin), address(wbnb), amount, minOut);
        } else {
            coin.approve(c.core, amount);
            // OpenFour rejects a minimum of zero. Option 1 pays in WBNB, which is what our ledger counts.
            IOpenFourCore(c.core).sell(address(coin), amount, minOut == 0 ? 1 : minOut, 1, "");
        }
        uint256 sold = t0 - coin.balanceOf(address(this));
        uint256 got = wbnb.balanceOf(address(this)) - q0;
        require(got >= minOut && got > 0, "price moved");
        coins -= sold;
        cash += got;
        emit Traded(false, got, sold, cash, coins);
    }

    function _swap(address router, address from, address to, uint256 amount, uint256 minOut) private {
        address[] memory path = new address[](2);
        (path[0], path[1]) = (from, to);
        IPancakeRouter(router).swapExactTokensForTokensSupportingFeeOnTransferTokens(
            amount, minOut, path, address(this), block.timestamp
        );
    }

    function _check(bytes32 structHash, uint256 deadline, bytes calldata sig) private {
        require(block.timestamp <= deadline, "order expired");
        nonce++;
        require(ECDSA.recover(_hashTypedDataV4(structHash), sig) == key, "wrong signature");
    }

    function _config() private view returns (DerbyVault.Config memory) {
        return contest.vault().config();
    }
}
