// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Clones} from "@openzeppelin/contracts/proxy/Clones.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IOpenFourCore, IOpenFourCurveVault, IPancakeFactory, IPancakeRouter} from "./Interfaces.sol";
import {Contest} from "./Contest.sol";

/// @title DerbyVault
/// @notice One per coin. OpenFour's ForwardVault clones it when the coin launches and sends it the
///         trading tax. That tax is the prize pot. It can only leave as the prize of a contest on
///         this coin: there is no withdraw function for anyone, the organiser included.
/// @dev Tax that arrives after a contest has opened stays here and fills the next one.
contract DerbyVault {
    struct Config {
        address organiser;
        address core;
        address tools;
        address router;
        address wbnb;
        address contestImpl;
        address accountImpl;
        address entryPool;
        address payoutPool;
        /// The coin's pool must hold this many times one player's stake before a contest can open.
        uint256 liquidityMultiple;
    }

    struct Terms {
        uint256 stake;
        uint256 fee;
        uint256 prize;
        uint32 registrationSeconds;
        uint32 openingSeconds;
        uint32 tradingSeconds;
        uint16 minPlayers;
        uint16 maxPlayers;
    }

    uint256 public constant MIN_PLAYERS = 12;

    address public token;
    Config private _config;
    address[] public contests;
    mapping(address => bool) public isContest;

    event PrizeAdded(address indexed from, uint256 amount);
    event ContestCreated(address indexed contest, uint256 stake, uint256 fee, uint256 prize);
    event RegistrationOpened(address indexed contest, uint256 prize);

    constructor() {
        token = address(1); // the template itself can never be initialised
    }

    // ── OpenFour ForwardVault template interface ──────────────────────────────

    function initialize(address token_, address quote, address, address[] calldata, bytes calldata data) external {
        require(token == address(0), "already set");
        Config memory c = abi.decode(data, (Config));
        require(quote == c.wbnb, "BNB pairs only");
        require(token_ != address(0) && c.organiser != address(0), "zero");
        token = token_;
        _config = c;
    }

    function taxVaultToken() external view returns (address) {
        return token;
    }

    function taxVaultQuote() external view returns (address) {
        return _config.wbnb;
    }

    /// No cut for the template author: all of the tax reaches the prize pot.
    function authorWallet() external pure returns (address) {
        return address(0);
    }

    function onERC20TaxReceived(address, uint256) external {}

    /// Tax from OpenFour, a top-up by anyone, or a prize coming back from a cancelled contest.
    receive() external payable {
        emit PrizeAdded(msg.sender, msg.value);
    }

    // ── Contests ──────────────────────────────────────────────────────────────

    function config() external view returns (Config memory) {
        return _config;
    }

    /// BNB collected and not yet promised to an open contest.
    function pot() public view returns (uint256) {
        return address(this).balance;
    }

    function contestCount() external view returns (uint256) {
        return contests.length;
    }

    function migrated() public view returns (bool) {
        return IOpenFourCurveVault(curveVault()).phase() == 3;
    }

    function curveVault() public view returns (address v) {
        (,,,,,,,,,, v,,,,,,,,,) = IOpenFourCore(_config.core).tokens(token);
    }

    /// BNB side of the coin's pool, on the curve or on PancakeSwap.
    function liquidity() public view returns (uint256) {
        if (!migrated()) return IOpenFourCurveVault(curveVault()).totalRaised();
        address pair = IPancakeFactory(IPancakeRouter(_config.router).factory()).getPair(token, _config.wbnb);
        return IERC20(_config.wbnb).balanceOf(pair);
    }

    function liquidityNeeded(uint256 stake) public view returns (uint256) {
        return stake * _config.liquidityMultiple;
    }

    function createContest(Terms calldata t) external returns (address contest) {
        require(msg.sender == _config.organiser, "organiser only");
        require(t.stake > 0 && t.prize > 0, "zero terms");
        require(t.minPlayers >= MIN_PLAYERS && t.maxPlayers >= t.minPlayers, "players");
        require(t.registrationSeconds > 0 && t.openingSeconds > 0 && t.tradingSeconds > 0, "times");
        contest = Clones.clone(_config.contestImpl);
        contests.push(contest);
        isContest[contest] = true;
        Contest(payable(contest)).initialize(t);
        emit ContestCreated(contest, t.stake, t.fee, t.prize);
    }

    /// Opens entry. From this moment the organiser cannot change the rules or reach the prize.
    function openRegistration(address contest) external {
        require(msg.sender == _config.organiser, "organiser only");
        require(isContest[contest], "unknown contest");
        uint256 prize = Contest(payable(contest)).prize();
        require(liquidity() >= liquidityNeeded(Contest(payable(contest)).stake()), "pool too small");
        require(pot() >= prize, "prize not collected");
        Contest(payable(contest)).openRegistration{value: prize}();
        emit RegistrationOpened(contest, prize);
    }
}
