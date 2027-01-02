// The relayer inside the web server. Created on the first request and reused while the process lives.
import { createHash, randomBytes } from 'node:crypto';
import { getAddress, isAddress, isHex, parseEther } from 'viem';
import { context, GAS_PRICE, reasonOf } from './chain/context.js';
import { LOCAL_ACCOUNT, LOCAL_SECRET } from './chain/localKey.js';
import { openContests } from './chain/contests.js';
import { STAGE } from './constants.js';
import { deployment, RPC } from './deployment.js';
import { C } from './derby.js';
import { washTrade } from './setup.js';
import { startProvers } from './provers.js';
import { Service, UserError } from './service.js';
import { parseKey } from './testnetKey.js';

const KEY = Symbol.for('derby.server');
export function service() {
  if (globalThis[KEY]) return globalThis[KEY];
  const dep = deployment();
  if (dep.mode === 'simulation') return null;
  const local = dep.mode === 'local';
  const { account, secret } = local ? { account: LOCAL_ACCOUNT, secret: LOCAL_SECRET } : process.env.TESTNET_DEPLOYER_KEY ? parseKey(process.env.TESTNET_DEPLOYER_KEY) : {};
  if (!account) return null;
  startProvers();
  const ctx = context({ account, rpcUrl: local ? dep.rpcUrl : RPC });
  return (globalThis[KEY] = new Service({ ctx, dep, secret }));
}

// ── limits ────────────────────────────────────────────────────────────────
// Kept in memory with a one-way hash of the address the request came from. Never written anywhere.
const salt = randomBytes(16);
const seen = (globalThis[Symbol.for('derby.limits')] ??= new Map());
export function limit(req, what, max, minutes) {
  if (deployment().mode === 'local') return;
  const who = createHash('sha256').update(salt).update(req.headers.get('x-forwarded-for')?.split(',')[0] ?? '').digest('base64').slice(0, 12);
  const k = what + who;
  const now = Date.now();
  const list = (seen.get(k) ?? []).filter((t) => now - t < minutes * 60_000);
  if (list.length >= max) throw new UserError('That’s a lot of requests. Wait a few minutes and try again.');
  list.push(now);
  seen.set(k, list);
  if (seen.size > 5000) seen.clear();
}

// ── input checks ──────────────────────────────────────────────────────────
const bad = () => { throw new UserError('The request was not valid.'); };
const addr = (x) => (isAddress(x ?? '', { strict: false }) ? getAddress(x) : bad());
const big = (x) => (typeof x === 'bigint' && x >= 0n && x < 2n ** 256n ? x : bad());
const hex = (x, n) => (isHex(x) && (!n || x.length === 2 + n * 2) ? x : bad());
const list = (x, max, f) => (Array.isArray(x) && x.length <= max ? x.map(f) : bad());
const proof = (p) => ({ merkleTreeDepth: big(p?.merkleTreeDepth), merkleTreeRoot: big(p.merkleTreeRoot), nullifier: big(p.nullifier), message: big(p.message), scope: big(p.scope), points: Array.isArray(p.points) && p.points.length === 8 ? p.points.map(big) : bad() });
const sig = (x) => hex(x, 65);
const bot = (s, i) => (Number.isInteger(i) && i >= 0 && i < s.dep.terms.practice.maxPlayers - 1 ? i : bad());

async function ours(s, contest) {
  const c = addr(contest);
  const vault = await s.ctx.read(C('Contest', c), 'vault').catch(bad);
  if (!Object.values(s.dep.coins).some((x) => x.vault.toLowerCase() === vault.toLowerCase())) bad();
  if (!(await s.ctx.read(C('DerbyVault', vault), 'isContest', [c]))) bad();
  return c;
}
const LOW = parseEther('0.02');
const coinOf = (s, name) => (Object.hasOwn(s.dep.coins, name) ? s.dep.coins[name] : bad());

export const operations = {
  async status(s) {
    const balance = await s.balance();
    return { ok: balance > LOW / 10n, low: balance < LOW, mode: s.dep.mode };
  },
  async fund(s, b, req) {
    const to = addr(b.address);
    const amount = BigInt(s.dep.demoFund);
    if ((await s.ctx.pub.getBalance({ address: to })) >= amount / 2n) return { hash: null };
    limit(req, 'fund', 4, 60);
    if ((await s.balance()) < amount + LOW / 4n && s.dep.mode !== 'local') throw Object.assign(new UserError('Our test BNB has run out for now.'), { code: 'empty' });
    return { hash: (await s.ctx.raw({ to, value: amount, gas: 21_000n, label: 'demo wallet' })).transactionHash };
  },
  async seat(s, _, req) {
    limit(req, 'seat', 12, 60);
    const seat = await s.seat();
    return seat;
  },
  /** One bot's proof for the round this visitor is about to fill. The page asks for all of them side by side. */
  async warm(s, b, req) {
    limit(req, 'warm', 200, 60);
    return { opening: await s.warm(await ours(s, b.contest), big(b.commitment), bot(s, b.bot)) };
  },
  /** One bot's withdrawal, sealed, to be mixed with the visitor's. */
  async mix(s, b, req) {
    limit(req, 'mix', 200, 60);
    return { redemption: await s.mixer(await ours(s, b.contest), bot(s, b.bot)) };
  },
  async open(s, b) {
    const contest = await ours(s, b.contest);
    const one = (o) => ({ key: addr(o?.key), name: hex(o?.name, 32), proof: proof(o?.proof) });
    return { hashes: await s.open(contest, [one(b.opening)], list(b.bots ?? [], 11, one)) };
  },
  async trade(s, b) {
    const o = b.order;
    if (!Array.isArray(o) || o.length !== 5) bad();
    return s.trade(addr(b.account), [Boolean(o[0]), big(o[1]), big(o[2]), big(o[3]), sig(o[4])], { keepGoing: Boolean(b.keepGoing) });
  },
  tick: async (s, b) => s.tick(await ours(s, b.contest)),
  finish: async (s, b) => ({ hash: await s.finish(await ours(s, b.contest)) }),
  async cashout(s, b) {
    const contest = await ours(s, b.contest);
    const g = b.args;
    if (!Array.isArray(g) || g.length !== 5) bad();
    return { hashes: await s.cashOut(contest, [{ account: addr(b.account), args: [list(g[0], 800, big), list(g[1], 100, big), big(g[2]), big(g[3]), sig(g[4])] }], { proveBots: false }) };
  },
  async pay(s, b) {
    const contest = await ours(s, b.contest);
    const r = list(b.redemptions, 120, (x) => ({ big: Boolean(x?.big), to: addr(x?.to), proof: proof(x.proof) }));
    if (!r.length) bad();
    const hashes = await s.pay(contest, r, { fast: Boolean(b.fast), seconds: 8, mixers: list(b.mixers ?? [], 11, (x) => (typeof x === 'string' && x.length < 8000 ? x : bad())) });
    return { hashes };
  },

  // Our own test coin only. Real coins are launched and filled by their creators.
  async simulate(s, b, req) {
    if (b.coin !== 'MOCHI') bad();
    limit(req, 'simulate', 8, 60);
    const { token } = coinOf(s, b.coin);
    const { volume, size } = s.dep.simulate;
    const a = s.dep.addresses;
    for (let left = BigInt(volume); left > 0n; left -= 2n * BigInt(size)) await washTrade(s.ctx, a, token, BigInt(size));
    const { buyCoin } = await import('./openfour.js');
    await buyCoin(s.ctx, { ...a, token, amount: BigInt(volume) / 50n });
    return { ok: true };
  },
  async addprize(s, b, req) {
    if (b.coin !== 'MOCHI') bad();
    limit(req, 'addprize', 2, 60);
    const amount = big(b.amount);
    if (amount > BigInt(s.dep.terms.weekend.prize)) throw new UserError('That is more than this test server can add. Lower the prize a little.');
    return { hash: (await s.ctx.raw({ to: coinOf(s, b.coin).vault, value: amount, label: 'prize' })).transactionHash };
  },
  async create(s, b, req) {
    if (b.coin !== 'MOCHI') bad();
    limit(req, 'create', 4, 60);
    const { vault } = coinOf(s, b.coin);
    const base = s.dep.terms.weekend;
    const days = Number(b.days);
    const prize = big(b.prize), stake = big(b.stake);
    if (!(days >= 1 && days <= 3) || prize === 0n || stake === 0n || stake % BigInt(s.dep.coupons.small) !== 0n) throw new UserError('Choose 1 to 3 days, and a starting amount in steps of ' + Number(s.dep.coupons.small) / 1e18 + ' BNB.');
    const open = (await s.latest(vault, 10)).find((r) => r.stage === STAGE.REGISTRATION);
    if (open) throw new UserError('This coin already has an open contest.');
    const contest = await s.createContest(vault, { ...base, fee: BigInt(base.fee), stake, prize, tradingSeconds: days * 86_400 });
    const r = await s.openRegistration(vault, contest);
    return { contest, hash: r.transactionHash };
  },
  /** Called by a daily timer and now and then by visitors. Moves long contests to their next stage. */
  async keep(s) {
    return { did: await keep(s) };
  },
};

let stocking = null;
/** Makes sure the next visitor finds a round waiting. */
export function keepStocked(s) {
  return (stocking ??= (async () => {
    try {
      const ready = (await s.latest(s.dep.coins.KITE.vault, 12)).filter((r) => s.isReady(r)).length;
      if (ready < 2) await s.preparePractice();
    } catch (e) {
      console.warn('could not prepare a round:', reasonOf(e).slice(0, 160));
    } finally {
      stocking = null;
    }
  })());
}

let lastKeep = 0;
export async function keep(s) {
  if (Date.now() - lastKeep < 20_000) return [];
  lastKeep = Date.now();
  const did = [];
  const act = async (name, fn) => {
    try {
      await fn();
      did.push(name);
    } catch (e) {
      console.warn(`keep ${name}:`, reasonOf(e).slice(0, 160));
    }
  };
  let sprintOpen = false;
  for (const { vault } of [s.dep.coins.KITE, s.dep.coins.MOCHI]) {
    const max = s.dep.terms.practice.maxPlayers;
    for (const r of (await s.latest(vault, 80)).filter((x) => x.maxPlayers !== max)) {
      const c = C('Contest', r.contest);
      if (r.stage === STAGE.REGISTRATION && r.registrationEndsAt > r.time && vault === s.dep.coins.KITE.vault) sprintOpen = true;
      if (r.stage === STAGE.REGISTRATION && r.registrationEndsAt <= r.time) await act('close entry', () => s.ctx.send(c, 'closeRegistration'));
      else if (r.stage === STAGE.OPENING) {
        const half = r.openingEndsAt - r.time < 6n * 3600n;
        if (half) await act('open bot wallets', () => s.open(r.contest, []));
        if (r.openingEndsAt <= r.time) await act('start trading', () => s.ctx.send(c, 'startTrading'));
      } else if (r.stage === STAGE.TRADING) await act('bots trade', () => s.tick(r.contest, { perSecond: 0.002 }));
      else if (r.stage === STAGE.ENDED) await act('write scores', () => s.finish(r.contest));
      else if (r.stage === STAGE.REFUNDING) {
        const due = (await s.entries(r.contest)).map((e, i) => [e, i]).filter(([e]) => !e.refunded).map(([, i]) => BigInt(i));
        if (due.length) await act('refund', () => s.ctx.send(s.entry, 'refund', [r.contest, due.slice(0, 50)]));
      }
    }
  }
  if (!sprintOpen) await act('open the next contest', () => s.newSprint());
  return did;
}
export { GAS_PRICE, openContests, UserError };
