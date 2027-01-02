// Builds the whole world: our OpenFour copy, the contracts, three test coins, and the finished
// 37-player TOAST Cup. The local chain and BSC testnet run exactly this code.
import { formatEther } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { C, deployDerby, vaultConfig } from './derby.js';
import { abi, buyCoin, copyOpenFour, launchCoin, sellCoin, WBNB } from './openfour.js';
import { context } from './chain/context.js';
import { CHARACTERS, couponsFor, packName, playerFrom, signCashOut, signTrade, unpackName } from './player.js';
import { groupOf } from './privacy.js';
import { openingFor, redemptionFor, Service, shuffle, wait } from './service.js';

const CUP_NAMES = ['PixelWolf', 'MintGhost', 'LoudFern', 'SaltyMoth', 'TinyComet', 'OldRadish', 'BoldHeron', 'QuietMango', 'RustyKoi', 'DuskPanda', 'PaperCrow', 'LemonYeti', 'FoggyNewt', 'IronPlum', 'JazzyElk', 'NeonSnail', 'CopperJay', 'WildTofu', 'SlowComet', 'HazelFox', 'BraveLlama', 'CosmicPear', 'DizzyOtter', 'FrostyBee', 'GrumpyKelp', 'HappyGecko', 'InkySquid', 'JollyYak', 'KarmaToad', 'LuckyTern', 'MellowBat', 'NiftyCrab', 'OddWalnut', 'PlainZebra', 'RapidSloth', 'SilentFig', 'TealBison'];

export async function buildContracts(ctx, preset, { step, log = () => {} }) {
  const openfour = await copyOpenFour(ctx, step);
  log('OpenFour copy ready: ' + openfour.core);
  const derby = await deployDerby(ctx, { big: BigInt(preset.coupons.big), small: BigInt(preset.coupons.small) }, step);
  log('Traders Derby contracts ready');
  return { ...openfour, ...derby };
}

/** Launches one coin, fills its pool, and fills its prize pot with tax from our own trades. */
export async function buildCoin(ctx, preset, addresses, symbol, { step, log = () => {} }) {
  const spec = preset.coins[symbol];
  const coin = await step('coin ' + symbol, () =>
    launchCoin(ctx, { ...addresses, template: addresses.vaultTemplate, config: vaultConfig(ctx, addresses, addresses, preset.liquidityMultiple), name: spec.name, symbol, ...preset.coin }),
  );
  const vault = C('DerbyVault', coin.vault);
  const liquidity = () => ctx.read(vault, 'liquidity');
  const pool = BigInt(spec.pool);
  const wash = BigInt(spec.wash);
  await step('pool ' + symbol, async () => {
    for (let i = 0; i < 6 && (await liquidity()) < pool; i++) await buyCoin(ctx, { ...addresses, token: coin.token, amount: ((pool - (await liquidity())) * 104n) / 100n });
    return true;
  });
  await step('pot ' + symbol, async () => {
    for (let i = 0; i < 60 && (await ctx.read(vault, 'pot')) < BigInt(spec.pot); i++) await washTrade(ctx, addresses, coin.token, wash);
    return true;
  });
  log(`${symbol} ready: pool ${formatEther(await liquidity())} BNB, prize pot ${formatEther(await ctx.read(vault, 'pot'))} BNB`);
  return { ...coin, name: spec.name, pool: spec.pool };
}

/** Buys and sells the same amount. The 1% tax on both legs is real and lands in the prize pot. */
export async function washTrade(ctx, addresses, token, size) {
  const t = { address: token, abi: abi.token };
  const before = await ctx.read(t, 'balanceOf', [ctx.address]);
  await buyCoin(ctx, { ...addresses, token, amount: size });
  await sellCoin(ctx, { ...addresses, token, amount: (await ctx.read(t, 'balanceOf', [ctx.address])) - before });
  await ctx.send(t, 'dispatchTax').catch(() => {}); // already sent during the trade
  await unwrap(ctx);
}
async function unwrap(ctx) {
  const w = { address: WBNB, abi: abi.wbnb };
  const b = await ctx.read(w, 'balanceOf', [ctx.address]);
  if (b > 0n) await ctx.send(w, 'withdraw', [b]);
}

/** Sells our own pool position after the cup, so the same test BNB can fill the next coin. */
export async function recoverPool(ctx, addresses, coin) {
  const have = await ctx.read({ address: coin.token, abi: abi.token }, 'balanceOf', [ctx.address]);
  if (have > 10n ** 18n) await sellCoin(ctx, { ...addresses, token: coin.token, amount: have });
  await unwrap(ctx);
}

/**
 * TOAST Cup: 37 of our own test players, start to finish. Because we own all 37, the site may show
 * the answer to "Find the winner's wallet" afterwards. Every address and hash here is public data.
 */
export async function runCup(ctx, dep, secret, { step, log = () => {}, skip, names = CUP_NAMES } = {}) {
  const s = new Service({ ctx, dep, secret });
  const t = dep.terms.cup;
  const vault = dep.coins.TOAST.vault;
  const value = BigInt(t.stake) + BigInt(t.fee);
  const N = names.length;
  const all = names.map((_, i) => i);
  const contest = await step('cup contest', () => s.createContest(vault, { ...t, stake: BigInt(t.stake), fee: BigInt(t.fee), prize: BigInt(t.prize) }));
  await step('cup open', async () => (await s.openRegistration(vault, contest)).transactionHash);
  const mains = all.map((i) => privateKeyToAccount(s.derive('cup wallet', i)));
  const players = all.map((i) => playerFrom(s.derive('cup', contest.toLowerCase(), i)));
  const named = names.map((name, i) => packName({ name, character: CHARACTERS[(i * 5 + 1) % 6], bot: true }));

  const deposits = await step('cup deposits', async () => {
    const paid = new Set((await s.entries(contest)).map((e) => e.payer.toLowerCase()));
    const todo = all.filter((i) => !paid.has(mains[i].address.toLowerCase()));
    const h = await s.depositAll(contest, { wallets: todo.map((i) => mains[i]), players: todo.map((i) => players[i]), value });
    return Object.fromEntries(todo.map((i, k) => [i, h[k]]));
  });
  log(`${N} deposits are in the pool`);

  await step('cup wallets', async () => {
    const members = groupOf((await s.entries(contest)).map((e) => e.commitment));
    const opened = new Set((await s.round(contest)).list.map((p) => p.key.toLowerCase()));
    const list = await Promise.all(all.filter((i) => !opened.has(players[i].key.toLowerCase())).map((i) => openingFor({ contest, player: players[i], name: named[i], members })));
    await s.sendOpenings(contest, shuffle(list), true);
    return true;
  });
  log(`${N} contest wallets opened from ${N} proofs`);

  const byKey = new Map(players.map((p, i) => [p.key.toLowerCase(), i]));
  const curves = await step('cup trading', async () => {
    const samples = [];
    for (;;) {
      const r = await s.round(contest);
      const at = Number(r.time - (r.tradingEndsAt - BigInt(r.tradingSeconds)));
      if (r.stage >= 3) samples.push({ at: Math.min(at, r.tradingSeconds), v: Object.fromEntries(r.list.map((p) => [byKey.get(p.key.toLowerCase()), pct(p.value - r.stake, r.stake)])) });
      if (r.stage !== 3) break;
      const calls = (
        await Promise.all(
          shuffle(r.list).slice(0, 7).map(async (p) => {
            const i = byKey.get(p.key.toLowerCase());
            const isBuy = Math.random() < (at < r.tradingSeconds * 0.5 ? 0.8 : 0.4) || p.coins === 0n;
            const amount = ((isBuy ? p.cash : p.coins) * BigInt(300 + Math.floor(Math.random() * 700))) / 1000n;
            if (amount === 0n) return null;
            return s.signedTrade(players[i], p, { isBuy, amount, time: r.time });
          }),
        )
      ).filter(Boolean);
      await Promise.all([ctx.send(s.batcher, 'run', [calls]), s.market(contest, r, { amplitude: dep.market.cup })]);
      if (skip) await skip(3);
      else await wait(1500);
    }
    return samples;
  });
  await step('cup snapshot', () => s.finish(contest));

  await step('cup cash out', async () => {
    const r = await s.round(contest);
    const calls = [];
    for (const p of r.list)
      if (!p.cashedOut) {
        const won = r.winners.some((w) => w.toLowerCase() === p.account.toLowerCase());
        calls.push(await s.cashOutCall(players[byKey.get(p.key.toLowerCase())], p, p.value + (won ? r.prizeEach : 0n), r.time, 9));
      }
    await s.sendCashOuts(shuffle(calls));
    return true;
  });
  log('Scores are final, everyone cashed out into the payout pool');

  // Every main wallet receives the same small amount. The winner keeps the rest in private.
  const each = dep.cup.toMain;
  const paidTx = await step('cup payouts', async () => {
    const small = await s.coupons(false);
    const members = groupOf(small.list);
    const have = new Set(small.list);
    const jobs = [];
    for (const i of all)
      for (let k = 0; k < each; k++) if (have.has(players[i].couponCommitment(false, k))) jobs.push({ i, k });
    const sent = {};
    const queue = shuffle(jobs);
    for (let a = 0; a < queue.length; a += 30) {
      const part = queue.slice(a, a + 30);
      const made = await Promise.all(part.map(({ i, k }) => redemptionFor({ player: players[i], big: false, index: k, members, to: mains[i].address, pool: s.payout.address })));
      const used = await Promise.all(made.map((x) => s.isSpent(false, x.proof.nullifier)));
      const list = made.filter((_, n) => !used[n]);
      if (!list.length) continue;
      const h = (await ctx.send(s.payout, 'redeem', [list])).transactionHash;
      for (const { i } of part) (sent[i] ??= []).push(h);
      log(`paid ${Math.min(a + 30, queue.length)} of ${queue.length} coupons`);
    }
    return sent;
  });

  const r = await s.round(contest);
  const order = [...r.list].sort((a, b) => (b.score > a.score ? 1 : -1));
  const people = all.map((i) => {
    const p = r.list.find((x) => x.key.toLowerCase() === players[i].key.toLowerCase());
    return { name: names[i], character: unpackName(named[i]).character, main: mains[i].address, account: p.account, score: pct(p.score, r.stake), trades: Number(p.nonce) - (p.cashedOut ? 1 : 0), deposit: deposits[i] ?? null, payout: paidTx[i]?.at(-1) ?? null };
  });
  const top = order.slice(0, 5).map((p) => byKey.get(p.key.toLowerCase()));
  return {
    contest, token: r.token, seconds: r.tradingSeconds, prize: r.prize.toString(), each: (BigInt(each) * BigInt(dep.coupons.small)).toString(),
    endedAt: Number(r.tradingEndsAt), winner: byKey.get(r.winners[0].toLowerCase()) ?? top[0],
    players: people, top, curves: thin(curves).map((x) => ({ at: x.at, v: top.map((i) => x.v[i] ?? 0) })),
  };
}
const pct = (a, b) => Number((a * 100000n) / b) / 1000;
const thin = (a, n = 70) => (a.length <= n ? a : Array.from({ length: n }, (_, i) => a[Math.round((i * (a.length - 1)) / (n - 1))]));

/**
 * One practice round from start to finish with a visitor who uses only what a browser has:
 * a main wallet with test BNB, its own keys, and the relayer. Returns every hash and how long each step took.
 */
export async function proofRound(s, visitor, { log = () => {}, seconds = 15, waitFor = wait } = {}) {
  const { ctx, dep } = s;
  const t0 = Date.now();
  const at = {};
  const mark = (k) => (at[k] = Math.round((Date.now() - t0) / 100) / 10);
  const { contest } = await s.seat();
  const main = context({ client: ctx.pub, account: visitor, gasPrice: ctx.gasPrice, provider: ctx.provider, rpcUrl: ctx.rpcUrl });
  const player = playerFrom(s.derive('visitor', contest.toLowerCase()));
  const c = C('Contest', contest);
  const account = C('ContestAccount', await ctx.read(c, 'accountOf', [player.key]));
  const t = dep.terms.practice;
  const value = BigInt(t.stake) + BigInt(t.fee);
  await s.topUp([visitor.address], value + 800_000n * ctx.gasPrice);
  mark('wallet ready');
  const hashes = {};
  const commitment = BigInt(player.entry().commitment);
  const warm = Promise.all(Array.from({ length: t.maxPlayers - 1 }, (_, i) => s.warm(contest, commitment, i)));
  hashes.deposit = (await main.send(s.entry, 'deposit', [contest, commitment], { value, gas: 700_000n })).transactionHash;
  mark('deposit paid');
  const members = (await s.entries(contest)).map((e) => e.commitment);
  const name = packName({ name: 'LuckyShiba' });
  const [mine] = await Promise.all([openingFor({ contest, player, name, members }), warm]);
  hashes.open = (await s.open(contest, [mine]))[0];
  mark('12 wallets open');
  log('12 contest wallets opened in one transaction: ' + hashes.open);

  const order = async (isBuy, share) => {
    const r = await s.round(contest);
    const p = r.list.find((x) => x.account === account.address);
    const amount = ((isBuy ? p.cash : p.coins) * BigInt(share)) / 100n;
    const args = await signTrade(player, account.address, { nonce: p.nonce, isBuy, amount, minOut: 0n, deadline: r.time + 120n });
    return (await s.trade(account.address, args)).hash;
  };
  hashes.buy = await order(true, 60);
  const ends = await ctx.read(c, 'tradingEndsAt');
  let sold = false;
  for (;;) {
    const now = (await ctx.pub.getBlock()).timestamp;
    if (now >= ends) break;
    await s.tick(contest).catch((e) => log('tick: ' + e.message.slice(0, 80)));
    if (!sold && ends - now < 25n) {
      hashes.sell = await order(false, 50);
      sold = true;
    }
    await waitFor(1000);
  }
  mark('round over');
  hashes.snapshot = await s.finish(contest);
  let r = await s.round(contest);
  const p = r.list.find((x) => x.account === account.address);
  const won = r.winners.includes(account.address);
  const total = p.value + (won ? r.prizeEach : 0n);
  const { big, small } = couponsFor(player, { total, ...s.sizes() });
  const args = await signCashOut(player, account.address, { nonce: p.nonce, big, small, minOut: (p.value * 90n) / 100n > p.cash ? 1n : 0n, deadline: r.time + 600n });
  hashes.cashOut = await s.cashOut(contest, [{ account: account.address, args }]);
  mark('cashed out');
  const to = privateKeyToAccount(s.derive('visitor new wallet', contest.toLowerCase())).address;
  const mineOut = [];
  for (const isBig of [true, false]) {
    const { list } = await s.coupons(isBig);
    const have = new Set(list);
    const members = groupOf(list);
    const idx = (isBig ? big : small).map((x, i) => [x, i]).filter(([x]) => have.has(x));
    mineOut.push(...(await Promise.all(idx.map(([, i]) => redemptionFor({ player, big: isBig, index: i, members, to, pool: s.payout.address })))));
  }
  hashes.payout = await s.pay(contest, mineOut, { seconds });
  mark('paid to a new wallet');
  r = await s.round(contest);
  const place = [...r.list].sort((a, b) => (b.score > a.score ? 1 : -1)).findIndex((x) => x.account === account.address) + 1;
  return { contest, main: visitor.address, account: account.address, newWallet: to, received: (await ctx.pub.getBalance({ address: to })).toString(), score: pct(p.score, r.stake), place, players: r.list.length, winners: r.winners, seconds: at, hashes };
}
