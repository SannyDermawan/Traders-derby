// Rules, money and scores. Each test says what a player or visitor would care about.
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { world, rejects, E, TERMS } from './world.mjs';
import { abi, buyCoin, WBNB } from '../lib/openfour.js';
import { reclaimMessage } from '../lib/player.js';
import { prove } from '../lib/privacy.js';
import { redemptionFor } from '../lib/service.js';

let w;
before(async () => { w = await world(); });
after(() => setTimeout(() => process.exit(), 50));

describe('rules', () => {
  it('a deposit of any other size is rejected', async () => {
    const c = await w.newContest();
    const [p] = await w.newPlayers(1);
    await rejects(() => w.pay(c, p, { value: TERMS.stake + TERMS.fee + 1n }), /deposit must be exact/);
    await rejects(() => w.pay(c, p, { value: TERMS.stake }), /deposit must be exact/);
  });
  it('the same commitment cannot enter twice', async () => {
    const c = await w.newContest();
    const [p] = await w.newPlayers(1);
    await w.pay(c, p);
    await rejects(() => w.pay(c, p), /reverted/);
  });
  it('only the organiser can create or open a contest', async () => {
    const [p] = await w.newPlayers(1);
    await rejects(() => p.main.send(w.vault, 'createContest', [TERMS]), /organiser only/);
    const c = await w.newContest({}, { open: false });
    await rejects(() => p.main.send(w.vault, 'openRegistration', [c.address]), /organiser only/);
  });
  it('fewer than 12 players is not an allowed rule', () => rejects(() => w.newContest({ minPlayers: 11 }), /players/));
  it('cannot open until the whole prize is collected', async () => {
    const pot = await w.ctx.read(w.vault, 'pot');
    const c = await w.newContest({ prize: pot + 1n }, { open: false });
    await rejects(() => w.s.openRegistration(w.KITE.vault, c.address), /prize not collected/);
    await w.ctx.send(c, 'lowerPrize', [pot / 2n]);
    await w.s.openRegistration(w.KITE.vault, c.address);
    await rejects(() => w.ctx.send(c, 'lowerPrize', [1n]), /already open/);
    await w.ctx.raw({ to: w.KITE.vault, value: E('0.3') }); // anyone may add to the pot
  });
  it('cannot open while the pool is too small for the stake', async () => {
    const c = await w.newContest({ stake: E('0.1') }, { open: false });
    await rejects(() => w.s.openRegistration(w.KITE.vault, c.address), /pool too small/);
  });
  it('nobody has a function that withdraws the prize', () => {
    const names = [...w.vault.abi, ...w.s.contest(w.KITE.vault).abi].filter((x) => x.type === 'function' && !/view|pure/.test(x.stateMutability)).map((x) => x.name);
    assert.deepEqual([...new Set(names)].sort(), ['closeRegistration', 'createContest', 'initialize', 'lowerPrize', 'onERC20TaxReceived', 'openAccount', 'openRegistration', 'register', 'snapshot', 'startTrading', 'takePrize'].sort());
  });
  it('the payout pool and entry pool have no owner function', () => {
    for (const c of [w.entry, w.payout]) assert.ok(!c.abi.some((x) => /owner|withdraw|admin|pause/i.test(x.name ?? '')));
  });
  it('the coin tax reaches the prize pot in full', async () => {
    await w.ctx.send({ address: w.KITE.token, abi: abi.token }, 'dispatchTax').catch(() => {});
    const before = await w.ctx.read(w.vault, 'pot');
    await buyCoin(w.ctx, { ...w.addresses, token: w.KITE.token, amount: E('1') });
    await w.ctx.send({ address: w.KITE.token, abi: abi.token }, 'dispatchTax').catch(() => {});
    const got = (await w.ctx.read(w.vault, 'pot')) - before;
    assert.ok(got > E('0.0097') && got < E('0.0101'), 'tax was ' + got);
  });
  it('direct calls to contest internals are rejected', async () => {
    const c = await w.newContest();
    await rejects(() => w.ctx.send(c, 'register'), /entry pool only/);
    await rejects(() => w.ctx.send(c, 'openRegistration', [], { value: TERMS.prize }), /vault only/);
    await rejects(() => w.ctx.send(c, 'initialize', [TERMS]), /already set/);
  });
});

describe('not enough players', () => {
  it('everyone gets deposit and fee back, and the prize waits for the next contest', async () => {
    const c = await w.newContest();
    const ps = await w.newPlayers(5);
    for (const p of ps) await w.pay(c, p);
    await rejects(() => w.ctx.send(c, 'closeRegistration'), /still open/);
    await rejects(() => w.ctx.send(w.entry, 'refund', [c.address, [0n]]), /not cancelled/);
    await w.chain.skip(1001);
    const pot = await w.ctx.read(w.vault, 'pot');
    await w.ctx.send(c, 'closeRegistration');
    assert.equal(await w.ctx.read(w.vault, 'pot'), pot + TERMS.prize);
    const before = await Promise.all(ps.map((p) => w.bal(p.main.address)));
    await w.ctx.send(w.entry, 'refund', [c.address, [0n, 1n, 2n, 3n, 4n]]);
    await w.ctx.send(w.entry, 'refund', [c.address, [0n, 1n, 2n, 3n, 4n]]); // a second call pays nothing
    for (const [i, p] of ps.entries()) assert.equal((await w.bal(p.main.address)) - before[i], TERMS.stake + TERMS.fee);
    assert.equal(await w.ctx.read(w.entry, 'held', [c.address]), 0n);
    await rejects(() => w.pay(c, (ps[0])), /entry closed|reverted/);
  });
});

describe('one full round', () => {
  let c, ps, r;
  before(async () => { ({ contest: c, ps } = await w.running()); });

  it('contest wallets land on the addresses shown before any transaction', async () => {
    const accounts = (await w.ctx.read(c, 'accounts')).map((a) => a.toLowerCase());
    for (const p of ps) assert.ok(accounts.includes(p.account.address.toLowerCase()));
    assert.equal(accounts.length, 12);
  });
  it('trades without gas or pop-ups: anyone can deliver a signed order', async () => {
    await w.trade(ps[0], true, E('0.008'));
    assert.ok((await w.ctx.read(ps[0].account, 'coins')) > 0n);
    await w.trade(ps[1], true, E('0.01'));
    await w.trade(ps[2], true, E('0.005'));
  });
  it('a sale adds BNB to the contest balance', async () => {
    const before = await w.ctx.read(ps[0].account, 'cash');
    await w.trade(ps[0], false, (await w.ctx.read(ps[0].account, 'coins')) / 2n);
    assert.ok((await w.ctx.read(ps[0].account, 'cash')) > before + E('0.003'));
  });
  it('an order cannot be delivered twice', async () => {
    const o = await w.order(ps[0], true, E('0.0001'));
    await w.ctx.send(ps[0].account, 'trade', o);
    await rejects(() => w.ctx.send(ps[0].account, 'trade', o), /wrong signature/);
  });
  it('an order signed by someone else, for another wallet, or after its deadline is rejected', async () => {
    await rejects(() => w.trade(ps[1], false, 1n, { signer: ps[2].player }), /wrong signature/);
    await rejects(() => w.trade(ps[1], false, 1n, { account: ps[2].account.address }), /wrong signature/);
    await rejects(async () => w.trade(ps[1], false, 1n, { deadline: (await w.now()) - 1n }), /order expired/);
  });
  it('a changed order is rejected', async () => {
    const o = await w.order(ps[1], false, 10n ** 18n);
    o[1] = 2n * 10n ** 18n;
    await rejects(() => w.ctx.send(ps[1].account, 'trade', o), /wrong signature/);
  });
  it('an order stops if the price moved past the player limit', () => rejects(() => w.trade(ps[3], true, E('0.001'), { minOut: E('1000000') }), /price moved|reverted/));
  it('cannot spend more than the stake or sell coins you do not have', async () => {
    await rejects(() => w.trade(ps[2], true, E('0.02')), /more than you have/);
    await rejects(() => w.trade(ps[3], false, 1n), /more than you have/);
  });
  it('BNB, WBNB and coins sent from outside do not count and cannot be used', async () => {
    const p = ps[3];
    await w.ctx.raw({ to: p.account.address, value: E('1') });
    await w.ctx.send({ address: WBNB, abi: abi.wbnb }, 'deposit', [], { value: E('0.1') });
    await w.ctx.send({ address: WBNB, abi: abi.wbnb }, 'transfer', [p.account.address, E('0.1')]);
    await w.ctx.send({ address: w.KITE.token, abi: abi.token }, 'transfer', [p.account.address, 10n ** 21n]);
    assert.equal(await w.ctx.read(p.account, 'cash'), TERMS.stake);
    assert.equal(await w.ctx.read(p.account, 'coins'), 0n);
    await rejects(() => w.trade(p, true, E('0.05')), /more than you have/);
    await rejects(() => w.trade(p, false, 1n), /more than you have/);
  });
  it('a gift is not picked up by the next trade either', async () => {
    const p = ps[8];
    await w.ctx.send({ address: WBNB, abi: abi.wbnb }, 'deposit', [], { value: E('0.1') });
    await w.ctx.send({ address: WBNB, abi: abi.wbnb }, 'transfer', [p.account.address, E('0.1')]);
    const before = await w.ctx.read(p.account, 'cash');
    await w.trade(p, true, E('0.002'));
    assert.ok((await w.ctx.read(p.account, 'cash')) < before, 'a gift of BNB became cash when buying');
    const coins = await w.ctx.read(p.account, 'coins');
    await w.ctx.send({ address: w.KITE.token, abi: abi.token }, 'transfer', [p.account.address, 10n ** 21n]);
    await w.trade(p, false, coins / 2n);
    assert.equal(await w.ctx.read(p.account, 'coins'), coins - coins / 2n, 'gifted coins became the player\u2019s when selling');
    assert.ok((await w.ctx.read(p.account, 'cash')) <= TERMS.stake, 'a gift of BNB became cash when selling');
  });
  it('cannot be scored or cashed out while it runs', async () => {
    await rejects(() => w.ctx.send(c, 'snapshot'), /not ended/);
    await rejects(() => w.cashOut(ps[0]), /not scored yet/);
  });
  it('trading stops at the end', async () => {
    await w.chain.skip(700);
    await rejects(() => w.trade(ps[4], true, E('0.001')), /trading closed/);
  });
  it('score = BNB + what the coins sell for - stake, and the best one wins', async () => {
    const tools = { address: w.addresses.tools, abi: abi.tools };
    const expected = [];
    for (const p of ps) {
      const [cash, coins] = [await w.ctx.read(p.account, 'cash'), await w.ctx.read(p.account, 'coins')];
      expected.push(cash + (coins ? (await w.ctx.call(tools, 'estimateSell', [w.KITE.token, p.account.address, coins, 0n, '0x'])).userReceives : 0n) - TERMS.stake);
    }
    await w.ctx.send(c, 'snapshot');
    const scores = await Promise.all(ps.map((p) => w.ctx.read(c, 'score', [p.account.address])));
    assert.deepEqual(scores, expected);
    assert.equal(scores[3], 0n, 'money sent from outside changed a score');
    const best = scores.reduce((a, b) => (b > a ? b : a));
    for (const a of await w.ctx.read(c, 'winners')) assert.equal(await w.ctx.read(c, 'score', [a]), best);
    await rejects(() => w.ctx.send(c, 'snapshot'), /not ended/);
  });
  it('the snapshot value matches a real sale right after it', async () => {
    const p = ps[1];
    const score = await w.ctx.read(c, 'score', [p.account.address]);
    const winners = (await w.ctx.read(c, 'winners')).map((a) => a.toLowerCase());
    assert.ok(!winners.includes(p.account.address.toLowerCase()));
    const before = await w.ctx.read(w.payout, 'totalIn');
    const rc = await w.cashOut(p);
    const { parseEventLogs } = await import('viem');
    const [out] = parseEventLogs({ abi: p.account.abi, logs: rc.logs, eventName: 'CashedOut' });
    const diff = Number(out.args.total - (TERMS.stake + score)) / Number(TERMS.stake);
    assert.ok(Math.abs(diff) < 0.0001, 'difference ' + diff);
    assert.equal((await w.ctx.read(w.payout, 'totalIn')) - before, out.args.total - out.args.dust);
    await rejects(() => w.cashOut(p), /already cashed out/);
  });
  it('a tie shares the prize, and every share is paid into the payout pool', async () => {
    // Players who never traded all score 0. Everyone who traded paid tax and fees, so they tie for first here.
    const winners = await w.ctx.read(c, 'winners');
    assert.ok(winners.length > 1);
    const each = await w.ctx.read(c, 'prizeEach');
    assert.equal(each, TERMS.prize / BigInt(winners.length));
    const totals = [];
    const { parseEventLogs } = await import('viem');
    for (const p of ps) {
      if (p === ps[1]) continue;
      const rc = await w.cashOut(p);
      const [o] = parseEventLogs({ abi: p.account.abi, logs: rc.logs, eventName: 'CashedOut' });
      if (winners.some((x) => x.toLowerCase() === p.account.address.toLowerCase())) totals.push(o.args.total);
    }
    for (const t of totals) assert.equal(t, TERMS.stake + each);
    assert.equal(await w.bal(c.address), 0n, 'BNB left in the contest');
  });
  it('coupons pay a wallet that never sent a transaction, once each', async () => {
    await w.ctx.send(w.payout, 'checkpoint');
    const p = ps[5];
    const fresh = (await w.newPlayers(1))[0].player.key;
    const { group: g, list } = await w.s.coupons(true);
    assert.ok(list.includes(p.player.couponCommitment(true, 0)));
    r = await redemptionFor({ player: p.player, big: true, index: 0, members: list, to: fresh, pool: w.payout.address });
    await w.ctx.send(w.payout, 'redeem', [[r]]);
    assert.equal(await w.bal(fresh), E('0.01'));
    assert.equal(await w.ctx.pub.getTransactionCount({ address: fresh }), 0);
    await rejects(() => w.ctx.send(w.payout, 'redeem', [[r]]), /reverted/);
    assert.equal(await w.ctx.read(w.payout, 'spent', [g, r.proof.nullifier]), true);
  });
  it('whoever delivers a withdrawal cannot point it at another wallet', async () => {
    const thief = w.ctx.address;
    const { list } = await w.s.coupons(true);
    const x = await redemptionFor({ player: ps[6].player, big: true, index: 0, members: list, to: ps[6].main.address, pool: w.payout.address });
    await rejects(() => w.ctx.send(w.payout, 'redeem', [[{ ...x, to: thief }]]), /another address/);
    await rejects(() => w.ctx.send(w.payout, 'redeem', [[{ ...x, to: thief, proof: { ...x.proof, message: BigInt(thief) } }]]), /reverted/);
    await rejects(() => w.ctx.send(w.payout, 'redeem', [[{ ...x, big: false }]]), /not checkpointed|reverted/);
  });
  it('someone without a coupon cannot withdraw', async () => {
    const [o] = await w.newPlayers(1);
    const { list } = await w.s.coupons(true);
    const x = await redemptionFor({ player: o.player, big: true, index: 0, members: [...list, o.player.couponCommitment(true, 0)], to: o.main.address, pool: w.payout.address });
    await rejects(() => w.ctx.send(w.payout, 'redeem', [[x]]), /not checkpointed/);
  });
  it('money in = money out + money still waiting', async () => {
    const [i, o] = [await w.ctx.read(w.payout, 'totalIn'), await w.ctx.read(w.payout, 'totalOut')];
    assert.equal(await w.bal(w.payout.address), i - o);
    assert.equal(await w.ctx.read(w.entry, 'held', [c.address]), 0n);
  });
});

describe('a second round on the same coin', () => {
  it('runs while another contest is open, with its own players and winner', async () => {
    const other = await w.newContest();
    const { contest, ps } = await w.running({ prize: E('0.01') });
    await w.trade(ps[0], true, E('0.01'));
    await w.end(contest);
    const winners = (await w.ctx.read(contest, 'winners')).map((a) => a.toLowerCase());
    const accounts = ps.map((p) => p.account.address.toLowerCase());
    assert.ok(winners.length && winners.every((a) => accounts.includes(a)));
    assert.equal(await w.ctx.read(other, 'stage'), 1);
    assert.equal(await w.bal(other.address), TERMS.prize, 'another contest lost its prize');
  });
  it('private balance can enter the next contest without touching a main wallet', async () => {
    const { contest, ps } = await w.running({ prize: E('0.012') });
    await w.trade(ps[0], true, E('0.01'));
    await w.end(contest);
    const winner = ps[2];
    for (const p of [winner, ps[0], ps[1]]) await w.cashOut(p);
    await w.ctx.send(w.payout, 'checkpoint');
    const next = await w.newContest();
    const { enterMessage, playerFrom } = await import('../lib/player.js');
    const again = playerFrom('0x' + '7'.repeat(64));
    const commitment = BigInt(again.entry().commitment);
    const refundTo = ps[3].player.key;
    const message = enterMessage(next.address, commitment, refundTo);
    const proofs = [];
    for (const big of [true, false]) proofs.push(await prove({ identity: winner.player.coupon(big, 0), members: (await w.s.coupons(big)).list, message, scope: BigInt(w.payout.address) }));
    await rejects(() => w.ctx.send(w.payout, 'redeemIntoContest', [next.address, commitment, w.ctx.address, [true, false], proofs]), /another address/);
    await w.ctx.send(w.payout, 'redeemIntoContest', [next.address, commitment, refundTo, [true, false], proofs]);
    const [e] = await w.s.entries(next.address);
    assert.equal(e.commitment, commitment);
    assert.equal(e.payer, refundTo);
  });
});

describe('a player who never opens a wallet', () => {
  it('cannot block the others and gets the full deposit back', async () => {
    const c = await w.newContest();
    const ps = await w.newPlayers(12);
    for (const p of ps) await w.pay(c, p);
    await w.s.sendOpenings(c.address, await w.openings(c, ps.slice(0, 11)), false);
    await rejects(() => w.ctx.send(c, 'startTrading'), /still opening/);
    await w.chain.skip(1001);
    await w.ctx.send(c, 'startTrading');
    const members = (await w.s.entries(c.address)).map((e) => e.commitment);
    const back = async (p, to) => prove({ identity: p.player.entry(), members, message: reclaimMessage(c.address, to), scope: BigInt(c.address) });
    const late = ps[11];
    const before = await w.bal(late.main.address);
    await w.ctx.send(w.entry, 'reclaim', [c.address, late.main.address, await back(late, late.main.address)]);
    assert.equal((await w.bal(late.main.address)) - before, TERMS.stake + TERMS.fee);
    await rejects(async () => w.ctx.send(w.entry, 'reclaim', [c.address, late.main.address, await back(late, late.main.address)]), /reverted/);
    await rejects(async () => w.ctx.send(w.entry, 'reclaim', [c.address, ps[0].main.address, await back(ps[0], ps[0].main.address)]), /reverted/);
  });
});
