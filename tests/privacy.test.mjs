// The two traps that could expose a player, and what our server writes down.
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { decodeFunctionData, parseEther, parseEventLogs } from 'viem';
import { packName, playerFrom, seedFromSignature, keyMessage, accountAddress, unpackName } from '../lib/player.js';
import { groupOf } from '../lib/privacy.js';
import { openingFor, redemptionFor, shuffle } from '../lib/service.js';
import { rejects, TERMS, world } from './world.mjs';

let w, contest, me, hashes, logged, r;
before(async () => {
  w = await world();
  // Eleven bots paid first, the visitor is last: exactly the situation that could give them away.
  w.dep.terms = { ...w.dep.terms, practice: { ...w.dep.terms.practice, tradingSeconds: 600 } };
  contest = await w.s.preparePractice();
  [me] = await w.newPlayers(1);
  await w.pay({ address: contest }, me);
  const members = (await w.s.entries(contest)).map((e) => e.commitment);
  const mine = await openingFor({ contest, player: me.player, name: me.name, members });
  logged = [];
  const keep = { log: console.log, warn: console.warn, error: console.error };
  for (const k of Object.keys(keep)) console[k] = (...a) => logged.push(a.join(' '));
  try {
    hashes = await w.s.open(contest, [mine]);
  } finally {
    Object.assign(console, keep);
  }
  r = await w.s.round(contest);
});
after(() => setTimeout(() => process.exit(), 50));

const openings = async () => {
  const { abi } = w.s.batcher;
  const out = [];
  for (const hash of hashes) {
    const tx = await w.ctx.pub.getTransaction({ hash });
    for (const call of decodeFunctionData({ abi, data: tx.input }).args[0])
      try {
        out.push(...decodeFunctionData({ abi: w.entry.abi, data: call.data }).args[1]);
      } catch {}
  }
  return out;
};

describe('opening contest wallets', () => {
  it('all 12 open in one transaction', async () => {
    assert.equal(hashes.length, 1);
    const rc = await w.ctx.pub.getTransactionReceipt({ hash: hashes[0] });
    assert.equal(parseEventLogs({ abi: w.s.contest(contest).abi, logs: rc.logs, eventName: 'AccountOpened' }).length, 12);
    assert.equal(r.stage, 3);
  });
  it('every proof uses the same final player list and the same tree depth', async () => {
    const list = await openings();
    assert.equal(list.length, 12);
    assert.equal(new Set(list.map((o) => o.proof.merkleTreeRoot)).size, 1);
    assert.equal(new Set(list.map((o) => o.proof.merkleTreeDepth)).size, 1);
  });
  it('a proof made from an older list is rejected', async () => {
    const c = await w.newContest();
    const ps = await w.newPlayers(12);
    for (const p of ps) await w.pay(c, p);
    const all = (await w.s.entries(c.address)).map((e) => e.commitment);
    const old = await openingFor({ contest: c.address, player: ps[0].player, name: ps[0].name, members: groupOf(all.slice(0, 11)) });
    await rejects(() => w.ctx.send(w.entry, 'openAccounts', [c.address, [old]]), /not the final player list/);
    const good = await openingFor({ contest: c.address, player: ps[0].player, name: ps[0].name, members: groupOf(all) });
    await rejects(() => w.ctx.send(w.entry, 'openAccounts', [c.address, [{ ...good, name: packName({ name: 'Mallory' }) }]]), /something else/);
  });
  it('the order is random: the last to pay is not the last to open', () => {
    const seen = new Array(12).fill(0);
    for (let i = 0; i < 12000; i++) seen[shuffle([...Array(12).keys()]).indexOf(11)]++;
    for (const n of seen) assert.ok(n > 800 && n < 1200, 'position counts ' + seen);
  });
  it('the opening transaction holds no address that paid a deposit', async () => {
    const { input } = await w.ctx.pub.getTransaction({ hash: hashes[0] });
    for (const e of await w.s.entries(contest)) {
      assert.ok(!input.toLowerCase().includes(e.payer.slice(2).toLowerCase()));
      assert.ok(!input.toLowerCase().includes(e.commitment.toString(16)), 'a commitment appears in the opening');
    }
  });
  it('the server logs no wallet pair', () => {
    assert.ok(!/0x[0-9a-f]{40}/i.test(logged.join('\n')), logged.join('\n'));
  });
});

describe('withdrawals', () => {
  it('everyone who cashed out together proves against one list', async () => {
    await w.chain.skip(700);
    await w.s.finish(contest);
    r = await w.s.round(contest);
    const p = r.list.find((x) => x.key === me.player.key);
    const { couponsFor, signCashOut } = await import('../lib/player.js');
    const { big, small } = couponsFor(me.player, { total: parseEther('0.02'), ...w.s.sizes() });
    const args = await signCashOut(me.player, p.account, { nonce: p.nonce, big, small, minOut: 0n, deadline: (await w.now()) + 300n });
    await w.s.cashOut(contest, [{ account: p.account, args }]);
    assert.ok((await w.s.round(contest)).list.every((x) => x.cashedOut));
    const use = (await w.s.coupons(true)).list.includes(me.player.couponCommitment(true, 0));
    const { list } = await w.s.coupons(use);
    const mine = await redemptionFor({ player: me.player, big: use, index: 0, members: list, to: me.main.address, pool: w.payout.address });
    // The bots' withdrawals travel through the visitor's page. Nobody may read where they go: the one left over is the visitor's.
    const sealed = (await Promise.all([0, 1, 2, 3].map((i) => w.s.mixer(contest, i)))).filter(Boolean);
    assert.equal(sealed.length, 4);
    for (const [i, x] of sealed.entries()) {
      const plain = Buffer.from(x, 'base64').toString('latin1').toLowerCase();
      assert.ok(!plain.includes(w.s.payoutWallet(contest, i).slice(2).toLowerCase()) && !plain.includes('proof'));
      assert.equal(w.s.unseal(contest, x).to, w.s.payoutWallet(contest, i));
      assert.equal(w.s.unseal(w.payout.address, x), null, 'works for another contest');
      assert.equal(w.s.unseal(contest, x.slice(0, 40) + (x[40] === 'A' ? 'B' : 'A') + x.slice(41)), null, 'a changed one is accepted');
    }
    assert.equal(new Set(sealed.map((x) => x.length)).size, 1, 'the length gives something away');
    const sent = await w.s.pay(contest, [mine], { seconds: 6, mixers: [...sealed, sealed[0]] });
    const all = [];
    for (const hash of sent) all.push(...decodeFunctionData({ abi: w.payout.abi, data: (await w.ctx.pub.getTransaction({ hash })).input }).args[0]);
    assert.equal(all.length, 5, 'the withdrawal went out without the four bots');
    for (const kind of [true, false]) assert.ok(new Set(all.filter((x) => x.big === kind).map((x) => x.proof.merkleTreeRoot)).size <= 1);
    assert.ok(all.some((x) => x.to.toLowerCase() === me.main.address.toLowerCase()));
  });
});

describe('keys', () => {
  it('the same signature always gives the same key, another contest gives another', async () => {
    const sign = (c) => w.ctx.account.signMessage({ message: keyMessage(c) });
    const [a, b, c] = [await sign(contest), await sign(contest), await sign(w.entry.address)];
    assert.equal(playerFrom(seedFromSignature(a)).key, playerFrom(seedFromSignature(b)).key);
    assert.notEqual(playerFrom(seedFromSignature(a)).key, playerFrom(seedFromSignature(c)).key);
  });
  it('the address shown before any transaction is the one the contract uses', async () => {
    const c = await w.newContest();
    const { key } = me.player;
    assert.equal(accountAddress({ contest: c.address, accountImpl: w.addresses.accountImpl, key }), await w.ctx.read(c, 'accountOf', [key]));
    assert.equal(TERMS.minPlayers, 12);
  });
  it('names survive the round trip, stay short, and lose control characters', () => {
    assert.deepEqual(unpackName(packName({ name: 'LuckyShiba', character: 'blue' })), { name: 'LuckyShiba', character: 'blue', bot: false });
    assert.equal(unpackName(packName({ name: 'x'.repeat(40) })).name.length, 14);
    assert.equal(unpackName(packName({ name: '犬'.repeat(14) })).name, '犬'.repeat(10));
    assert.equal(unpackName(packName({ name: 'a\u202eb\u0000c' })).name, 'abc');
    assert.equal(unpackName(packName({ name: 'B', bot: true })).bot, true);
  });
});
