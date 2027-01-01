// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @title Batcher
/// @notice Lets the relayer deliver several signed orders in one transaction. It holds no money and
///         has no rights anywhere: every order it delivers is checked by the contract that receives it.
contract Batcher {
    struct Call {
        address to;
        bool mayFail;
        bytes data;
    }

    event Failed(uint256 index, bytes reason);

    function run(Call[] calldata calls) external {
        for (uint256 i; i < calls.length; i++) {
            (bool ok, bytes memory ret) = calls[i].to.call(calls[i].data);
            if (ok) continue;
            if (calls[i].mayFail) {
                emit Failed(i, ret);
                continue;
            }
            assembly {
                revert(add(ret, 32), mload(ret))
            }
        }
    }

    /// Hands out test BNB in equal amounts, used to fund our own test players.
    function share(address[] calldata to) external payable {
        uint256 each = msg.value / to.length;
        for (uint256 i; i < to.length; i++) {
            (bool ok,) = to[i].call{value: i == to.length - 1 ? address(this).balance : each}("");
            require(ok, "send failed");
        }
    }
}
