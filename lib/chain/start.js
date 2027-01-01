// Starts the local world for `npm run dev` and the tests: replays the recorded setup, then opens
// fresh contests with live clocks.
import fs from 'node:fs';
import zlib from 'node:zlib';
import { parseEther } from 'viem';
import { LOCAL } from '../presets.js';
import { Service } from '../service.js';
import { context } from './context.js';
import { openContests } from './contests.js';
import { startLocalChain } from './local.js';
import { LOCAL_ACCOUNT, LOCAL_SECRET } from './localKey.js';

export async function startWorld({ log = () => {}, contests = true } = {}) {
  const seed = JSON.parse(zlib.gunzipSync(fs.readFileSync(new URL('./seed.json.gz', import.meta.url))));
  const chain = await startLocalChain({ interval: 0, startAt: new Date((seed.txs[0].time - 3600) * 1000) });
  await chain.fund(LOCAL_ACCOUNT.address, parseEther('100000'));
  const hex = (n) => '0x' + BigInt(n).toString(16);
  for (const from of new Set(seed.txs.map((t) => t.from))) await chain.request('hardhat_impersonateAccount', [from]);
  // Replayed at the recorded times, because signed orders in the recording carry deadlines.
  // Only after that does the clock jump to now.
  let last = 0;
  for (const t of seed.txs) {
    const time = Math.max(last, t.time);
    await chain.request('evm_setNextBlockTimestamp', [hex(time)]);
    last = time;
    await chain.request('eth_sendTransaction', [{ from: t.from, to: t.to, data: t.data, value: hex(t.value), gas: hex(t.gas), gasPrice: hex(100_000_000) }]);
  }
  for (const from of new Set(seed.txs.map((t) => t.from))) await chain.request('hardhat_stopImpersonatingAccount', [from]);
  await chain.request('evm_setNextBlockTimestamp', [hex(Math.max(last + 1, Math.floor(Date.now() / 1000)))]);
  await chain.request('evm_mine');
  log(`local chain ready (${seed.txs.length} recorded transactions replayed)`);

  const dep = { ...seed.dep, toast: seed.dep.toast, demoFund: LOCAL.demoFund, simulate: LOCAL.simulate };
  const ctx = context({ provider: chain.provider, account: LOCAL_ACCOUNT });
  if (contests) {
    await openContests(new Service({ ctx, dep, secret: LOCAL_SECRET }), LOCAL.readyRounds, { log });
  }
  await chain.request('evm_setIntervalMining', [1000]);
  return { chain, dep, ctx, secret: LOCAL_SECRET };
}
