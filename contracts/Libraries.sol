// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

// Third-party contracts we deploy as they are, compiled from their npm packages.
import {Semaphore} from "@semaphore-protocol/contracts/Semaphore.sol";
import {SemaphoreVerifier} from "@semaphore-protocol/contracts/base/SemaphoreVerifier.sol";
import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";
