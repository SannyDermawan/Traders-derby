// One command for everything on BSC testnet: deploy, run the 37-player TOAST Cup, prove one full
// 12-player round, open the contests, and write the public addresses to config/testnet.json.
//
//   npm run testnet            real run, needs a funded testnet wallet
//   npm run fork               only the copy of OpenFour and our contracts, then stop
//   npm run testnet:rehearse   the same steps on the local chain, no key and no network
//
// Safe to run again: finished steps are saved in config/testnet.progress.json (public data only).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatEther, parseEther } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { assertTestnet, context, reasonOf } from '../../lib/chain/context.js';
import { openContests } from '../../lib/chain/contests.js';
import { TESTNET } from '../../lib/presets.js';
import { startProvers } from '../../lib/provers.js';
import { Service } from '../../lib/service.js';
import { buildCoin, buildContracts, proofRound, recoverPool, runCup } from '../../lib/setup.js';
import { KeyError, loadKey, parseKey } from '../../lib/testnetKey.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const rehearse = process.argv.includes('--rehearse');
const checkOnly = process.argv.includes('--check');
const RPCS = (process.env.BSC_TESTNET_RPC_URL || 'https://bsc-testnet.publicnode.com').split(',');
const NEED = parseEther(TESTNET.needed);
const START = NEED * 4n; // the rehearsal starts with plenty and measures how much was really in use
const dir = rehearse ? path.join(root, '.local') : path.join(root, 'config');
const files = { progress: path.join(dir, 'testnet.progress.json'), out: path.join(dir, 'testnet.json') };
fs.mkdirSync(dir, { recursive: true });
if (rehearse && !process.argv.includes('--resume')) for (const f of Object.values(files)) fs.rmSync(f, { force: true });

const t0 = Date.now();
const log = (m) => console.log(`[${String(Math.round((Date.now() - t0) / 1000)).padStart(4)}s] ${m}`);
const summary = (m) => process.env.GITHUB_STEP_SUMMARY && fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, m + '\n');
const stop = (m) => {
  console.error('\nStopped: ' + m);
  summary(`### Stopped\n\n${m}`);
  process.exit(1);
};

let key, conn, chain;
if (rehearse) {
  const { startLocalChain } = await import('../../lib/chain/local.js');
  key = parseKey(generatePrivateKey());
  chain = await startLocalChain({ interval: 1000 });
  conn = { provider: chain.provider };
  await chain.fund(key.account.address, START);
} else {
  try {
    key = loadKey(path.join(root, '.wallet', 'deployer.json'));
  } catch (e) {
    stop(e instanceof KeyError ? e.message : 'The testnet wallet could not be read.');
  }
  conn = { rpcUrl: RPCS[0] };
}
let lowest = null;
const ctx = context({ ...conn, account: key.account });
await assertTestnet(ctx.pub).catch((e) => stop(reasonOf(e)));
const balance = await ctx.pub.getBalance({ address: ctx.address });
log(`wallet ${ctx.address} has ${formatEther(balance)} tBNB`);
if (rehearse) {
  const raw = ctx.raw;
  ctx.raw = async (x) => {
    const r = await raw(x);
    const b = await ctx.pub.getBalance({ address: ctx.address });
    if (lowest === null || b < lowest) lowest = b;
    return r;
  };
}

const saved = fs.existsSync(files.progress) ? JSON.parse(fs.readFileSync(files.progress, 'utf8')) : { wallet: ctx.address, steps: {} };
if (saved.wallet.toLowerCase() !== ctx.address.toLowerCase()) stop(`config/testnet.progress.json belongs to another wallet (${saved.wallet}). Use that wallet, or delete the file to start over.`);
const fresh = Object.keys(saved.steps).length === 0;
if (fresh && balance < NEED) stop(`This needs ${formatEther(NEED)} tBNB and the wallet has ${formatEther(balance)}. Send test BNB to ${ctx.address}, then run it again.`);
if (checkOnly) {
  log('Key and balance are fine.');
  process.exit(0);
}
const write = (f, x) => fs.writeFileSync(f, JSON.stringify(x, (_, v) => (typeof v === 'bigint' ? v.toString() : v), 1) + '\n');
const step = async (name, fn) => {
  if (name in saved.steps) return saved.steps[name];
  for (let i = 0; ; i++)
    try {
      saved.steps[name] = (await fn()) ?? true;
      break;
    } catch (e) {
      // Public RPCs drop requests. Every step checks the chain before it repeats anything.
      if (i >= 2 || !/timeout|timed out|fetch failed|429|503|502|HTTP request failed|took too long/i.test(String(e?.message))) throw e;
      log(`${name}: ${reasonOf(e).slice(0, 120)}. Trying again`);
      await new Promise((f) => setTimeout(f, 4000));
    }
  write(files.progress, saved);
  if (rehearse) log(`  after "${name}": ${formatEther(await ctx.pub.getBalance({ address: ctx.address }))} left, lowest ${formatEther(lowest ?? 0n)}`);
  return JSON.parse(JSON.stringify(saved.steps[name], (_, v) => (typeof v === 'bigint' ? v.toString() : v)));
};

startProvers();
try {
  const o = { step, log };
  const addresses = await buildContracts(ctx, TESTNET, o);
  if (process.argv.includes('--contracts-only')) {
    for (const [k, a] of Object.entries(addresses)) log(`${k.padEnd(14)} ${a}`);
    process.exit(0);
  }
  const base = { mode: 'testnet', chainId: 97, addresses, coupons: TESTNET.coupons, terms: TESTNET.terms, cup: TESTNET.cup, market: TESTNET.market, simulate: TESTNET.simulate, demoFund: TESTNET.demoFund };
  const coins = { TOAST: await buildCoin(ctx, TESTNET, addresses, 'TOAST', o) };
  const toast = await step('cup result', () => runCup(ctx, { ...base, coins }, key.secret, o));
  log(`TOAST Cup finished. Winner: ${toast.players[toast.winner].name}, ${toast.players[toast.winner].score}%`);
  await step('recover pool', async () => void (await recoverPool(ctx, addresses, coins.TOAST)));
  coins.KITE = await buildCoin(ctx, TESTNET, addresses, 'KITE', o);
  coins.MOCHI = await buildCoin(ctx, TESTNET, addresses, 'MOCHI', o);
  const dep = { ...base, coins, toast };
  const s = new Service({ ctx, dep, secret: key.secret });
  const proof = await step('proof round', () => proofRound(s, privateKeyToAccount(s.derive('visitor main')), { log }));
  log(`12-player round done: ${formatEther(BigInt(proof.received))} tBNB reached a new wallet`);
  await openContests(s, TESTNET.readyRounds, { step, log });
  write(files.out, { live: true, deployedAt: new Date().toISOString(), deployer: ctx.address, ...dep, proof });
  const left = await ctx.pub.getBalance({ address: ctx.address });
  log(`Done. ${ctx.txs} transactions, ${ctx.gasUsed} gas (${formatEther(ctx.gasUsed * ctx.gasPrice)} tBNB). Left in the wallet: ${formatEther(left)} tBNB`);
  if (rehearse) log(`Most tBNB in use at one moment: ${formatEther(START - lowest)}`);
  const link = (a, k = 'address') => `https://testnet.bscscan.com/${k}/${a}`;
  summary(
    ['### Traders Derby is live on BSC testnet', '', '| Contract | Address |', '| --- | --- |', ...Object.entries(addresses).map(([k, a]) => `| ${k} | [${a}](${link(a)}) |`),
      '', `**TOAST Cup:** 37 players, winner ${toast.players[toast.winner].name}, contest [${toast.contest}](${link(toast.contest)})`,
      '', '**One full 12-player round**', '', ...Object.entries(proof.hashes).flatMap(([k, h]) => [h].flat().map((x) => `- ${k}: [${x}](${link(x, 'tx')})`)),
      '', 'Seconds since start: ' + Object.entries(proof.seconds).map(([k, v]) => `${k} ${v}`).join(', '), '', `Gas used: ${formatEther(ctx.gasUsed * ctx.gasPrice)} tBNB`].join('\n'),
  );
  process.exit(0);
} catch (e) {
  write(files.progress, saved);
  const last = Object.keys(saved.steps).at(-1);
  stop(`${reasonOf(e)}\n\nLast finished step: ${last ?? 'none'}. Run the same command again to continue from there.`);
}
