// Developer tool. Builds the local world once and records its transactions in lib/chain/seed.json.gz.
// `npm run dev` replays them in seconds, so a judge does not wait for 200+ proofs.
// The recording holds only what a public chain would show: sender, target, data, value, time.
import fs from 'node:fs';
import zlib from 'node:zlib';
import { parseTransaction, parseEther, recoverTransactionAddress } from 'viem';
import { context } from '../../lib/chain/context.js';
import { startLocalChain } from '../../lib/chain/local.js';
import { LOCAL_ACCOUNT, LOCAL_SECRET } from '../../lib/chain/localKey.js';
import { LOCAL } from '../../lib/presets.js';
import { buildCoin, buildContracts, recoverPool, runCup } from '../../lib/setup.js';

import { startProvers } from '../../lib/provers.js';

startProvers();
const t0 = Date.now();
const log = (m) => console.log(((Date.now() - t0) / 1000).toFixed(1).padStart(6) + 's', m);
const chain = await startLocalChain({ interval: 0 });
const txs = [];
const provider = {
  request: async ({ method, params }) => {
    const r = await chain.provider.request({ method, params });
    if (method === 'eth_sendRawTransaction') {
      const tx = parseTransaction(params[0]);
      txs.push({ hash: r, from: await recoverTransactionAddress({ serializedTransaction: params[0] }), to: tx.to, data: tx.data, value: (tx.value ?? 0n).toString(), gas: tx.gas.toString() });
    }
    return r;
  },
};
await chain.fund(LOCAL_ACCOUNT.address, parseEther('100000'));
const ctx = context({ provider, account: LOCAL_ACCOUNT });
const step = (_, fn) => fn();
const addresses = await buildContracts(ctx, LOCAL, { step, log });
const coins = {};
for (const k of ['TOAST', 'KITE', 'MOCHI']) coins[k] = await buildCoin(ctx, LOCAL, addresses, k, { step, log });
const dep = { mode: 'local', chainId: 97, addresses, coins, coupons: LOCAL.coupons, terms: LOCAL.terms, cup: LOCAL.cup, market: LOCAL.market };
const cup = await runCup(ctx, dep, LOCAL_SECRET, { step, log, skip: chain.skip });
await recoverPool(ctx, addresses, coins.TOAST);
for (const x of txs) {
  const rc = await chain.request('eth_getTransactionReceipt', [x.hash]);
  const b = await chain.request('eth_getBlockByNumber', [rc.blockNumber, false]);
  x.time = Number(b.timestamp);
  x.block = Number(rc.blockNumber);
  x.ok = rc.status === '0x1';
}
txs.sort((a, b) => a.block - b.block);
log(`${txs.length} transactions, ${txs.filter((x) => !x.ok).length} failed, gas ${ctx.gasUsed}`);
fs.writeFileSync(new URL('../../lib/chain/seed.json.gz', import.meta.url), zlib.gzipSync(JSON.stringify({ dep: { ...dep, toast: cup }, txs: txs.map(({ block, ok, ...x }) => x) }), { level: 9 }));
log('winner ' + cup.players[cup.winner].name + ' ' + cup.players[cup.winner].score + '%');
console.log(cup.players.map((p) => p.score).sort((a, b) => b - a).join(' '));
process.exit(0);
