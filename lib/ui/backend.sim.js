// The fallback when there is no testnet or it is stuck: the same round, played inside this browser.
// Prices follow the same kind of curve and the same 2% cost per trade. Membership proofs are really
// made and checked here, but nothing touches a blockchain. Every screen says "Simulation".
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { STAGE } from '../constants.js';
import { BOTS, marketPath } from '../game.js';
import { accountAddress, openMessage, packName, playerFrom, seedFromSignature } from '../player.js';
import { commitmentOf, loadArtifacts, prove } from '../privacy.js';
import { adr } from './core.js';
import { Trouble } from './trouble.js';

const wei = (x) => BigInt(Math.round(x * 1e9)) * 10n ** 9n;
const num = (x) => Number(x) / 1e18;
const wait = (ms) => new Promise((f) => setTimeout(f, ms));
const now = () => Math.floor(Date.now() / 1000);
const COST = 0.98; // 1% tax and 1% launchpad fee, as on the real curve
const SMALL = 10n ** 15n, BIG = 10n ** 16n;
const fake = (n) => '0x' + n.toString(16).padStart(40, '0');

export function simBackend(info = {}) {
  const coins = { KITE: { name: 'Kite', token: fake(1), vault: fake(11) }, MOCHI: { name: 'Mochi', token: fake(2), vault: fake(12) }, TOAST: { name: 'Toast', token: fake(3), vault: fake(13) } };
  const market = { q: 8.35, t: 8.35 / 2.19e-6 };
  const sellOut = (coins) => (coins > 0 ? (market.q - (market.q * market.t) / (market.t + coins)) * COST : 0);
  const buy = (bnb) => { const k = market.q * market.t; market.q += bnb * COST; const out = market.t - k / market.q; market.t -= out; return out; };
  const sell = (c) => { const k = market.q * market.t; market.t += c; const out = market.q - k / market.t; market.q -= out; return out * COST; };

  const practice = (contest) => ({ contest, kind: 'practice', stage: STAGE.REGISTRATION, seconds: 60, endsAt: 0, list: [], members: BOTS.map((_, i) => commitmentOf(playerFrom(generatePrivateKey()).entry())), prize: SMALL });
  const rounds = new Map();
  const sprint = { ...practice(fake(0x21)), kind: 'sprint', seconds: 86_400, entryEndsAt: now() + 14 * 3600, prize: wei(0.5) };
  rounds.set(sprint.contest, sprint);
  const weekend = { contest: fake(0x22), stage: STAGE.FILLING, prize: wei(1.2), pot: 0.71, pool: 1.4, stake: BIG, days: 1 };
  const coupons = [];
  let counter = 0x100;

  const view = (s) => {
    const over = s.stage === STAGE.TRADING && Date.now() / 1000 >= s.endsAt;
    return {
      contest: s.contest, vault: coins.KITE.vault, token: coins.KITE.token, stage: over ? STAGE.ENDED : s.stage, time: now(), seconds: s.seconds, endsAt: s.endsAt, entryEndsAt: s.entryEndsAt ?? now() + 3600,
      players: s.members.length, minPlayers: 12, maxPlayers: s.kind === 'practice' ? 12 : 200, stake: BIG, fee: SMALL, prize: s.prize, prizeEach: s.prizeEach ?? 0n,
      pot: wei(0.1), pool: wei(2.35), poolNeeded: wei(2), price: sellOut(1), winners: s.winners ?? [],
      list: s.list.map((p) => ({ ...p, cash: wei(p.c), coins: wei(p.k), value: s.final ? p.value : wei(p.c + sellOut(p.k)), nonce: BigInt(p.trades) })),
    };
  };
  const bot = (s, p) => {
    const holds = (sellOut(p.k) || 0) / (p.c + sellOut(p.k));
    const isBuy = Math.random() < (holds < 0.15 ? 0.95 : holds > 0.8 ? 0.15 : 0.5);
    const share = 0.3 + Math.random() * 0.6;
    if (isBuy && p.c > 1e-6) { const x = p.c * share; p.c -= x; p.k += buy(x); } else if (p.k > 0) { const x = p.k * share; p.k -= x; p.c += sell(x); } else return;
    p.trades++;
  };

  const b = {
    mode: 'simulation', real: false, BIG, SMALL, STAGE, coins, explorer: null, poolAddress: fake(4), payoutAddress: fake(5),
    warmUp: () => loadArtifacts().catch(() => {}),
    status: async () => ({ ok: true }),
    async demoWallet(saved) {
      await wait(350);
      const privateKey = saved ?? generatePrivateKey();
      const account = privateKeyToAccount(privateKey);
      return { demo: true, name: 'Demo wallet', address: account.address, privateKey, sign: (message) => account.signMessage({ message }) };
    },
    ownWallet: async (provider, name, address) => ({ name, address, demo: false, sim: true }),
    async playerKey(wallet, contest) {
      return b.playerFromSeed(wallet.sign ? seedFromSignature(await wallet.sign('Traders Derby simulation ' + contest)) : generatePrivateKey(), contest);
    },
    playerFromSeed(seed, contest) {
      const player = playerFrom(seed);
      return { ...player, contest, accountAddress: accountAddress({ contest, accountImpl: fake(0xacc), key: player.key }) };
    },
    async round(contest) {
      const s = rounds.get(contest);
      if (!s) throw new Trouble('That round is gone. Start a new one.');
      return view(s);
    },
    async latest(symbol) {
      if (symbol === 'MOCHI') return [{ ...view({ ...sprint, list: [] }), contest: weekend.contest, stage: weekend.stage, prize: weekend.prize, stake: weekend.stake, pot: wei(weekend.pot), pool: wei(weekend.pool), poolNeeded: weekend.stake * 200n, seconds: weekend.days * 86_400, minPlayers: 12, maxPlayers: 200 }];
      return [...rounds.values()].map(view);
    },
    async seat() {
      const s = practice(fake(counter++));
      rounds.set(s.contest, s);
      return s.contest;
    },
    joined: async (contest, player) => rounds.get(contest)?.members.includes(commitmentOf(player.entry())) ?? false,
    warm() {},
    prepare() {},
    mixWith() {},
    async deposit(contest, wallet, player) {
      await wait(900);
      const s = rounds.get(contest);
      s.members.push(commitmentOf(player.entry()));
      if (s.kind === 'practice') s.stage = STAGE.OPENING;
      return null;
    },
    async openWallet(contest, player, { name, character }) {
      const s = rounds.get(contest);
      const packed = packName({ name, character });
      await prove({ identity: player.entry(), members: s.members, message: openMessage(contest, player.key, packed), scope: BigInt(contest) });
      const all = BOTS.map(([n, c], i) => ({ name: n, character: c, bot: true, account: adr(300 + i + (Number(BigInt(contest)) % 1000) * 20) }));
      all.push({ name, character, bot: false, account: player.accountAddress });
      s.list = all.sort(() => Math.random() - 0.5).map((p) => ({ ...p, c: 0.01, k: 0, trades: 0, cashedOut: false }));
      s.stage = STAGE.TRADING;
      s.endsAt = Math.ceil(Date.now() / 1000) + s.seconds;
      s.shape = BigInt(Math.floor(Math.random() * 1e15)) * 7919n + BigInt(Date.now()) ** 3n;
      return {};
    },
    async trade(player, r, mine, { isBuy, share }) {
      await wait(180);
      const s = rounds.get(r.contest);
      if (Date.now() / 1000 >= s.endsAt) throw new Trouble('Time’s up. Trading has closed.');
      const p = s.list.find((x) => x.account === mine.account);
      if (isBuy) { const x = p.c * share; p.c -= x; p.k += buy(x); p.trades++; return { amount: wei(x) }; }
      const x = p.k * share;
      p.k -= x;
      p.c += sell(x);
      p.trades++;
      return { amount: wei(x) };
    },
    async tick(contest) {
      const s = rounds.get(contest);
      if (s.stage !== STAGE.TRADING || Date.now() / 1000 >= s.endsAt) return;
      const bots = s.list.filter((p) => p.bot);
      const at = s.seconds - (s.endsAt - Date.now() / 1000);
      for (let due = Math.floor(at * 0.45) + 2 - bots.reduce((n, p) => n + p.trades, 0), i = 0; i < Math.min(due, 3); i++) bot(s, bots[Math.floor(Math.random() * bots.length)]);
      const gap = 8.35 + 0.7 * marketPath(at / s.seconds, s.shape) - market.q;
      if (Math.abs(gap) > 0.06) gap > 0 ? buy(Math.min(gap, 0.5)) : sell((-Math.max(gap, -0.5) * market.t) / market.q);
    },
    async finish(contest) {
      const s = rounds.get(contest);
      await wait(300);
      if (s.final) return {};
      for (const p of s.list) { p.value = wei(p.c + sellOut(p.k)); p.score = p.value - BIG; }
      const best = s.list.reduce((m, p) => (p.score > m ? p.score : m), -BIG);
      s.winners = s.list.filter((p) => p.score === best).map((p) => p.account.toLowerCase());
      s.prizeEach = s.prize / BigInt(s.winners.length);
      s.final = true;
      s.stage = STAGE.SCORED;
      return {};
    },
    async cashOut(player, r, mine) {
      await wait(700);
      const p = rounds.get(r.contest).list.find((x) => x.account === mine.account);
      if (p.cashedOut) return {};
      p.cashedOut = true;
      const total = mine.value + (r.winners.includes(mine.account.toLowerCase()) ? r.prizeEach : 0n);
      const big = total / BIG, small = (total % BIG) / SMALL;
      for (let i = 0; i < big; i++) coupons.push({ big: true, index: i, player });
      for (let i = 0; i < small; i++) coupons.push({ big: false, index: i, player });
      return {};
    },
    unspent: async () => [...coupons],
    async send(list, to, { onProgress = () => {}, fast }) {
      const decoys = BOTS.map(() => commitmentOf(playerFrom(generatePrivateKey()).entry()));
      for (const [i, c] of list.entries()) {
        await prove({ identity: c.player.coupon(c.big, c.index), members: [...decoys, c.player.couponCommitment(c.big, c.index)], message: BigInt(to), scope: 1n });
        coupons.splice(coupons.indexOf(c), 1);
        onProgress(i + 1, list.length);
      }
      if (!fast) await wait(3000);
      return [];
    },
    async simulateTrades() { await wait(500); weekend.pot += 0.1; weekend.pool += 0.2; },
    async addPrize(_, amount) { await wait(500); weekend.pot += num(amount); },
    async create(_, { prize, stake, days }) { await wait(600); Object.assign(weekend, { prize, stake, days, stage: STAGE.REGISTRATION }); weekend.pot = Math.max(0, weekend.pot - num(prize)); return {}; },
    lookup: async (address) => {
      const r = await fetch('/api/coin?address=' + address).catch(() => null);
      if (!r?.ok) throw new Trouble('Four.meme isn’t answering right now. Try again in a minute.');
      return r.json();
    },
  };
  return b;
}
