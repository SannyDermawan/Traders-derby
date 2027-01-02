// The real thing: reads contracts directly, signs in this browser, and asks the relayer to pay gas.
// What leaves the browser: finished proofs, signed orders, and public addresses. Never a key or a seed.
import { createWalletClient, custom, encodeFunctionData, numberToHex } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { bscTestnet } from 'viem/chains';
import { GAS_PRICE, publicClient } from '../chain/context.js';
import { STAGE } from '../constants.js';
import { C } from '../derby.js';
import { abi as four } from '../openfour.js';
import { decode, encode } from '../json.js';
import { accountAddress, couponsFor, keyMessage, openMessage, packName, playerFrom, seedFromSignature, signCashOut, signTrade, unpackName } from '../player.js';
import { commitmentOf, groupOf, loadArtifacts, prove } from '../privacy.js';
import { Trouble } from './trouble.js';

const DEPOSIT_GAS = 700_000n;
const wait = (ms) => new Promise((f) => setTimeout(f, ms));

export function chainBackend(info) {
  const rpcUrl = info.rpcUrl.startsWith('/') ? location.origin + info.rpcUrl : info.rpcUrl;
  const pub = publicClient({ rpcUrl, pollingInterval: info.mode === 'local' ? 250 : 700 });
  const a = info.addresses;
  const lens = C('Lens', a.lens), entry = C('EntryPool', a.entryPool), payout = C('PayoutPool', a.payoutPool);
  const BIG = BigInt(info.coupons.big), SMALL = BigInt(info.coupons.small);
  const read = (c, functionName, args = []) => pub.readContract({ address: c.address, abi: c.abi, functionName, args });
  const call = async (c, functionName, args = []) => (await pub.simulateContract({ address: c.address, abi: c.abi, functionName, args })).result;

  async function api(op, body = {}, { quiet = false, ms = 90_000 } = {}) {
    let r, text;
    try {
      r = await fetch(`${info.api ?? ''}/api/${op}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: encode(body), signal: AbortSignal.timeout(ms) });
      text = await r.text();
    } catch (e) {
      throw new Trouble(e?.name === 'TimeoutError' ? 'The network is slow right now. Try again in a moment.' : 'Lost the connection. Check your internet and try again.', { retry: true, quiet });
    }
    let data;
    try { data = decode(text); } catch { throw new Trouble('Our server isn’t answering right now. Try again in a minute.', { retry: true }); }
    if (!r.ok) throw new Trouble(data.error || 'Something went wrong. Try again.', { code: data.code, retry: true });
    return data;
  }

  const clean = (r) => ({
    contest: r.contest, vault: r.vault, token: r.token, stage: r.stage, time: Number(r.time), seconds: r.tradingSeconds,
    endsAt: Number(r.tradingEndsAt), entryEndsAt: Number(r.registrationEndsAt), openingEndsAt: Number(r.openingEndsAt),
    players: r.players, minPlayers: r.minPlayers, maxPlayers: r.maxPlayers,
    stake: r.stake, fee: r.fee, prize: r.prize, prizeEach: r.prizeEach, pot: r.pot, pool: r.liquidity, poolNeeded: r.liquidityNeeded,
    price: Number(r.price) / 1e18, winners: r.winners.map((x) => x.toLowerCase()),
    list: r.list.map((p) => ({ ...unpackName(p.name), account: p.account, key: p.key, cash: p.cash, coins: p.coins, value: p.value, nonce: p.nonce, trades: Number(p.nonce) - (p.cashedOut ? 1 : 0), score: p.score, cashedOut: p.cashedOut })),
  });

  const b = {
    mode: info.mode, real: true, BIG, SMALL, STAGE, coins: info.coins, explorer: info.mode === 'testnet' ? info.explorer : null,
    poolAddress: a.entryPool, payoutAddress: a.payoutPool,
    warmUp: () => loadArtifacts().catch(() => {}),
    status: () => api('status', {}, { quiet: true }),

    // ── wallets ───────────────────────────────────────────────────────────
    async demoWallet(saved) {
      const privateKey = saved ?? generatePrivateKey();
      const account = privateKeyToAccount(privateKey);
      const r = await api('fund', { address: account.address });
      for (let i = 0; i < 40 && (await pub.getBalance({ address: account.address })) === 0n; i++) await wait(300);
      return { demo: true, name: 'Demo wallet', address: account.address, privateKey, sign: (message) => account.signMessage({ message }), hash: r.hash };
    },
    async ownWallet(provider, name, address) {
      if (info.mode === 'local') throw new Trouble('This copy runs on a local chain inside your computer, so your own wallet can’t reach it. Use the demo wallet here.');
      if (info.server?.toLowerCase() === address.toLowerCase()) throw new Trouble(`This account runs the contest server, so it can’t play. Switch to another account in ${name} and connect again.`);
      const chainId = numberToHex(97);
      if ((await provider.request({ method: 'eth_chainId' })) !== chainId) {
        try {
          await provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId }] });
        } catch (e) {
          if (e?.code === 4001) throw e;
          await provider.request({ method: 'wallet_addEthereumChain', params: [{ chainId, chainName: 'BNB Smart Chain Testnet', nativeCurrency: { name: 'tBNB', symbol: 'tBNB', decimals: 18 }, rpcUrls: [rpcUrl], blockExplorerUrls: [info.explorer] }] });
        }
        if ((await provider.request({ method: 'eth_chainId' })) !== chainId) throw new Trouble(`${name} is on another network. Switch it to BNB Smart Chain Testnet and try again.`);
      }
      const w = createWalletClient({ account: address, chain: bscTestnet, transport: custom(provider) });
      return { name, address, provider, client: w, sign: (message) => w.signMessage({ message }) };
    },
    /** Asks for the same signature twice. If they differ, the key could never be recovered, so stop. */
    async playerKey(wallet, contest, onStep = () => {}) {
      const text = keyMessage(contest);
      onStep(1);
      const one = await wallet.sign(text);
      onStep(2);
      const two = await wallet.sign(text);
      if (one !== two) throw new Trouble(`${wallet.name} signs differently every time, so it couldn’t bring your contest wallet back later. Use the demo wallet or another wallet.`);
      return b.playerFromSeed(seedFromSignature(one), contest);
    },
    playerFromSeed(seed, contest) {
      const player = playerFrom(seed);
      return { ...player, contest, accountAddress: accountAddress({ contest, accountImpl: a.accountImpl, key: player.key }) };
    },

    // ── reading ───────────────────────────────────────────────────────────
    round: async (contest) => clean(await call(lens, 'round', [contest])),
    latest: async (symbol, n = 8) => (await call(lens, 'latest', [info.coins[symbol].vault, BigInt(n)])).map(clean),
    seat: async () => (await api('seat')).contest,
    joined: async (contest, player) => (await read(entry, 'entries', [contest])).some((e) => e.commitment === commitmentOf(player.entry())),
    warm: (contest, player) => api('warm', { contest, commitment: commitmentOf(player.entry()) }, { quiet: true }).catch(() => {}),

    // ── joining ───────────────────────────────────────────────────────────
    async deposit(contest, wallet, player, r) {
      const value = r.stake + r.fee;
      const need = value + DEPOSIT_GAS * GAS_PRICE;
      let has = await pub.getBalance({ address: wallet.address });
      if (wallet.demo && has < need) {
        // After a few rounds the demo wallet is low. Fill it again, so "Play again" keeps working.
        await api('fund', { address: wallet.address });
        for (let i = 0; i < 40 && (has = await pub.getBalance({ address: wallet.address })) < need; i++) await wait(300);
      }
      if (has < need) throw new Trouble(`This wallet has ${bnb(has)} test BNB and the deposit needs ${bnb(need)}.` + (wallet.demo ? '' : ' Get some from the BNB Chain testnet faucet, or use the demo wallet.'), { code: 'funds' });
      const data = encodeFunctionData({ abi: entry.abi, functionName: 'deposit', args: [contest, commitmentOf(player.entry())] });
      const tx = { to: entry.address, data, value, gas: DEPOSIT_GAS, gasPrice: GAS_PRICE };
      const FULL = new Trouble('Someone else took the last seat. Your deposit didn’t go through and your test BNB is still yours.', { code: 'full' });
      let hash;
      try {
        if (wallet.demo) {
          const account = privateKeyToAccount(wallet.privateKey);
          const nonce = await pub.getTransactionCount({ address: wallet.address, blockTag: 'pending' });
          hash = await pub.sendRawTransaction({ serializedTransaction: await account.signTransaction({ ...tx, nonce, chainId: 97, type: 'legacy' }) });
        } else hash = await wallet.client.sendTransaction(tx);
      } catch (e) {
        if ((await b.round(contest).catch(() => r)).stage !== STAGE.REGISTRATION) throw FULL;
        throw e;
      }
      const receipt = await pub.waitForTransactionReceipt({ hash, timeout: 90_000 });
      if (receipt.status !== 'success') throw FULL;
      return hash;
    },
    async openWallet(contest, player, { name, character }) {
      const members = (await read(entry, 'entries', [contest])).map((e) => e.commitment);
      const packed = packName({ name, character });
      const proof = await prove({ identity: player.entry(), members, message: openMessage(contest, player.key, packed), scope: BigInt(contest) });
      return api('open', { contest, opening: { key: player.key, name: packed, proof } });
    },

    // ── trading ───────────────────────────────────────────────────────────
    async trade(player, r, mine, { isBuy, share, slip = 0.08, keepGoing = false }) {
      const from = isBuy ? mine.cash : mine.coins;
      const amount = share >= 1 ? from : (from * BigInt(Math.round(share * 1000))) / 1000n;
      let minOut;
      if (isBuy) {
        const e = (await pub.simulateContract({ address: a.tools, abi: four.tools, functionName: 'estimateBuyByBudget', args: [r.token, mine.account, amount, 0n, '0x'] })).result;
        minOut = e.tokenAmount;
      } else minOut = (await pub.simulateContract({ address: a.tools, abi: four.tools, functionName: 'estimateSell', args: [r.token, mine.account, amount, 0n, '0x'] })).result.userReceives;
      minOut = (minOut * BigInt(Math.round((1 - slip) * 1000))) / 1000n;
      const order = await signTrade(player, mine.account, { nonce: mine.nonce, isBuy, amount, minOut, deadline: BigInt(r.time + 120) });
      const x = await api('trade', { account: mine.account, order, keepGoing });
      return { ...x, amount };
    },
    tick: (contest) => api('tick', { contest }, { quiet: true, ms: 20_000 }),
    finish: (contest) => api('finish', { contest }),

    // ── money out ─────────────────────────────────────────────────────────
    async cashOut(player, r, mine) {
      const total = mine.value + (r.winners.includes(mine.account.toLowerCase()) ? r.prizeEach : 0n);
      const { big, small } = couponsFor(player, { total, BIG, SMALL });
      const fromCoins = mine.value - mine.cash;
      const args = await signCashOut(player, mine.account, { nonce: mine.nonce, big, small, minOut: (fromCoins * 85n) / 100n, deadline: BigInt(r.time + 900) });
      return api('cashout', { contest: r.contest, account: mine.account, args });
    },
    /** Coupons of these players that are still in the pool. */
    async unspent(players) {
      const out = [];
      for (const big of [true, false]) {
        const group = await read(payout, big ? 'bigGroup' : 'smallGroup');
        const list = await b.couponList(group);
        const have = new Set(list);
        const scope = payout.address;
        for (const p of players)
          for (let i = 0; i < (big ? 400 : 60); i++) {
            const c = p.couponCommitment(big, i);
            if (!have.has(c)) break;
            out.push({ big, index: i, player: p, group, scope });
          }
      }
      const flags = await Promise.all(out.map((x) => read(payout, 'spent', [x.group, nullifierOf(x.player.coupon(x.big, x.index), x.scope)])));
      return out.filter((_, i) => !flags[i]);
    },
    async couponList(group) {
      const n = Number(await read(payout, 'couponCount', [group]));
      return (await Promise.all(Array.from({ length: Math.ceil(n / 2000) }, (_, i) => read(payout, 'coupons', [group, BigInt(i * 2000), 2000n])))).flat();
    },
    /** Proves each coupon here, then lets the relayer deliver them. The address is locked inside every proof. */
    async send(coupons, to, { contest, fast = false, onProgress = () => {} }) {
      const groups = new Map();
      const made = [];
      for (const [i, c] of coupons.entries()) {
        if (!groups.has(c.group)) groups.set(c.group, groupOf(await b.couponList(c.group)));
        const proof = await prove({ identity: c.player.coupon(c.big, c.index), members: groups.get(c.group), message: BigInt(to), scope: BigInt(payout.address) });
        made.push({ big: c.big, to, proof });
        onProgress(i + 1, coupons.length);
      }
      const r = await api('pay', { contest, redemptions: made, fast }, { ms: 120_000 });
      return r.hashes;
    },

    // ── creating a contest on our test coin ───────────────────────────────
    simulateTrades: (symbol) => api('simulate', { coin: symbol }),
    async addPrize(symbol, wei, wallet) {
      if (wallet && !wallet.demo) {
        const hash = await wallet.client.sendTransaction({ to: info.coins[symbol].vault, value: wei, gas: 100_000n, gasPrice: GAS_PRICE });
        await pub.waitForTransactionReceipt({ hash, timeout: 90_000 });
        return { hash };
      }
      return api('addprize', { coin: symbol, amount: wei });
    },
    create: (symbol, terms) => api('create', { coin: symbol, ...terms }),
    lookup: async (address) => {
      const r = await fetch(`${info.api ?? ''}/api/coin?address=${address}`).catch(() => null);
      if (!r?.ok) throw new Trouble('Four.meme isn’t answering right now. Try again in a minute.');
      return r.json();
    },
  };
  return b;
}

const bnb = (wei) => (Number(wei) / 1e18).toFixed(5).replace(/0+$/, '').replace(/\.$/, '');

// Semaphore's nullifier, computed without a proof: Poseidon(hash(scope), secret).
import { poseidon2 } from 'poseidon-lite/poseidon2';
import { keccak256, pad } from 'viem';
function nullifierOf(identity, scopeAddress) {
  const scope = BigInt(keccak256(pad(scopeAddress, { size: 32 }))) >> 8n;
  return poseidon2([scope, identity.secretScalar]);
}
