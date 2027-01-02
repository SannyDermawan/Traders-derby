// The relayer: pays gas, seats players, runs our labelled bots, delivers signed orders.
// It keeps no database. Bot keys come from the server secret, everything else is read from the chain,
// so it can run in short-lived serverless functions.
//
// It can never trade or move a player's money: it only ever receives finished proofs and signatures.
// It does see when requests arrive and where payouts go. That limit is written in the README and on the site.
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { concatHex, encodeFunctionData, formatEther, getAddress, hexToBytes, keccak256, maxUint256, numberToHex, parseAbi, stringToHex } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { context } from './chain/context.js';
import { BOTS, marketPath } from './game.js';
import { GAS_TRADES, HARD_TRADES, STAGE } from './constants.js';
import { C } from './derby.js';
import { abi as four, WBNB } from './openfour.js';
import { decode, encode } from './json.js';
import { accountAddress, couponsFor, openMessage, packName, playerFrom, signCashOut, signTrade, unpackName } from './player.js';
import { commitmentOf, groupOf, prove } from './privacy.js';

export const shuffle = (a, rnd = Math.random) => {
  const x = [...a];
  for (let i = x.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [x[i], x[j]] = [x[j], x[i]];
  }
  return x;
};
export const wait = (ms) => new Promise((f) => setTimeout(f, ms));
export class UserError extends Error {}

export class Service {
  /** @param dep the deployment record (addresses and amounts), see lib/deployment.js */
  constructor({ ctx, dep, secret }) {
    Object.assign(this, { ctx, dep, secret });
    const a = dep.addresses;
    this.entry = C('EntryPool', a.entryPool);
    this.payout = C('PayoutPool', a.payoutPool);
    this.batcher = C('Batcher', a.batcher);
    this.lens = C('Lens', a.lens);
  }
  derive(...parts) {
    return keccak256(concatHex([this.secret, ...parts.map((p) => (typeof p === 'number' ? numberToHex(p, { size: 4 }) : stringToHex(String(p))))]));
  }
  // Bots pay from fixed test wallets and get a fresh contest key every round, like a player would.
  botWallet(i) {
    return privateKeyToAccount(this.derive('bot wallet', i));
  }
  bot(contest, i) {
    return playerFrom(this.derive('bot', contest.toLowerCase(), i));
  }
  botName(i) {
    const [name, character] = BOTS[i % BOTS.length];
    return packName({ name: i < BOTS.length ? name : name.slice(0, 11) + (1 + Math.floor(i / BOTS.length)), character, bot: true });
  }
  contest(address) {
    return C('Contest', address);
  }
  round(contest) {
    return this.ctx.call(this.lens, 'round', [contest]);
  }
  latest(vault, n) {
    return this.ctx.call(this.lens, 'latest', [vault, BigInt(n)]);
  }
  async entries(contest) {
    return this.ctx.read(this.entry, 'entries', [contest]);
  }

  // ── creating rounds ─────────────────────────────────────────────────────
  async createContest(vault, t) {
    const v = C('DerbyVault', vault);
    await this.ctx.send(v, 'createContest', [t]);
    const n = await this.ctx.read(v, 'contestCount');
    // Our key is the only organiser and sends one transaction at a time, so the newest one is ours.
    return this.ctx.read(v, 'contests', [n - 1n]);
  }
  async openRegistration(vault, contest) {
    return this.ctx.send(C('DerbyVault', vault), 'openRegistration', [contest]);
  }

  /** Sends test BNB to wallets that are running low. */
  async topUp(wallets, each) {
    const balances = await Promise.all(wallets.map((address) => this.ctx.pub.getBalance({ address })));
    const low = wallets.filter((_, i) => balances[i] < each);
    if (!low.length) return 0;
    const amount = (each * 11n) / 10n;
    await this.ctx.send(this.batcher, 'share', [low], { value: amount * BigInt(low.length) });
    return low.length;
  }

  /** Pays deposits from several test wallets. Each wallet sends its own transaction, as real players do. */
  async depositAll(contest, { wallets, players, value }) {
    const gas = 700_000n;
    await this.topUp(wallets.map((w) => w.address), value + gas * this.ctx.gasPrice);
    return Promise.all(
      wallets.map(async (w, i) => {
        const c = context({ client: this.ctx.pub, account: w, gasPrice: this.ctx.gasPrice, provider: this.ctx.provider, rpcUrl: this.ctx.rpcUrl });
        const r = await c.send(this.entry, 'deposit', [contest, commitmentOf(players[i].entry())], { value, gas });
        this.ctx.gasUsed += c.gasUsed;
        return r.transactionHash;
      }),
    );
  }

  /** Opens the next KITE Sprint. Our 11 labelled bots enter first, so one visitor is enough for it to run. */
  async newSprint() {
    const t = this.dep.terms.sprint;
    const coin = this.dep.coins.KITE;
    const terms = { ...t, stake: BigInt(t.stake), fee: BigInt(t.fee), prize: BigInt(t.prize) };
    const pot = await this.ctx.read(C('DerbyVault', coin.vault), 'pot');
    if (pot < terms.prize) terms.prize = (pot * 8n) / 10n; // promise only what is already there
    await this.fillPool(coin.vault, coin, t.stake);
    const contest = await this.createContest(coin.vault, terms);
    await this.openRegistration(coin.vault, contest);
    await this.enterBots(contest, t);
    return contest;
  }
  async enterBots(contest, t) {
    const idx = BOTS.map((_, i) => i);
    await this.depositAll(contest, { wallets: idx.map((i) => this.botWallet(i)), players: idx.map((i) => this.bot(contest, i)), value: BigInt(t.stake) + BigInt(t.fee) });
  }

  /** One after the other: two at once would count the same money in the bots' wallets twice. */
  preparePractice() {
    const next = (this.preparing ?? Promise.resolve()).catch(() => {}).then(() => this.#preparePractice());
    this.preparing = next;
    return next;
  }
  async #preparePractice() {
    const d = this.dep;
    const t = d.terms.practice;
    const vault = d.coins.KITE.vault;
    await this.fillPool(vault, d.coins.KITE, t.stake);
    const contest = await this.createContest(vault, { ...t, stake: BigInt(t.stake), fee: BigInt(t.fee), prize: BigInt(t.prize) });
    await this.openRegistration(vault, contest);
    await this.enterBots(contest, t);
    return contest;
  }
  isReady(r) {
    return r.stage === STAGE.REGISTRATION && r.maxPlayers === this.dep.terms.practice.maxPlayers && r.players === r.maxPlayers - 1 && r.registrationEndsAt > r.time + 120n;
  }
  /** A round with 11 bots in and one seat left. Prepares one if none is waiting. */
  async seat() {
    const ready = (await this.latest(this.dep.coins.KITE.vault, 12)).filter((r) => this.isReady(r));
    // Two visitors at the same moment get different rounds. A seat is held for a minute, in memory only.
    const held = (this.held ??= new Map());
    for (const [c, until] of held) if (until < Date.now()) held.delete(c);
    const free = ready.filter((r) => !held.has(r.contest));
    const from = free.length ? free : ready.length >= 4 ? ready : [];
    if (from.length) {
      const { contest } = from[Math.floor(Math.random() * from.length)];
      held.set(contest, Date.now() + 60_000);
      return { contest, left: Math.max(0, free.length - 1) };
    }
    const contest = await this.preparePractice();
    held.set(contest, Date.now() + 60_000);
    return { contest, left: 0 };
  }

  // ── opening contest wallets ─────────────────────────────────────────────
  /**
   * The proof of one of our bots for one exact player list. In a practice round the visitor is the last
   * to pay, so the list is known the moment they have a key. The page asks for all 11 then, each in its
   * own request, so that several server instances can work at once. It hands them back with the
   * visitor's own proof. They hold no secret: the contract publishes each of them a moment later.
   */
  botOpening(contest, members, i) {
    const group = groupOf(members);
    const key = contest.toLowerCase() + group.root + ':' + i;
    const memo = (this.memo ??= new Map());
    if (!memo.has(key)) {
      const p = openingFor({ contest, player: this.bot(contest, i), name: this.botName(i), members: group });
      p.catch(() => memo.delete(key));
      memo.set(key, p);
      if (memo.size > 300) memo.delete(memo.keys().next().value);
    }
    return memo.get(key);
  }
  async warm(contest, commitment, i) {
    const members = (await this.entries(contest)).map((e) => e.commitment);
    if (!members.includes(commitment)) members.push(commitment);
    if (!members.includes(commitmentOf(this.bot(contest, i).entry()))) return null;
    return this.botOpening(contest, members, i);
  }

  /** Adds our bots' proofs to the player's, shuffles them, and opens every wallet in one go. */
  async open(contest, openings = [], ready = []) {
    const r = await this.round(contest);
    if (r.stage !== STAGE.OPENING) throw new UserError('This contest is not opening wallets right now.');
    const members = (await this.entries(contest)).map((e) => e.commitment); // the final list, the same for every proof
    const root = BigInt(groupOf(members).root);
    const opened = new Set(r.list.map((p) => p.key.toLowerCase()));
    const mine = await Promise.all(
      members.map((_, i) => i).filter((i) => members.includes(commitmentOf(this.bot(contest, i).entry()))).map((i) => {
        const key = this.bot(contest, i).key.toLowerCase();
        if (opened.has(key)) return null;
        // Use the proof the page brought back if it is for this bot and this list. Otherwise make it here.
        const had = ready.find((o) => o.key.toLowerCase() === key && o.name === this.botName(i) && o.proof.merkleTreeRoot === root);
        return had ?? this.botOpening(contest, members, i);
      }),
    );
    const all = shuffle([...openings, ...mine.filter(Boolean)]);
    return this.sendOpenings(contest, all, r.list.length + all.length === r.players);
  }
  async sendOpenings(contest, all, start) {
    const hashes = [];
    const per = 16; // stays under the 16.7M gas limit of one transaction
    for (let i = 0; i < all.length; i += per) {
      const calls = [{ to: this.entry.address, mayFail: false, data: encodeFunctionData({ abi: this.entry.abi, functionName: 'openAccounts', args: [contest, all.slice(i, i + per)] }) }];
      if (start && i + per >= all.length) calls.push({ to: contest, mayFail: false, data: encodeFunctionData({ abi: this.contest(contest).abi, functionName: 'startTrading' }) });
      hashes.push((await this.ctx.send(this.batcher, 'run', [calls])).transactionHash);
    }
    return hashes;
  }

  // ── trading ─────────────────────────────────────────────────────────────
  async accountInfo(account) {
    const a = C('ContestAccount', getAddress(account));
    const [contest, nonce] = await Promise.all([this.ctx.read(a, 'contest'), this.ctx.read(a, 'nonce')]);
    // Only wallets that one of our contests created. Otherwise we would pay gas for a stranger's contract.
    const vault = await this.ctx.read(this.contest(contest), 'vault');
    const known = Object.values(this.dep.coins).some((c) => c.vault.toLowerCase() === vault.toLowerCase());
    if (!known || !(await this.ctx.read(C('DerbyVault', vault), 'isContest', [contest])) || !(await this.ctx.read(this.contest(contest), 'isAccount', [a.address])))
      throw new UserError('That is not a Traders Derby contest wallet.');
    return { a, contest, nonce };
  }
  async trade(account, order, { keepGoing = false } = {}) {
    const { a, nonce } = await this.accountInfo(account);
    if (nonce >= BigInt(HARD_TRADES)) throw new UserError(`This wallet reached the limit of ${HARD_TRADES} trades we can pay for.`);
    if (nonce >= BigInt(GAS_TRADES) && !keepGoing) return { needsOk: true, covered: GAS_TRADES };
    const r = await this.ctx.send(a, 'trade', order);
    return { hash: r.transactionHash };
  }
  async botOrder(contest, p, i, { isBuy, share, time }) {
    const amount = ((isBuy ? p.cash : p.coins) * BigInt(Math.round(share * 1000))) / 1000n;
    if (amount === 0n) return null;
    return this.signedTrade(this.bot(contest, i), p, { isBuy, amount, time });
  }
  async signedTrade(player, p, { isBuy, amount, time }) {
    const args = await signTrade(player, p.account, { nonce: p.nonce, isBuy, amount, minOut: 0n, deadline: time + 600n });
    return { to: p.account, mayFail: true, data: encodeFunctionData({ abi: C('ContestAccount', p.account).abi, functionName: 'trade', args }) };
  }
  botIndex(contest, r) {
    const m = new Map();
    for (let i = 0; i < r.players; i++) m.set(this.bot(contest, i).key.toLowerCase(), i);
    return r.list.map((p) => m.get(p.key.toLowerCase()));
  }
  /** Lets bots trade at a steady pace. Safe to call often: the pace is read from the chain. */
  async tick(contest, { perSecond = 0.45, most = 3, market = this.dep.market?.practice } = {}) {
    const r = await this.round(contest);
    if (r.stage !== STAGE.TRADING) return { traded: 0, stage: r.stage };
    const idx = this.botIndex(contest, r);
    const bots = r.list.map((p, k) => ({ p, i: idx[k] })).filter((x) => x.i !== undefined);
    const elapsed = Number(BigInt(r.tradingSeconds) - (r.tradingEndsAt - r.time));
    const due = Math.floor(elapsed * perSecond) + 2 - bots.reduce((s, x) => s + Number(x.p.nonce), 0);
    const pick = shuffle(bots).slice(0, Math.max(0, Math.min(due, most)));
    const calls = (
      await Promise.all(
        pick.map(({ p, i }) => {
          const holds = p.coins > 0n && p.value > 0n ? Number(((p.value - p.cash) * 1000n) / p.value) / 1000 : 0;
          const isBuy = Math.random() < (holds < 0.15 ? 0.95 : holds > 0.8 ? 0.15 : 0.5);
          return this.botOrder(contest, p, i, { isBuy, share: 0.3 + Math.random() * 0.6, time: r.time });
        }),
      )
    ).filter(Boolean);
    // The market bot only joins one-minute practice rounds.
    const wave = market && r.tradingSeconds <= 300 ? this.market(contest, r, { amplitude: market }).catch(() => null) : null;
    if (calls.length) await this.ctx.send(this.batcher, 'run', [calls]);
    return { traded: calls.length, market: await wave, stage: r.stage };
  }

  /**
   * The market bot. A test coin has no outside traders, and a flat price makes a dull round, so our
   * server buys and sells along a smooth curve that starts and ends at the usual pool size.
   * It is not a contestant and has no score. Only used on our test coins, labelled in the app.
   */
  async market(contest, r, { amplitude }) {
    const T = r.tradingSeconds;
    const t = Number(BigInt(T) - (r.tradingEndsAt - r.time));
    const h = BigInt(contest);
    const coinSpec = Object.values(this.dep.coins).find((c) => c.vault.toLowerCase() === r.vault.toLowerCase());
    const target = Number(coinSpec.pool) + Number(amplitude) * marketPath(t / T, h);
    const delta = target - Number(r.liquidity);
    const least = Number(amplitude) * 0.12;
    if (Math.abs(delta) < least) return null;
    const coin = { address: r.token, abi: four.token };
    const core = { address: this.dep.addresses.core, abi: four.core };
    if (delta > 0) {
      const amount = BigInt(Math.round(Math.min(delta, Number(amplitude) * 0.8)));
      await this.holdWbnb(amount, BigInt(amplitude));
      await this.ctx.send(core, 'buyByBudget', [r.token, amount, 0n, 0n, '0x']);
      return { isBuy: true, bnb: amount };
    }
    const have = await this.ctx.read(coin, 'balanceOf', [this.ctx.address]);
    const bnb = BigInt(Math.round(Math.min(-delta, Number(amplitude) * 0.8)));
    const want = (bnb * 10n ** 18n) / r.price;
    const amount = want < (have * 9n) / 10n ? want : (have * 9n) / 10n;
    if (amount === 0n) return null;
    await this.ensureApproval(r.token, core.address);
    await this.ctx.send(core, 'sell', [r.token, amount, 1n, 1n, '0x']);
    return { isBuy: false, bnb };
  }
  async ensureApproval(token, spender) {
    const abi = parseAbi(['function allowance(address,address) view returns (uint256)', 'function approve(address,uint256) returns (bool)']);
    if ((await this.ctx.read({ address: token, abi }, 'allowance', [this.ctx.address, spender])) < 2n ** 128n) await this.ctx.send({ address: token, abi }, 'approve', [spender, maxUint256]);
  }
  async holdWbnb(amount, refill) {
    const w = { address: WBNB, abi: four.wbnb };
    if ((await this.ctx.read(w, 'balanceOf', [this.ctx.address])) < amount) await this.ctx.send(w, 'deposit', [], { value: refill });
    await this.ensureApproval(WBNB, this.dep.addresses.core);
  }
  /** The pool must be deep enough before a round can open. Tops it up if trading left it short. */
  async fillPool(vault, spec, stake) {
    const v = C('DerbyVault', vault);
    const [has, needs] = await Promise.all([this.ctx.read(v, 'liquidity'), this.ctx.read(v, 'liquidityNeeded', [BigInt(stake)])]);
    if (has >= needs) return;
    const amount = ((BigInt(spec.pool) > needs ? BigInt(spec.pool) : needs) - has) * 103n / 100n;
    await this.holdWbnb(amount, amount);
    await this.ctx.send({ address: this.dep.addresses.core, abi: four.core }, 'buyByBudget', [spec.token, amount, 0n, 0n, '0x']);
  }

  async finish(contest) {
    const c = this.contest(contest);
    const stage = await this.ctx.read(c, 'stage');
    if (stage === STAGE.SCORED) return null;
    if (stage !== STAGE.ENDED) throw new UserError('The round is still running.');
    try {
      return (await this.ctx.send(c, 'snapshot')).transactionHash;
    } catch (e) {
      if ((await this.ctx.read(c, 'stage')) === STAGE.SCORED) return null; // someone else was faster
      throw e;
    }
  }

  // ── paying out ──────────────────────────────────────────────────────────
  sizes() {
    return { BIG: BigInt(this.dep.coupons.big), SMALL: BigInt(this.dep.coupons.small) };
  }
  async cashOutCall(player, p, total, time, keepSmall = 0) {
    const { big, small } = couponsFor(player, { total, keepSmall, ...this.sizes() });
    const args = await signCashOut(player, p.account, { nonce: p.nonce, big, small, minOut: 0n, deadline: time + 3600n });
    return { to: p.account, mayFail: true, data: encodeFunctionData({ abi: C('ContestAccount', p.account).abi, functionName: 'cashOut', args }) };
  }
  /** Cashes out the player and every bot together, in random order, then checkpoints the coupon list once. */
  async cashOut(contest, orders = [], { proveBots = true } = {}) {
    const r = await this.round(contest);
    if (r.stage !== STAGE.SCORED) throw new UserError('Scores are not final yet.');
    const idx = this.botIndex(contest, r);
    const won = new Set(r.winners.map((x) => x.toLowerCase()));
    const calls = [];
    for (const { account, args } of orders) {
      const p = r.list.find((x) => x.account.toLowerCase() === account.toLowerCase());
      if (!p) throw new UserError('That wallet is not in this contest.');
      if (!p.cashedOut) calls.push({ to: p.account, mayFail: false, data: encodeFunctionData({ abi: C('ContestAccount', p.account).abi, functionName: 'cashOut', args }) });
    }
    await Promise.all(
      r.list.map(async (p, k) => {
        if (idx[k] === undefined || p.cashedOut) return;
        calls.push(await this.cashOutCall(this.bot(contest, idx[k]), p, p.value + (won.has(p.account.toLowerCase()) ? r.prizeEach : 0n), r.time));
      }),
    );
    const hashes = await this.sendCashOuts(shuffle(calls));
    if (proveBots) this.botRedemptions(contest);
    return hashes;
  }
  async sendCashOuts(all) {
    // Sent one after the other without waiting for each to land. The checkpoint has the last number, so it
    // always comes last. Its gas is fixed, because an estimate would not see the new coupons yet.
    const sent = [];
    for (let i = 0; i < all.length; i += 5) sent.push(this.ctx.send(this.batcher, 'run', [all.slice(i, i + 5)]));
    sent.push(this.ctx.send(this.payout, 'checkpoint', [], { gas: 300_000n }));
    const done = await Promise.allSettled(sent);
    const bad = done.find((x) => x.status === 'rejected');
    if (bad) throw bad.reason;
    return done.map((x) => x.value.transactionHash);
  }

  async coupons(big) {
    const group = await this.ctx.read(this.payout, big ? 'bigGroup' : 'smallGroup');
    const n = Number(await this.ctx.read(this.payout, 'couponCount', [group]));
    const parts = await Promise.all(
      Array.from({ length: Math.ceil(n / 2000) }, (_, i) => this.ctx.read(this.payout, 'coupons', [group, BigInt(i * 2000), 2000n])),
    );
    return { group, list: parts.flat() };
  }

  /** True if a coupon was already paid out. */
  async isSpent(big, nullifier) {
    const group = await this.ctx.read(this.payout, big ? 'bigGroup' : 'smallGroup');
    return this.ctx.read(this.payout, 'spent', [group, nullifier]);
  }

  /** One coupon per bot, paid to fresh wallets in the same window as the player. Starts once, right after cash-out. */
  botRedemptions(contest) {
    const memo = (this.payMemo ??= new Map());
    const key = contest.toLowerCase();
    if (!memo.has(key)) {
      const ready = [];
      const state = { ready, done: false };
      state.work = this.#proveBotRedemptions(contest, ready)
        .catch((e) => console.warn('bot withdrawals stopped:', e.message?.slice(0, 120))) // the player's money still goes out
        .finally(() => (state.done = true));
      memo.set(key, state);
      if (memo.size > 30) memo.delete(memo.keys().next().value);
    }
    return memo.get(key);
  }
  payoutWallet(contest, i) {
    return privateKeyToAccount(this.derive('bot payout', contest.toLowerCase(), i)).address;
  }
  /**
   * One coupon of one bot, for the page to bring along with the visitor's own. Null if there is none left.
   * It is sealed: whoever could read all 11 destinations would know that the one left over is the visitor's.
   */
  async mixer(contest, i) {
    const b = this.bot(contest, i);
    for (const big of [true, false]) {
      const { list } = await this.coupons(big);
      if (!list.includes(b.couponCommitment(big, 0))) continue;
      const x = await redemptionFor({ player: b, big, index: 0, members: list, to: this.payoutWallet(contest, i), pool: this.payout.address });
      return (await this.isSpent(big, x.proof.nullifier)) ? null : this.seal(contest, x);
    }
    return null;
  }
  seal(contest, x) {
    const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', hexToBytes(this.derive('seal')), iv);
    c.setAAD(Buffer.from(contest.toLowerCase()));
    return Buffer.concat([iv, c.update(encode(x).padEnd(2000), 'utf8'), c.final(), c.getAuthTag()]).toString('base64');
  }
  unseal(contest, text) {
    try {
      const b = Buffer.from(text, 'base64'), d = createDecipheriv('aes-256-gcm', hexToBytes(this.derive('seal')), b.subarray(0, 12));
      d.setAAD(Buffer.from(contest.toLowerCase()));
      d.setAuthTag(b.subarray(-16));
      return decode(Buffer.concat([d.update(b.subarray(12, -16)), d.final()]).toString('utf8').trim());
    } catch {
      return null; // not ours, or for another contest
    }
  }
  async #proveBotRedemptions(contest, ready) {
    const r = await this.round(contest);
    const idx = this.botIndex(contest, r);
    const lists = {};
    for (const big of [false, true]) {
      const { list } = await this.coupons(big);
      lists[big] = { set: new Set(list), group: groupOf(list) };
    }
    await Promise.all(
      shuffle(r.list.map((_, k) => idx[k]).filter((i) => i !== undefined)).map(async (i) => {
        const b = this.bot(contest, i);
        const big = lists.true.set.has(b.couponCommitment(true, 0));
        if (!lists[big].set.has(b.couponCommitment(big, 0))) return;
        const x = await redemptionFor({ player: b, big, index: 0, members: lists[big].group, to: this.payoutWallet(contest, i), pool: this.payout.address });
        if (!(await this.isSpent(big, x.proof.nullifier))) ready.push(x);
      }),
    );
  }

  /** Sends the player's withdrawals mixed with the bots', spread over a shared window. */
  async pay(contest, mine, { fast = false, seconds = 18, onSent, mixers = [] } = {}) {
    const hashes = [];
    const send = async (batch) => {
      const r = await this.ctx.send(this.payout, 'redeem', [shuffle(batch)]);
      hashes.push(r.transactionHash);
      onSent?.(r.transactionHash, batch.length);
    };
    if (fast) {
      for (let i = 0; i < mine.length; i += 20) await send(mine.slice(i, i + 20));
      return hashes;
    }
    // What `mixer` sealed for this contest, without repeats and without coupons that were already paid.
    const mix = [...new Map(mixers.map((x) => this.unseal(contest, x)).filter(Boolean).map((x) => [x.proof.nullifier, x])).values()];
    const spent = await Promise.all(mix.map((x) => this.isSpent(x.big, x.proof.nullifier)));
    const ready = shuffle(mix.filter((_, i) => !spent[i]));
    const bots = ready.length ? { ready } : this.botRedemptions(contest);
    const end = Date.now() + seconds * 1000;
    const queue = shuffle(mine);
    const slots = Math.max(1, Math.min(4, queue.length));
    const take = Math.ceil(queue.length / slots);
    for (let left = slots; queue.length || (bots.ready.length && Date.now() < end); left--) {
      // Random moments, but the last one always lands inside the window.
      const room = Math.max(0, end - Date.now());
      await wait((room / Math.max(1, left + 1)) * (0.4 + Math.random()));
      const mixed = [...queue.splice(0, take), ...bots.ready.splice(0, left > 1 ? 4 : 16)];
      if (mixed.length) await send(mixed);
    }
    return hashes;
  }
  balance() {
    return this.ctx.pub.getBalance({ address: this.ctx.address });
  }
}

export async function openingFor({ contest, player, name, members }) {
  const proof = await prove({ identity: player.entry(), members, message: openMessage(contest, player.key, name), scope: BigInt(contest) });
  return { key: player.key, name, proof };
}
export async function redemptionFor({ player, big, index, members, to, pool }) {
  const proof = await prove({ identity: player.coupon(big, index), members, message: BigInt(to), scope: BigInt(pool) });
  return { big, to, proof };
}
export { accountAddress, formatEther, unpackName };
