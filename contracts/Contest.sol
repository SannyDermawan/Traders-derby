// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Clones} from "@openzeppelin/contracts/proxy/Clones.sol";
import {Estimate, IOpenFourTools, IPancakeRouter, ITaxedCoin} from "./Interfaces.sol";
import {DerbyVault} from "./DerbyVault.sol";
import {ContestAccount} from "./ContestAccount.sol";

/// @title Contest
/// @notice One contest on one coin: who entered, when it runs, and who won.
/// @dev Filling -> Registration -> Opening -> Trading -> Ended -> Scored, or Registration -> Refunding.
contract Contest {
    enum Stage {
        Filling, // collecting the prize
        Registration, // players pay their deposit
        Opening, // contest wallets are opened together
        Trading,
        Ended, // trading over, scores not written yet
        Scored,
        Refunding // not enough players: everyone gets deposit and fee back
    }

    DerbyVault public vault;
    uint256 public stake;
    uint256 public fee;
    uint256 public prize;
    uint32 public registrationSeconds;
    uint32 public openingSeconds;
    uint32 public tradingSeconds;
    uint16 public minPlayers;
    uint16 public maxPlayers;

    bool public refunding;
    bool public scored;
    uint16 public players;
    uint64 public registrationEndsAt;
    uint64 public openingEndsAt;
    uint64 public tradingEndsAt;
    uint64 public snapshotBlock;
    uint256 public prizeEach;

    address[] private _accounts;
    address[] private _winners;
    mapping(address => bool) public isAccount;
    mapping(address => int256) public score;
    mapping(address => uint256) private _owed;

    event RegistrationClosed(uint256 players, bool enough);
    event AccountOpened(address indexed account, address indexed key, bytes32 name);
    event TradingStarted(uint256 endsAt, uint256 accounts);
    event Scored(address indexed account, uint256 cash, uint256 coins, uint256 value, int256 score);
    event Won(address indexed account, int256 score, uint256 prize);

    modifier onlyEntryPool() {
        require(msg.sender == vault.config().entryPool, "entry pool only");
        _;
    }

    constructor() {
        vault = DerbyVault(payable(address(1)));
    }

    function initialize(DerbyVault.Terms calldata t) external {
        require(address(vault) == address(0), "already set");
        vault = DerbyVault(payable(msg.sender));
        stake = t.stake;
        fee = t.fee;
        prize = t.prize;
        registrationSeconds = t.registrationSeconds;
        openingSeconds = t.openingSeconds;
        tradingSeconds = t.tradingSeconds;
        minPlayers = t.minPlayers;
        maxPlayers = t.maxPlayers;
    }

    // ── Views ─────────────────────────────────────────────────────────────────

    function stage() public view returns (Stage) {
        if (refunding) return Stage.Refunding;
        if (scored) return Stage.Scored;
        if (tradingEndsAt != 0) return block.timestamp < tradingEndsAt ? Stage.Trading : Stage.Ended;
        if (openingEndsAt != 0) return Stage.Opening;
        if (registrationEndsAt != 0) return Stage.Registration;
        return Stage.Filling;
    }

    function token() external view returns (address) {
        return vault.token();
    }

    function accounts() external view returns (address[] memory) {
        return _accounts;
    }

    function winners() external view returns (address[] memory) {
        return _winners;
    }

    /// The address a key's contest wallet will have. Known before any transaction exists.
    function accountOf(address key) external view returns (address) {
        return Clones.predictDeterministicAddress(vault.config().accountImpl, _salt(key), address(this));
    }

    // ── Before registration ───────────────────────────────────────────────────

    /// The organiser may promise less while the prize is still being collected, never after.
    function lowerPrize(uint256 newPrize) external {
        require(msg.sender == vault.config().organiser, "organiser only");
        require(stage() == Stage.Filling, "already open");
        require(newPrize > 0 && newPrize < prize, "must be lower");
        prize = newPrize;
    }

    function openRegistration() external payable {
        require(msg.sender == address(vault), "vault only");
        require(stage() == Stage.Filling, "already open");
        require(msg.value == prize, "prize");
        registrationEndsAt = uint64(block.timestamp + registrationSeconds);
    }

    // ── Registration and opening ──────────────────────────────────────────────

    function register() external onlyEntryPool {
        require(stage() == Stage.Registration && block.timestamp < registrationEndsAt, "entry closed");
        players++;
        if (players == maxPlayers) _closeRegistration();
    }

    /// Anyone can close entry once its time is up.
    function closeRegistration() external {
        require(stage() == Stage.Registration && block.timestamp >= registrationEndsAt, "entry still open");
        _closeRegistration();
    }

    function _closeRegistration() private {
        bool enough = players >= minPlayers;
        emit RegistrationClosed(players, enough);
        if (enough) openingEndsAt = uint64(block.timestamp + openingSeconds);
        else _cancel();
    }

    function _cancel() private {
        refunding = true;
        _toVault(address(this).balance);
    }

    function openAccount(address key, bytes32 name) external payable onlyEntryPool returns (address a) {
        require(stage() == Stage.Opening && block.timestamp < openingEndsAt, "not opening");
        require(msg.value == stake, "stake");
        require(key != address(0), "key");
        a = Clones.cloneDeterministic(vault.config().accountImpl, _salt(key));
        _accounts.push(a);
        isAccount[a] = true;
        ContestAccount(payable(a)).initialize{value: stake}(key, name);
        emit AccountOpened(a, key, name);
    }

    /// Starts when every depositor has a wallet, or when the opening window is over.
    function startTrading() external {
        require(stage() == Stage.Opening, "not opening");
        require(_accounts.length == players || block.timestamp >= openingEndsAt, "still opening");
        if (_accounts.length == 0) {
            // Nobody opened a wallet. Deposits come back through EntryPool.reclaim.
            tradingEndsAt = uint64(block.timestamp);
            scored = true;
            _toVault(address(this).balance);
            return;
        }
        tradingEndsAt = uint64(block.timestamp + tradingSeconds);
        emit TradingStarted(tradingEndsAt, _accounts.length);
    }

    function trading() public view returns (bool) {
        return stage() == Stage.Trading;
    }

    // ── Scoring ───────────────────────────────────────────────────────────────

    /// Prices every wallet in one transaction, so all players face the same market.
    /// Score = BNB + what the coins would sell for - stake. Ties share the prize equally.
    function snapshot() external {
        require(stage() == Stage.Ended, "not ended");
        scored = true;
        snapshotBlock = uint64(block.number);
        int256 best = type(int256).min;
        uint256 n = _accounts.length;
        for (uint256 i; i < n; i++) {
            address a = _accounts[i];
            (uint256 cash, uint256 coins) = (ContestAccount(payable(a)).cash(), ContestAccount(payable(a)).coins());
            uint256 value = cash + _sellValue(a, coins);
            int256 s = int256(value) - int256(stake);
            score[a] = s;
            emit Scored(a, cash, coins, value, s);
            if (s > best) {
                best = s;
                delete _winners;
            }
            if (s == best) _winners.push(a);
        }
        uint256 w = _winners.length;
        prizeEach = prize / w;
        for (uint256 i; i < w; i++) {
            _owed[_winners[i]] = prizeEach;
            emit Won(_winners[i], best, prizeEach);
        }
        _toVault(address(this).balance - prizeEach * w);
    }

    function _sellValue(address account, uint256 coins) private returns (uint256) {
        if (coins == 0) return 0;
        DerbyVault.Config memory c = vault.config();
        address t = vault.token();
        if (vault.migrated()) {
            address[] memory path = new address[](2);
            (path[0], path[1]) = (t, c.wbnb);
            uint256 afterTax = coins * (10_000 - ITaxedCoin(t).sellFeeRate()) / 10_000;
            return IPancakeRouter(c.router).getAmountsOut(afterTax, path)[1];
        }
        Estimate memory e = IOpenFourTools(c.tools).estimateSell(t, account, coins, 0, "");
        return e.userReceives;
    }

    /// A winning wallet collects its share while cashing out.
    function takePrize() external returns (uint256 amount) {
        amount = _owed[msg.sender];
        if (amount == 0) return 0;
        _owed[msg.sender] = 0;
        (bool ok,) = msg.sender.call{value: amount}("");
        require(ok, "prize");
    }

    function _toVault(uint256 amount) private {
        if (amount == 0) return;
        (bool ok,) = address(vault).call{value: amount}("");
        require(ok, "vault");
    }

    function _salt(address key) private pure returns (bytes32) {
        return bytes32(uint256(uint160(key)));
    }
}
