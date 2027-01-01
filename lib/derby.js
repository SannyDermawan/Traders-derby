// Deploys the Traders Derby contracts on top of an OpenFour set.
import contracts from './contracts.json' with { type: 'json' };
import { PANCAKE_ROUTER, WBNB } from './openfour.js';

import { TREE_DEPTH } from './constants.js';

export async function deployDerby(ctx, { big, small, gasFund = ctx.address }, step = (_, fn) => fn()) {
  const put = (name, key, args) => step(name, async () => (await ctx.deploy(contracts[key], args)).address);
  const verifier = await put('verifier', 'SemaphoreVerifier', []);
  const semaphore = await put('semaphore', 'Semaphore', [verifier]);
  const entryPool = await put('entryPool', 'EntryPool', [semaphore, gasFund, BigInt(TREE_DEPTH)]);
  const payoutPool = await put('payoutPool', 'PayoutPool', [semaphore, entryPool, gasFund, big, small, BigInt(TREE_DEPTH)]);
  const contestImpl = await put('contestImpl', 'Contest', []);
  const accountImpl = await put('accountImpl', 'ContestAccount', []);
  const vaultTemplate = await put('vaultTemplate', 'DerbyVault', []);
  const batcher = await put('batcher', 'Batcher', []);
  const lens = await put('lens', 'Lens', []);
  return { lens, verifier, semaphore, entryPool, payoutPool, contestImpl, accountImpl, vaultTemplate, batcher };
}

export const vaultConfig = (ctx, derby, openfour, liquidityMultiple) => ({
  organiser: ctx.address,
  core: openfour.core,
  tools: openfour.tools,
  router: PANCAKE_ROUTER,
  wbnb: WBNB,
  contestImpl: derby.contestImpl,
  accountImpl: derby.accountImpl,
  entryPool: derby.entryPool,
  payoutPool: derby.payoutPool,
  liquidityMultiple: BigInt(liquidityMultiple),
});
export const C = (name, address) => ({ address, abi: contracts[name].abi });
