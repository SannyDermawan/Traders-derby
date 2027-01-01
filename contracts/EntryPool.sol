// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ISemaphore} from "@semaphore-protocol/contracts/interfaces/ISemaphore.sol";
import {IMembership} from "./Interfaces.sol";
import {Contest} from "./Contest.sol";

/// @title EntryPool
/// @notice Breaks the link between the wallet that pays and the wallet that trades.
///         Every player pays the same amount here with a commitment. After entry closes, each player
///         proves "I am one of the people who paid" without saying which, and the pool funds a
///         contest wallet for that proof.
/// @dev All proofs must use the final list of players (one root) and one tree depth, so a proof
///      says nothing about when its owner paid. `semaphore` is an interface and can be replaced.
contract EntryPool {
    struct Opening {
        address key;
        bytes32 name;
        ISemaphore.SemaphoreProof proof;
    }

    struct Entry {
        address payer; // where a refund goes
        bool refunded;
        uint256 commitment;
    }

    IMembership public immutable semaphore;
    address public immutable gasFund;
    uint256 public immutable treeDepth;

    mapping(address => uint256) private _groupPlusOne;
    mapping(address => Entry[]) private _entries;
    /// BNB held for each contest. One contest can never touch another's deposits.
    mapping(address => uint256) public held;

    event Deposited(address indexed contest, address indexed payer, uint256 commitment);
    event Refunded(address indexed contest, address indexed payer, uint256 amount);
    event Reclaimed(address indexed contest, address indexed to, uint256 amount);

    constructor(IMembership semaphore_, address gasFund_, uint256 treeDepth_) {
        semaphore = semaphore_;
        gasFund = gasFund_;
        treeDepth = treeDepth_;
    }

    function groupOf(address contest) public view returns (uint256) {
        uint256 g = _groupPlusOne[contest];
        require(g != 0, "no deposits yet");
        return g - 1;
    }

    function entries(address contest) external view returns (Entry[] memory) {
        return _entries[contest];
    }

    function deposit(Contest contest, uint256 commitment) external payable {
        _deposit(contest, commitment, msg.sender);
    }

    /// Lets the payout pool enter a player straight from their private balance.
    function depositFor(Contest contest, uint256 commitment, address refundTo) external payable {
        _deposit(contest, commitment, refundTo);
    }

    function _deposit(Contest contest, uint256 commitment, address payer) private {
        address c = address(contest);
        require(msg.value == contest.stake() + contest.fee(), "deposit must be exact");
        require(payer != address(0), "payer");
        if (_groupPlusOne[c] == 0) _groupPlusOne[c] = semaphore.createGroup() + 1;
        held[c] += msg.value;
        _entries[c].push(Entry(payer, false, commitment));
        semaphore.addMember(groupOf(c), commitment); // rejects a repeated commitment
        contest.register(); // rejects a closed contest
        emit Deposited(c, payer, commitment);
    }

    /// Opens contest wallets. The caller sends everyone's proofs together in random order.
    function openAccounts(Contest contest, Opening[] calldata list) external {
        address c = address(contest);
        uint256 stake = contest.stake();
        uint256 fee = contest.fee();
        for (uint256 i; i < list.length; i++) {
            Opening calldata o = list[i];
            _prove(contest, o.proof, openMessage(c, o.key, o.name));
            held[c] -= stake + fee;
            contest.openAccount{value: stake}(o.key, o.name);
        }
        _pay(gasFund, fee * list.length);
    }

    /// Not enough players: deposit and fee go back to the wallet that paid. Anyone can trigger it.
    /// @dev A payer that rejects BNB is skipped, so it cannot block the others.
    function refund(Contest contest, uint256[] calldata indexes) external {
        address c = address(contest);
        require(contest.refunding(), "not cancelled");
        uint256 amount = contest.stake() + contest.fee();
        for (uint256 i; i < indexes.length; i++) {
            Entry storage e = _entries[c][indexes[i]];
            if (e.refunded) continue;
            e.refunded = true;
            held[c] -= amount;
            (bool ok,) = e.payer.call{value: amount}("");
            if (ok) {
                emit Refunded(c, e.payer, amount);
            } else {
                e.refunded = false;
                held[c] += amount;
            }
        }
    }

    /// For a player who paid but never opened a wallet. Uses the same one-time proof as opening,
    /// so it works once, and only if no wallet was opened with it.
    function reclaim(Contest contest, address to, ISemaphore.SemaphoreProof calldata proof) external {
        address c = address(contest);
        require(contest.tradingEndsAt() != 0, "opening not finished");
        _prove(contest, proof, reclaimMessage(c, to));
        uint256 amount = contest.stake() + contest.fee();
        held[c] -= amount;
        _pay(to, amount);
        emit Reclaimed(c, to, amount);
    }

    function _prove(Contest contest, ISemaphore.SemaphoreProof calldata p, uint256 message) private {
        uint256 group = groupOf(address(contest));
        require(p.message == message, "proof is for something else");
        require(p.scope == uint256(uint160(address(contest))), "proof is for another contest");
        require(p.merkleTreeDepth == treeDepth, "tree depth");
        require(p.merkleTreeRoot == semaphore.getMerkleTreeRoot(group), "not the final player list");
        semaphore.validateProof(group, p); // rejects a bad proof and a second use
    }

    function openMessage(address contest, address key, bytes32 name) public pure returns (uint256) {
        return uint256(keccak256(abi.encode("open", contest, key, name)));
    }

    function reclaimMessage(address contest, address to) public pure returns (uint256) {
        return uint256(keccak256(abi.encode("reclaim", contest, to)));
    }

    function _pay(address to, uint256 amount) private {
        if (amount == 0) return;
        (bool ok,) = to.call{value: amount}("");
        require(ok, "payment failed");
    }
}
