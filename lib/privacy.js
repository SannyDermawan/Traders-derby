// Semaphore v4 membership proofs, used the same way in the browser and in Node.
import { Group } from '@semaphore-protocol/group';
import { Identity } from '@semaphore-protocol/identity';
import { groth16 } from 'snarkjs';
import { keccak256, numberToHex } from 'viem';
import { TREE_DEPTH } from './constants.js';

// The proving files are served by this site and shipped in the repo. Nothing is downloaded from a third party.
const inBrowser = typeof window !== 'undefined' || typeof WorkerGlobalScope !== 'undefined';
let files;
export const loadArtifacts = () =>
  (files ??= (async () => {
    const names = ['semaphore-16.wasm', 'semaphore-16.zkey'];
    const read = inBrowser
      ? async (n) => {
          const r = await fetch('/zk/' + n);
          if (!r.ok) throw new Error('Could not load the proof files');
          return new Uint8Array(await r.arrayBuffer());
        }
      : async (n) => {
          const fs = await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ 'node:fs/promises');
          return new Uint8Array(await fs.readFile((process.env.DERBY_ROOT || process.cwd()) + '/public/zk/' + n));
        };
    const [wasm, zkey] = await Promise.all(names.map(read));
    return { wasm: { type: 'mem', data: wasm }, zkey: { type: 'mem', data: zkey } };
  })().catch((e) => {
    files = undefined;
    throw e;
  }));

export const identityFrom = (secretHex) => new Identity(secretHex);
export const commitmentOf = (identity) => BigInt(identity.commitment);
export const groupOf = (members) => new Group(members);
const field = (x) => (BigInt(keccak256(numberToHex(x, { size: 32 }))) >> 8n).toString(); // same as Semaphore.sol _hash

/** What the circuit needs. Safe to hand to a worker on the same machine, never to send anywhere: it holds a secret. */
export function witnessFor({ identity, members, message, scope }) {
  const group = members instanceof Group ? members : groupOf(members);
  const at = group.indexOf(BigInt(identity.commitment));
  if (at < 0) throw new Error('This commitment is not on the list');
  const m = group.generateMerkleProof(at);
  const siblings = m.siblings.map(String);
  while (siblings.length < TREE_DEPTH) siblings.push('0');
  return {
    input: { secret: String(identity.secretScalar), merkleProofLength: m.siblings.length, merkleProofIndex: m.index, merkleProofSiblings: siblings, scope: field(BigInt(scope)), message: field(BigInt(message)) },
    root: BigInt(m.root),
    message: BigInt(message),
    scope: BigInt(scope),
  };
}

export async function proveWitness({ input, root, message, scope }, { singleThread = false } = {}) {
  const { wasm, zkey } = await loadArtifacts();
  const { proof: p, publicSignals } = await groth16.fullProve(input, wasm, zkey, undefined, undefined, { singleThread });
  const points = [p.pi_a[0], p.pi_a[1], p.pi_b[0][1], p.pi_b[0][0], p.pi_b[1][1], p.pi_b[1][0], p.pi_c[0], p.pi_c[1]].map(BigInt);
  return { merkleTreeDepth: BigInt(TREE_DEPTH), merkleTreeRoot: root, nullifier: BigInt(publicSignals[1]), message, scope, points };
}

// Node replaces this with a small worker pool (lib/provers.js). The browser does the same with Web Workers.
let runner = proveWitness;
export const useProver = (fn) => { runner = fn; };

/** Proves `identity` is in `members` and binds the proof to `message`. */
export const prove = (x) => runner(witnessFor(x));
