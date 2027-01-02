// Node only. Proofs wait for each other: snarkjs already uses every core, and one at a time is the fastest we measured.
import { proveWitness, useProver } from './privacy.js';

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
