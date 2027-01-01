// A small world for contract tests: everything deployed fresh, clocks under our control.
import { parseEther } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { context, reasonOf } from '../lib/chain/context.js';
import { startLocalChain } from '../lib/chain/local.js';
import { C } from '../lib/derby.js';
import { couponsFor, packName, playerFrom, signCashOut, signTrade } from '../lib/player.js';
import { LOCAL } from '../lib/presets.js';
import { groupOf } from '../lib/privacy.js';
import { openingFor, Service, shuffle } from '../lib/service.js';
import { startProvers } from '../lib/provers.js';
import { buildCoin, buildContracts } from '../lib/setup.js';

startProvers();
export const E = parseEther;
const step = (_, fn) => fn();
export const TERMS = { stake: E('0.01'), fee: E('0.001'), prize: E('0.02'), registrationSeconds: 1000, openingSeconds: 1000, tradingSeconds: 600, minPlayers: 12, maxPlayers: 12 };

export async function world({ coin = {} } = {}) {
  const chain = await startLocalChain({ interval: 0 });
  const wallet = async (eth = '10') => {
    const account = privateKeyToAccount(generatePrivateKey());
    await chain.fund(account.address, E(eth));
    return context({ provider: chain.provider, account });
  };
  const ctx = await wallet('100000');
  const preset = { ...LOCAL, coins: { KITE: { name: 'Kite', pool: E('2.3').toString(), pot: E('0.02').toString(), wash: E('1').toString(), ...coin } }, coin: { ...LOCAL.coin, ...coin.curve } };
  const addresses = await buildContracts(ctx, preset, { step });
  const KITE = await buildCoin(ctx, preset, addresses, 'KITE', { step });
  const dep = { addresses, coins: { KITE }, coupons: LOCAL.coupons, terms: LOCAL.terms, cup: LOCAL.cup, market: LOCAL.market };
  const s = new Service({ ctx, dep, secret: generatePrivateKey() });
  const vault = C('DerbyVault', KITE.vault);
  const w = { chain, wallet, ctx, dep, s, vault, KITE, addresses, entry: s.entry, payout: s.payout };

  w.newContest = async (terms = {}, { open = true } = {}) => {
    const address = await s.createContest(KITE.vault, { ...TERMS, ...terms });
    if (open) await s.openRegistration(KITE.vault, address);
    return C('Contest', address);
  };
  w.newPlayers = async (n) => Promise.all(Array.from({ length: n }, async (_, i) => ({ main: await wallet('1'), player: playerFrom(generatePrivateKey()), name: packName({ name: 'P' + i }) })));
  w.pay = (contest, p, o = {}) => p.main.send(w.entry, 'deposit', [contest.address, p.player.entry().commitment], { value: TERMS.stake + TERMS.fee, ...o });
  w.openings = async (contest, ps) => {
    const members = groupOf((await s.entries(contest.address)).map((e) => e.commitment));
    return Promise.all(ps.map((p) => openingFor({ contest: contest.address, player: p.player, name: p.name, members })));
  };
  /** 12 players, deposits paid, wallets opened, trading on. */
  w.running = async (terms) => {
    const contest = await w.newContest(terms);
    const ps = await w.newPlayers(12);
    for (const p of ps) await w.pay(contest, p);
    await s.sendOpenings(contest.address, shuffle(await w.openings(contest, ps)), true);
    for (const p of ps) p.account = C('ContestAccount', await ctx.read(contest, 'accountOf', [p.player.key]));
    return { contest, ps };
  };
  w.now = async () => (await ctx.pub.getBlock()).timestamp;
  w.order = async (p, isBuy, amount, o = {}) =>
    signTrade(o.signer ?? p.player, o.account ?? p.account.address, { nonce: o.nonce ?? (await ctx.read(p.account, 'nonce')), isBuy, amount, minOut: o.minOut ?? 0n, deadline: o.deadline ?? (await w.now()) + 300n });
  w.trade = async (p, isBuy, amount, o) => ctx.send(p.account, 'trade', await w.order(p, isBuy, amount, o));
  w.end = async (contest) => {
    await chain.skip(700);
    await ctx.send(contest, 'snapshot');
  };
  w.cashOut = async (p, o = {}) => {
    const r = o.total ?? E('0.05');
    const { big, small } = couponsFor(p.player, { total: r, ...s.sizes() });
    const args = await signCashOut(p.player, p.account.address, { nonce: await ctx.read(p.account, 'nonce'), big, small, minOut: 0n, deadline: (await w.now()) + 300n });
    return ctx.send(p.account, 'cashOut', args);
  };
  w.bal = (address) => ctx.pub.getBalance({ address });
  return w;
}

/** Passes only if `fn` fails for the reason we expect. A network error or a typo is not a pass. */
export async function rejects(fn, reason) {
  let r;
  try {
    r = await fn();
  } catch (e) {
    const why = reasonOf(e);
    if (!reason.test(why)) throw new Error(`failed for another reason: "${why}", expected ${reason}`);
    return;
  }
  throw new Error(`was accepted, expected ${reason}`);
}
