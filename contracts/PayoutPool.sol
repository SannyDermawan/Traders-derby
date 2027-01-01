// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ISemaphore} from "@semaphore-protocol/contracts/interfaces/ISemaphore.sol";
import {IMembership} from "./Interfaces.sol";
import {Contest} from "./Contest.sol";
import {EntryPool} from "./EntryPool.sol";

/// @title PayoutPool
/// @notice Where contest wallets pay out. Money goes in as coupons of two fixed sizes and comes out
///         to any address with a proof that says "one of these coupons is mine", never which one.
/// @dev Proofs must use a checkpointed root. A contest's coupons go in together and are followed by
///      one checkpoint, so withdrawals do not reveal which wallet cashed out first.
contract PayoutPool {
    struct Redemption {
        bool big;
        address payable to;
        ISemaphore.SemaphoreProof proof;
    }

    uint256 private constant FOREVER = 3650 days;

    IMembership public immutable semaphore;
    EntryPool public immutable entryPool;
    address public immutable gasFund;
    uint256 public immutable BIG;
    uint256 public immutable SMALL;
    uint256 public immutable treeDepth;
    uint256 public immutable bigGroup;
    uint256 public immutable smallGroup;

    /// group => root => usable
    mapping(uint256 => mapping(uint256 => bool)) public checkpointed;
    /// group => coupons in order. Kept in storage so a browser can rebuild the list without log queries.
    mapping(uint256 => uint256[]) private _coupons;
    /// group => proof number => already paid. Lets a browser see which of its coupons are left.
    mapping(uint256 => mapping(uint256 => bool)) public spent;
    uint256 public totalIn;
    uint256 public totalOut;

    event Put(address indexed from, uint256[] big, uint256[] small, uint256 dust);
    event Checkpoint(uint256 bigRoot, uint256 smallRoot);
    event Redeemed(address indexed to, uint256 amount, uint256 nullifier);

    constructor(IMembership s, EntryPool e, address gasFund_, uint256 big, uint256 small, uint256 treeDepth_) {
        require(small > 0 && big % small == 0 && big > small, "sizes");
        semaphore = s;
        entryPool = e;
        gasFund = gasFund_;
        BIG = big;
        SMALL = small;
        treeDepth = treeDepth_;
        bigGroup = s.createGroup(address(this), FOREVER);
        smallGroup = s.createGroup(address(this), FOREVER);
    }

    /// The remainder must be smaller than the smallest coupon. It pays for gas.
    function put(uint256[] calldata big, uint256[] calldata small) external payable {
        uint256 coupons = big.length * BIG + small.length * SMALL;
        require(msg.value >= coupons && msg.value - coupons < SMALL, "amount does not match coupons");
        uint256 dust = msg.value - coupons;
        totalIn += coupons;
        _add(bigGroup, big);
        _add(smallGroup, small);
        emit Put(msg.sender, big, small, dust);
        _pay(gasFund, dust);
    }

    function _add(uint256 group, uint256[] calldata list) private {
        if (list.length == 0) return;
        semaphore.addMembers(group, list); // rejects a repeated coupon
        for (uint256 i; i < list.length; i++) _coupons[group].push(list[i]);
    }

    function couponCount(uint256 group) external view returns (uint256) {
        return _coupons[group].length;
    }

    function coupons(uint256 group, uint256 from, uint256 count) external view returns (uint256[] memory out) {
        uint256 n = _coupons[group].length;
        if (from >= n) return out;
        if (count > n - from) count = n - from;
        out = new uint256[](count);
        for (uint256 i; i < count; i++) out[i] = _coupons[group][from + i];
    }

    /// Makes the current coupon lists usable for proofs. Anyone can call it.
    function checkpoint() external {
        uint256 b = semaphore.getMerkleTreeRoot(bigGroup);
        uint256 s = semaphore.getMerkleTreeRoot(smallGroup);
        checkpointed[bigGroup][b] = true;
        checkpointed[smallGroup][s] = true;
        emit Checkpoint(b, s);
    }

    /// Pays coupons out. The destination is part of each proof, so whoever delivers it cannot change it.
    function redeem(Redemption[] calldata list) external {
        for (uint256 i; i < list.length; i++) {
            Redemption calldata r = list[i];
            uint256 amount = _spend(r.big, r.proof, uint256(uint160(address(r.to))));
            emit Redeemed(r.to, amount, r.proof.nullifier);
            _pay(r.to, amount);
        }
    }

    /// Enters another contest straight from the private balance.
    function redeemIntoContest(
        Contest contest,
        uint256 commitment,
        address refundTo,
        bool[] calldata big,
        ISemaphore.SemaphoreProof[] calldata proofs
    ) external {
        uint256 message = entryMessage(address(contest), commitment, refundTo);
        uint256 sum;
        for (uint256 i; i < proofs.length; i++) {
            uint256 amount = _spend(big[i], proofs[i], message);
            emit Redeemed(address(entryPool), amount, proofs[i].nullifier);
            sum += amount;
        }
        entryPool.depositFor{value: sum}(contest, commitment, refundTo);
    }

    function entryMessage(address contest, uint256 commitment, address refundTo) public pure returns (uint256) {
        return uint256(keccak256(abi.encode("enter", contest, commitment, refundTo)));
    }

    function _spend(bool big, ISemaphore.SemaphoreProof calldata p, uint256 message) private returns (uint256 amount) {
        uint256 group = big ? bigGroup : smallGroup;
        require(p.message == message, "proof is for another address");
        require(p.scope == uint256(uint160(address(this))), "proof is for another pool");
        require(p.merkleTreeDepth == treeDepth, "tree depth");
        require(checkpointed[group][p.merkleTreeRoot], "list not checkpointed");
        semaphore.validateProof(group, p); // rejects a bad proof and a second use
        spent[group][p.nullifier] = true;
        amount = big ? BIG : SMALL;
        totalOut += amount;
    }

    function _pay(address to, uint256 amount) private {
        if (amount == 0) return;
        (bool ok,) = to.call{value: amount}("");
        require(ok, "payment failed");
    }
}
