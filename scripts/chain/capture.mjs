// Developer tool. Records the public contracts our local chain needs, straight from BSC testnet.
// It runs one full scenario on a read-only fork and keeps exactly the code and storage that were read.
// Nothing is sent to BSC testnet. Output: lib/chain/fixture.json.gz
import fs from 'node:fs';
import http from 'node:http';
import zlib from 'node:zlib';
import { parseEther } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { context } from '../../lib/chain/context.js';
import { startLocalChain } from '../../lib/chain/local.js';
import { abi, buyCoin, copyOpenFour, launchCoin, PANCAKE_ROUTER, SOURCE, WBNB } from '../../lib/openfour.js';
import { C, deployDerby, vaultConfig } from '../../lib/derby.js';

const UP = process.env.RPC_URL || 'https://bsc-testnet.publicnode.com';
const up = async (body) => (await fetch(UP, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json();
const head = Number((await up({ jsonrpc: '2.0', id: 1, method: 'eth_blockNumber', params: [] })).result) - 20;

const accounts = {};
const at = (a) => (accounts[a.toLowerCase()] ??= { storage: {} });
const note = ({ method, params: p }, result) => {
  if (method === 'eth_getCode' && result !== '0x') at(p[0]).code = result;
  if (method === 'eth_getBalance' && BigInt(result)) at(p[0]).balance = result;
  if (method === 'eth_getStorageAt' && BigInt(result)) at(p[0]).storage['0x' + BigInt(p[1]).toString(16)] = result;
};
const rec = http.createServer(async (req, res) => {
  let b = '';
  for await (const c of req) b += c;
  const q = JSON.parse(b);
  let r;
  for (let i = 0; i < 4; i++) {
    try { r = await up(q); break; } catch { await new Promise((f) => setTimeout(f, 500)); }
  }
  const qs = [q].flat(), rs = [r].flat();
  for (const x of qs) { const y = rs.find((z) => z.id === x.id); if (y?.result !== undefined) note(x, y.result); }
  res.end(JSON.stringify(r));
});
await new Promise((f) => rec.listen(0, '127.0.0.1', f));

const chain = await startLocalChain({ forkUrl: `http://127.0.0.1:${rec.address().port}`, forkBlock: head, interval: 0 });
const me = privateKeyToAccount(generatePrivateKey());
await chain.fund(me.address, parseEther('100'));
const ctx = context({ provider: chain.provider, account: me });
const t = Date.now();
const openfour = await copyOpenFour(ctx);
console.log('OpenFour copy', ctx.txs, 'txs, gas', ctx.gasUsed);
const g1 = ctx.gasUsed;
const derby = await deployDerby(ctx, { big: parseEther('0.01'), small: parseEther('0.001') });
console.log('Derby contracts gas', ctx.gasUsed - g1);
const coin = await launchCoin(ctx, { ...openfour, template: derby.vaultTemplate, config: vaultConfig(ctx, derby, openfour, 200), name: 'Kite', symbol: 'KITE', raise: '1' });
console.log('coin', coin);
await buyCoin(ctx, { ...openfour, token: coin.token, amount: parseEther('0.3') });
const T = { address: coin.token, abi: abi.token };
await ctx.send(T, 'dispatchTax');
console.log('pot from tax', await ctx.pub.getBalance({ address: coin.vault }), 'liquidity', await ctx.read(C('DerbyVault', coin.vault), 'liquidity'));
const bal = await ctx.read(T, 'balanceOf', [me.address]);
await ctx.send(T, 'approve', [openfour.core, bal]);
await ctx.send({ address: openfour.core, abi: abi.core }, 'sell', [coin.token, bal / 2n, 1n, 0n, '0x']);
await buyCoin(ctx, { ...openfour, token: coin.token, amount: parseEther('1.2') });
console.log('migrated', await ctx.read(C('DerbyVault', coin.vault), 'migrated'), 'liquidity', await ctx.read(C('DerbyVault', coin.vault), 'liquidity'));
const { parseAbi } = await import('viem');
const R = { address: PANCAKE_ROUTER, abi: parseAbi(['function swapExactTokensForTokensSupportingFeeOnTransferTokens(uint256,uint256,address[],address,uint256)', 'function getAmountsOut(uint256,address[]) view returns (uint256[])']) };
await ctx.send({ address: WBNB, abi: abi.wbnb }, 'deposit', [], { value: parseEther('0.1') });
await ctx.send({ address: WBNB, abi: abi.wbnb }, 'approve', [PANCAKE_ROUTER, parseEther('1')]);
await ctx.send(R, 'swapExactTokensForTokensSupportingFeeOnTransferTokens', [parseEther('0.1'), 0n, [WBNB, coin.token], me.address, 9999999999n]);
await ctx.send(T, 'approve', [PANCAKE_ROUTER, bal]);
await ctx.send(R, 'swapExactTokensForTokensSupportingFeeOnTransferTokens', [bal / 10n, 0n, [coin.token, WBNB], me.address, 9999999999n]);
await ctx.send(T, 'dispatchTax').catch((e) => console.log('dispatch after migration:', e.message.slice(0, 80)));
for (const a of Object.values(SOURCE)) at(a).keep = 1;
// keep contracts only; drop ordinary wallets and the block producer
for (const [a, v] of Object.entries(accounts)) { delete v.keep; if (!v.code) delete accounts[a]; else delete v.balance; }
// PoseidonT3 (the hash library Semaphore links to) is not touched by the scenario above.
const POSEIDON = '0x3333333c0a88f9be4fd23ed0536f9b6c427e3b93';
accounts[POSEIDON] = { code: (await up({ jsonrpc: '2.0', id: 1, method: 'eth_getCode', params: [POSEIDON, 'latest'] })).result, storage: {} };
const out = { note: 'Public contracts read from BSC testnet for local use', block: head, rpc: UP, accounts };
fs.writeFileSync(new URL('../../lib/chain/fixture.json.gz', import.meta.url), zlib.gzipSync(JSON.stringify(out), { level: 9 }));
console.log(Object.keys(accounts).length, 'contracts,', Object.values(accounts).reduce((s, v) => s + Object.keys(v.storage).length, 0), 'slots, block', head, ((Date.now() - t) / 1000).toFixed(1) + 's');
process.exit(0);
