// Node only. Proofs wait for each other: snarkjs already uses every core, and one at a time is the fastest we measured.
import { randomBytes } from 'node:crypto';
import { availableParallelism } from 'node:os';
import { commitmentOf, groupOf, identityFrom, prove, proveWitness, useProver } from './privacy.js';

const KEY = Symbol.for('derby.provers');
export function startProvers() {
  let last = Promise.resolve();
  globalThis[KEY] ??= (x) => {
    const p = last.then(() => proveWitness(x));
    last = p.catch(() => {});
    return p;
  };
  useProver(globalThis[KEY]);
}

const began = Date.now();
export async function speed() {
  startProvers();
  const me = identityFrom('0x' + randomBytes(32).toString('hex'));
  const t = Date.now();
  await prove({ identity: me, members: groupOf([commitmentOf(me)]), message: 1n, scope: 1n });
  return { proofMs: Date.now() - t, serverUpMs: t - began, cores: availableParallelism() };
}
