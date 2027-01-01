// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Estimate, IOpenFourTools, IPancakeRouter, ITaxedCoin} from "./Interfaces.sol";
import {Contest} from "./Contest.sol";
import {ContestAccount} from "./ContestAccount.sol";
import {DerbyVault} from "./DerbyVault.sol";

/// @title Lens
/// @notice Read-only helper: everything a page needs about a contest in one call. It holds nothing.
/// @dev Call with eth_call. Not marked `view` because OpenFour's estimate function is not.
contract Lens {
    struct Player {
        address account;
        address key;
        bytes32 name;
        uint256 cash;
        uint256 coins;
        uint256 value; // cash + what the coins would sell for now
        uint256 nonce;
        int256 score;
        bool cashedOut;
    }

    struct Round {
        address contest;
        address vault;
        address token;
        uint8 stage;
        uint16 players;
        uint16 minPlayers;
        uint16 maxPlayers;
        uint256 stake;
        uint256 fee;
        uint256 prize;
        uint64 registrationEndsAt;
        uint64 openingEndsAt;
        uint64 tradingEndsAt;
        uint64 snapshotBlock;
        uint32 tradingSeconds;
        uint256 prizeEach;
        uint256 pot;
        uint256 liquidity;
        uint256 liquidityNeeded;
        uint256 price; // BNB for 1 coin, 18 decimals
        uint256 time;
        address[] winners;
        Player[] list;
    }

    function round(Contest c) public returns (Round memory r) {
        r = summary(c);
        address[] memory a = c.accounts();
        r.list = new Player[](a.length);
        for (uint256 i; i < a.length; i++) {
            ContestAccount x = ContestAccount(payable(a[i]));
            Player memory p = r.list[i];
            (p.account, p.key, p.name) = (a[i], x.key(), x.name());
            (p.cash, p.coins, p.nonce) = (x.cash(), x.coins(), x.nonce());
            p.value = p.cash + sellValue(c.vault(), a[i], p.coins);
            p.score = c.score(a[i]);
            p.cashedOut = x.cashedOut();
        }
    }

    function summary(Contest c) public returns (Round memory r) {
        DerbyVault v = c.vault();
        r.contest = address(c);
        r.vault = address(v);
        r.token = v.token();
        r.stage = uint8(c.stage());
        r.players = c.players();
        (r.minPlayers, r.maxPlayers) = (c.minPlayers(), c.maxPlayers());
        (r.stake, r.fee, r.prize, r.prizeEach) = (c.stake(), c.fee(), c.prize(), c.prizeEach());
        r.registrationEndsAt = c.registrationEndsAt();
        r.openingEndsAt = c.openingEndsAt();
        r.tradingEndsAt = c.tradingEndsAt();
        r.snapshotBlock = c.snapshotBlock();
        r.tradingSeconds = c.tradingSeconds();
        (r.pot, r.liquidity, r.liquidityNeeded) = (v.pot(), v.liquidity(), v.liquidityNeeded(r.stake));
        r.price = price(v);
        r.time = block.timestamp;
        r.winners = c.winners();
    }

    /// The latest contests on a coin, newest first.
    function latest(DerbyVault v, uint256 max) external returns (Round[] memory out) {
        uint256 n = v.contestCount();
        if (max > n) max = n;
        out = new Round[](max);
        for (uint256 i; i < max; i++) out[i] = summary(Contest(payable(v.contests(n - 1 - i))));
    }

    /// What selling 1 coin returns, scaled up from a sale small enough not to move the price.
    function price(DerbyVault v) public returns (uint256) {
        return sellValue(v, address(this), 1 ether);
    }

    function sellValue(DerbyVault v, address trader, uint256 coins) public returns (uint256) {
        if (coins == 0) return 0;
        DerbyVault.Config memory c = v.config();
        address t = v.token();
        if (v.migrated()) {
            address[] memory path = new address[](2);
            (path[0], path[1]) = (t, c.wbnb);
            return IPancakeRouter(c.router).getAmountsOut(coins * (10_000 - ITaxedCoin(t).sellFeeRate()) / 10_000, path)[1];
        }
        Estimate memory e = IOpenFourTools(c.tools).estimateSell(t, trader, coins, 0, "");
        return e.userReceives;
    }
}
