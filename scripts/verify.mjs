// Recomputes a contest's scores from the chain and compares them with what the contract wrote.
//   npm run verify -- <contest address>
// Uses the local chain if `npm run dev` is running, otherwise BSC testnet. RPC_URL overrides both.
import fs from 'node:fs';
import { formatEther, isAddress, parseEventLogs } from 'viem';
import { assertTestnet, publicClient, reasonOf } from '../lib/chain/context.js';
import { C } from '../lib/derby.js';
import { abi } from '../lib/openfour.js';
import { unpackName } from '../lib/player.js';

const address = process.argv.slice(2).find((x) => isAddress(x));
if (!address) {
  console.error('Usage: npm run verify -- <contest address>');
  process.exit(2);
}
const local = new URL('../.local/rpc.json', import.meta.url);
let rpcUrl = process.env.RPC_URL;
if (!rpcUrl && fs.existsSync(local)) {
  const { url } = JSON.parse(fs.readFileSync(local, 'utf8'));
  if (await fetch(url, { method: 'POST', body: '{"jsonrpc":"2.0","id":1,"method":"eth_chainId","params":[]}' }).then((r) => r.ok, () => false)) rpcUrl = url;
}
rpcUrl ??= 'https://bsc-testnet.publicnode.com';
const pub = publicClient({ rpcUrl });
await assertTestnet(pub);
const contest = C('Contest', address);
const read = (c, functionName, args = [], blockNumber) => pub.readContract({ address: c.address, abi: c.abi, functionName, args, ...(blockNumber ? { blockNumber } : {}) });
console.log(`Contest ${address}\nReading ${/127\.0\.0\.1/.test(rpcUrl) ? 'the local chain' : rpcUrl}\n`);
if (!(await read(contest, 'scored').catch(() => false))) {
  console.error('This contest has no final scores yet, or the address is not a contest on this network.');
  process.exit(1);
}
const [block, stake, accounts, token, vaultAddress, winners] = await Promise.all([read(contest, 'snapshotBlock'), read(contest, 'stake'), read(contest, 'accounts'), read(contest, 'token'), read(contest, 'vault'), read(contest, 'winners')]);
const config = await read(C('DerbyVault', vaultAddress), 'config');
const events = parseEventLogs({ abi: contest.abi, logs: await pub.getLogs({ address, fromBlock: block, toBlock: block }), eventName: 'Scored' });

// The market as it was in the snapshot block. Public RPCs keep old state only for a while.
const valueAt = async (a, at) => {
  const acc = C('ContestAccount', a);
  const [cash, coins] = await Promise.all([read(acc, 'cash', [], at), read(acc, 'coins', [], at)]);
  if (coins === 0n) return { cash, coins, value: cash };
  const { result } = await pub.simulateContract({ address: config.tools, abi: abi.tools, functionName: 'estimateSell', args: [token, a, coins, 0n, '0x'], blockNumber: at, account: a });
  return { cash, coins, value: cash + result.userReceives };
};
let rows = null;
let note = 'Recomputed from balances and the coin price in the snapshot block.';
for (const at of [block, block - 1n]) {
  const r = await Promise.all(accounts.map((a) => valueAt(a, at))).catch((e) => (note = reasonOf(e), null));
  if (!r) break;
  const score = await Promise.all(accounts.map((a) => read(contest, 'score', [a])));
  rows = r.map((x, i) => ({ a: accounts[i], ...x, mine: x.value - stake, theirs: score[i] }));
  if (rows.every((x) => x.mine === x.theirs)) break;
}
if (!rows) {
  note = 'This RPC no longer has the state of the snapshot block, so the coin price could not be read again. Checked the published balances, values and winner instead. Use an archive RPC in RPC_URL for the full check.';
  const score = await Promise.all(accounts.map((a) => read(contest, 'score', [a])));
  rows = accounts.map((a, i) => {
    const e = events.find((x) => x.args.account === a)?.args;
    return { a, cash: e?.cash, coins: e?.coins, value: e?.value, mine: e ? e.value - stake : null, theirs: score[i] };
  });
}
const names = await Promise.all(accounts.map((a) => read(C('ContestAccount', a), 'name').then(unpackName)));
rows.forEach((x, i) => (x.name = names[i].name + (names[i].bot ? ' (bot)' : '')));
rows.sort((a, b) => (b.mine > a.mine ? 1 : b.mine < a.mine ? -1 : 0));
let bad = 0;
for (const [i, x] of rows.entries()) {
  const ok = x.mine === x.theirs;
  if (!ok) bad++;
  console.log(`${String(i + 1).padStart(3)}  ${x.name.padEnd(20)} ${formatEther(x.mine ?? 0n).padStart(24)} BNB  ${ok ? 'matches' : 'DIFFERENT: contract says ' + formatEther(x.theirs)}`);
}
const best = rows.filter((x) => x.mine === rows[0].mine).map((x) => x.a.toLowerCase()).sort();
const same = JSON.stringify(best) === JSON.stringify(winners.map((x) => x.toLowerCase()).sort());
console.log(`\n${note}\nWinner${best.length > 1 ? 's' : ''}: ${rows.filter((x) => best.includes(x.a.toLowerCase())).map((x) => x.name).join(', ')}. ${same ? 'The contract paid the same.' : 'THE CONTRACT SAYS SOMETHING ELSE.'}`);
console.log(`${rows.length - bad} of ${rows.length} scores match.`);
process.exit(bad || !same ? 1 : 0);
