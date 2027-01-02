// The moments when something goes wrong, on a running `npm run dev`. Same method as judge-flow.mjs.
//   npm run test:states
// Each case runs in its own process with its own page. The own-wallet cases use a stand-in for a
// wallet extension that signs with a throwaway key, so they do not replace trying a real extension.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseEther } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { LOCAL_ACCOUNT } from '../lib/chain/localKey.js';
import { openApp, wait } from './page.mjs';

const url = process.env.DERBY_URL || 'http://localhost:3000';
const ok = (x, m) => { if (!x) throw new Error(m); };
const rpc = async (method, params = []) => {
  const r = await (await REAL_FETCH(url + '/api/rpc', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })).json();
  if (r.error) throw Object.assign(new Error(r.error.message), { code: r.error.code });
  return r.result;
};
const REAL_FETCH = globalThis.fetch;

async function extension({ name = 'MetaMask', rdns = 'io.metamask', fund = '0.02', chain = '0x61', reject = [], shaky = false, signErrors = [], refuseSwitch = false } = {}) {
  const account = privateKeyToAccount(generatePrivateKey());
  if (Number(fund)) {
    // The relayer uses the same account at the same time, so a counter can be taken. Then try again.
    for (let i = 0; ; i++)
      try {
        const nonce = Number(await rpc('eth_getTransactionCount', [LOCAL_ACCOUNT.address, 'pending']));
        await rpc('eth_sendRawTransaction', [await LOCAL_ACCOUNT.signTransaction({ to: account.address, value: parseEther(fund), gas: 21_000n, gasPrice: 100_000_000n, nonce, chainId: 97, type: 'legacy' })]);
        break;
      } catch (e) { if (i > 8) throw e; await wait(100); }
  }
  const seen = [];
  let n = 0;
  const provider = {
    on() {},
    async request({ method, params = [] }) {
      seen.push(method);
      const at = reject.indexOf(method);
      if (at >= 0) { reject.splice(at, 1); throw Object.assign(new Error('User rejected the request.'), { code: 4001 }); }
      if (method === 'eth_requestAccounts' || method === 'eth_accounts') return [account.address];
      if (method === 'eth_chainId') return chain;
      if (method === 'wallet_switchEthereumChain') { if (!refuseSwitch) chain = params[0].chainId; return null; }
      if (method === 'personal_sign' && signErrors.length) throw signErrors.shift();
      if (method === 'personal_sign') return account.signMessage({ message: shaky && n++ ? 'something else' : { raw: params[0] } });
      if (method === 'eth_sendTransaction') {
        const t = params[0];
        const nonce = Number(await rpc('eth_getTransactionCount', [account.address, 'pending']));
        return rpc('eth_sendRawTransaction', [await account.signTransaction({ to: t.to, data: t.data, value: BigInt(t.value ?? 0), gas: BigInt(t.gas), gasPrice: BigInt(t.gasPrice ?? 100_000_000), nonce, chainId: 97, type: 'legacy' })]);
      }
      return rpc(method, params);
    },
  };
  return { info: { uuid: rdns, name, rdns, icon: 'data:image/svg+xml,<svg/>' }, provider, seen, account };
}
// The local site sends own wallets away, because an extension can't reach its chain. Here the stand-in can.
const own = (info) => ({ ...info, mode: 'testnet' });
const start = async (p) => { await p.until('welcome', () => p.open('#d1'), 10); p.click('#st'); await p.until('wallet list', () => p.open('#d5'), 5); };
const choose = (p, name) => p.click([...p.w.document.querySelectorAll('#wl button')].find((x) => x.textContent.includes(name)));

const CASES = {
  async 'own wallet: full deposit, Phantom not listed, wrong network switched'() {
    const mm = await extension({ chain: '0x38' }), ph = await extension({ name: 'Phantom', rdns: 'app.phantom', fund: '0' });
    const p = await openApp({ url, change: own, wallets: [mm, ph] });
    await start(p);
    ok(!p.text('#wl').includes('Phantom'), 'Phantom is listed');
    ok(p.$('#wl').firstChild.textContent.includes('MetaMask'), 'MetaMask is not listed');
    ok(p.w.document.querySelector('#wd').compareDocumentPosition(p.$('#wl')) & 4, 'Demo wallet is not above the other wallets');
    choose(p, 'MetaMask');
    await p.until('key', () => p.open('#d7') && p.$('#kb [data-pk]') && !p.$('#k7').disabled, 30);
    ok(mm.seen.includes('wallet_switchEthereumChain'), 'Did not ask to switch the network');
    ok(mm.seen.filter((x) => x === 'personal_sign').length === 2, 'Did not ask for the signature twice');
    p.click('#k7');
    p.click('#jb');
    await p.until('round', () => p.$('#jb').dataset.go, 60);
  },
  async 'wallet rejects connect, then the signature, then the payment'() {
    const mm = await extension({ reject: ['eth_requestAccounts', 'personal_sign', 'eth_sendTransaction'] });
    const p = await openApp({ url, change: own, wallets: [mm] });
    await start(p);
    choose(p, 'MetaMask');
    await p.until('message', () => p.text('#we').includes('closed the request'), 10);
    choose(p, 'MetaMask');
    await p.until('message', () => p.text('#kb').includes('closed the request'), 20);
    p.click('#k7r');
    await p.until('key', () => p.open('#d7') && p.$('#kb [data-pk]') && !p.$('#k7').disabled, 30);
    p.click('#k7');
    p.click('#jb');
    await p.until('message', () => p.text('#jm').includes('closed the request'), 20);
    ok(!p.$('#jb').disabled && p.text('#jb').startsWith('Pay'), 'Can not try the payment again');
    p.click('#jb');
    await p.until('round', () => p.$('#jb').dataset.go, 60);
  },
  async 'wallet stays on the wrong network'() {
    const p = await openApp({ url, change: own, wallets: [await extension({ fund: '0', chain: '0x1', refuseSwitch: true })] });
    await start(p);
    choose(p, 'MetaMask');
    await p.until('message', () => p.text('#we').includes('another network'), 10);
  },
  async 'not enough test BNB'() {
    const p = await openApp({ url, change: own, wallets: [await extension({ fund: '0.005' })] });
    await start(p);
    choose(p, 'MetaMask');
    await p.until('key', () => p.open('#d7') && p.$('#kb [data-pk]') && !p.$('#k7').disabled, 30);
    p.click('#k7');
    p.click('#jb');
    await p.until('message', () => /has 0.005 test BNB and the deposit needs/.test(p.text('#jm')), 20);
  },
  async 'wallet errors while signing, each with its own message'() {
    const err = (code, message) => Object.assign(new Error(message), { code });
    const p = await openApp({ url, change: own, wallets: [await extension({ signErrors: [err(4100, 'The requested account and/or method has not been authorized by the user.'), err(-32002, 'Request of type personal_sign already pending'), err(-32603, 'Internal JSON-RPC error.'), 'plain text'] })] });
    await start(p);
    choose(p, 'MetaMask');
    for (const say of ['no longer shares this account', 'already has a request waiting', '-32603', 'plain text']) {
      await p.until(say, () => p.$('#k7r') && p.text('#kb').includes(say), 30);
      const before = p.$('#k7r');
      p.click('#k7r');
      await p.until('next try', () => p.$('#k7r') !== before, 10);
    }
    await p.until('key', () => p.$('#kb [data-pk]') && !p.$('#k7').disabled, 30);
  },
  async 'connecting from the header goes straight into a round'() {
    const p = await openApp({ url });
    await p.until('welcome', () => p.open('#d1'), 10);
    p.$('#d1').close();
    ok(p.$('#rsm.btn'), 'No clear Start button before a round');
    p.click('#cwb');
    await p.until('wallet list', () => p.open('#d5'), 5);
    p.click('#wd');
    await p.until('key', () => p.open('#d7') && p.$('#kb [data-pk]') && !p.$('#k7').disabled, 30);
  },
  async 'the server account can not play'() {
    const mm = await extension({ fund: '0' });
    const p = await openApp({ url, change: (info) => ({ ...own(info), server: mm.account.address }), wallets: [mm] });
    await start(p);
    choose(p, 'MetaMask');
    await p.until('message', () => p.text('#we').includes('runs the contest server'), 10);
    ok(!mm.seen.includes('personal_sign'), 'Asked for a signature anyway');
  },
  async 'wallet signs differently each time'() {
    const p = await openApp({ url, change: own, wallets: [await extension({ shaky: true })] });
    await start(p);
    choose(p, 'MetaMask');
    await p.until('message', () => p.text('#kb').includes('signs differently every time'), 20);
    ok(p.$('#k7').disabled, 'Could still pay');
  },
  async 'connection drops in a round, then a page reload'() {
    let down = false;
    const p = await openApp({ url, network: (next) => (down ? Promise.reject(new TypeError('fetch failed')) : next()) });
    await start(p);
    p.click('#wd');
    await p.until('key', () => p.open('#d7') && p.$('#kb [data-pk]') && !p.$('#k7').disabled, 30);
    p.click('#k7');
    p.click('#jb');
    await p.until('round', () => p.$('#jb').dataset.go, 60);
    p.click('#jb');
    await p.until('trading', () => !p.$('#b').disabled, 10);
    p.click('#b');
    await p.until('bought', () => /You bought/.test(p.text('#say')), 20);
    down = true;
    await p.until('offline message', () => p.text('#say').includes('connection dropped'), 20);
    p.click('#s');
    await p.until('trade message', () => p.text('#say').length > 0, 5);
    down = false;
    await p.until('back', () => !p.$('#s').disabled && !/dropped/.test(p.text('#say')), 20);
    // "Reload": a new page in a new process that starts with this page's saved data.
    const saved = JSON.stringify(Object.fromEntries(Object.entries(p.w.localStorage)));
    ok(saved.includes('sessions'), 'Nothing was saved for a reload');
    const r = await child('after reload', { DERBY_SAVED: saved });
    ok(!r.code, r.out);
  },
  async 'someone takes the last seat first'() {
    const p = await openApp({ url });
    await start(p);
    p.click('#wd');
    await p.until('key', () => p.open('#d7') && p.$('#kb [data-pk]') && !p.$('#k7').disabled, 30);
    const mine = p.app.state().R.contest;
    // A second visitor pays for the same seat.
    const { chainBackend } = await import('../lib/ui/backend.chain.js');
    const b = chainBackend(p.info), w = await b.demoWallet();
    await b.deposit(mine, w, await b.playerKey(w, mine), await b.round(mine));
    p.click('#k7');
    p.click('#jb');
    await p.until('another round', () => p.open('#d7') && p.app.state().R.contest !== mine && p.$('#kb [data-pk]'), 60);
    p.click('#k7');
    p.click('#jb');
    await p.until('round', () => p.$('#jb').dataset.go, 60);
  },
  async 'relayer down: simulation with its label'() {
    const p = await openApp({ url, change: own, network: (next, u) => (/\/api\/(fund|seat)/.test(u) ? Promise.resolve(new Response('{"error":"Our test BNB has run out for now.","code":"empty"}', { status: 400 })) : next()) });
    await start(p);
    ok(p.$('#simb').hidden, 'Label shown too early');
    p.click('#wd');
    await p.until('label', () => !p.$('#simb').hidden && p.text('#we').includes('simulation'), 10);
    p.click('#wd');
    await p.until('key', () => p.open('#d7') && p.$('#kb [data-pk]') && !p.$('#k7').disabled, 20);
    p.click('#k7');
    p.click('#jb');
    await p.until('round', () => p.$('#jb').dataset.go, 30);
  },
  async 'coin lookup: hostile name, broken picture, API down'() {
    const A = '0x' + 'ab'.repeat(20), B = '0x' + 'cd'.repeat(20);
    const p = await openApp({ url, network: (next, u) => (u.includes('/api/coin') ? Promise.resolve(u.includes(B) ? new Response('{}', { status: 502 }) : new Response(JSON.stringify({ found: true, name: '<img src=x onerror=alert(1)>', symbol: '"><script>', pair: '<b>', price: 0.000001, image: 'https://static.four.meme/none.png' }))) : next()) });
    const look = async (v) => { p.$('#c4').value = v; p.$('#c4').dispatchEvent(new p.w.Event('input')); };
    await p.until('coins', () => p.text('#mo2'), 10);
    look('0x123');
    ok(p.text('#fnd').includes('doesn’t look like'), 'Bad address accepted');
    look(A);
    await p.until('coin', () => p.text('#fnd').includes('<img src=x'), 5);
    ok(!p.$('#fnd script') && p.w.document.querySelectorAll('#fnd img').length === 1, 'Coin name was treated as HTML');
    p.$('#fnd .cn img').dispatchEvent(new p.w.Event('error'));
    ok(!p.$('#fnd .cn img'), 'Broken picture stays');
    ok(p.$('#op').disabled, 'Contest could open on a coin without our vault');
    look(B);
    await p.until('message', () => p.text('#fnd').includes('isn’t answering'), 5);
  },
  async 'create: locked until prize and pool are enough, then opens'() {
    const p = await openApp({ url });
    await p.until('coins', () => p.text('#mo2'), 10);
    const already = p.text('#mob') === 'Open now';
    if (already) return 'skipped: MOCHI is already open on this local chain. Restart `npm run dev` to test it again';
    p.click('#smp');
    await p.until('found', () => p.$('#k2').className === 'ok', 5);
    ok(p.$('#op').disabled, 'Open while the prize is missing');
    ok(/missing from the prize/.test(p.text('#on')), 'Does not say what is missing');
    ok(p.text('#m4').includes('of 1.20 BNB'), 'Collected amount not shown: ' + p.text('#m4'));
    for (let i = 0; i < 12 && p.$('#op').disabled; i++) {
      await p.until('button ready', () => !p.$('#sm').disabled, 60);
      const was = p.text('#m3') + p.text('#m4');
      p.click('#sm');
      await p.until('more collected', () => p.text('#m3') + p.text('#m4') !== was || p.text('#se2'), 60);
      ok(!p.text('#se2'), p.text('#se2'));
      await wait(200);
      if (i === 2 && !p.$('#ad').hidden) { p.click('#ad'); await p.until('added', () => p.$('#ad').hidden || p.text('#se2'), 30); ok(!p.text('#se2'), p.text('#se2')); }
    }
    p.click('#op');
    await p.until('open', () => p.text('#op') === 'Contest is open' || p.text('#se2'), 30);
    ok(!p.text('#se2'), p.text('#se2'));
  },
  async 'long contest: join KITE Sprint'() {
    const p = await openApp({ url });
    await p.until('sprint', () => p.text('#sp1') && !p.$('#spj').disabled, 10);
    ok(p.text('#sp1') === '0.50 BNB' && p.text('#sp2') === '0.010 BNB', 'Terms: ' + p.text('#sp1') + ' ' + p.text('#sp2'));
    p.click('#d1 #st');
    p.click('#d5 [data-x]');
    p.click('#spj');
    p.click('#wd');
    await p.until('key', () => p.open('#d7') && p.$('#kb [data-pk]') && !p.$('#k7').disabled, 30);
    p.click('#k7');
    p.click('#jb');
    await p.until('joined', () => p.$('#jb').dataset.go, 30);
    p.click('#jb');
    await p.until('shown', () => p.text('#spj') === 'You’re in', 15);
  },
};
const HIDDEN = {
  async 'after reload'() {
    const p = await openApp({ url, storage: JSON.parse(process.env.DERBY_SAVED) });
    await p.until('round again', () => !p.$('#s').disabled && p.text('#say').includes('Welcome back'), 20);
    ok(!p.open('#d1'), 'Welcome dialog covers the running round');
    ok(p.text('#cwb') === 'Demo wallet', 'Wallet was lost');
    await p.until('result', () => p.open('#d2'), 90);
    p.click('#d2 [data-p]');
    await p.until('money', () => p.text('#sa') !== '…', 60);
  },
};

function child(name, env = {}) {
  return new Promise((done) => {
    const c = spawn(process.execPath, [fileURLToPath(import.meta.url), name], { env: { ...process.env, ...env } });
    let out = '';
    c.stdout.on('data', (d) => (out += d));
    c.stderr.on('data', (d) => (out += d));
    c.on('close', (code) => done({ code, out: out.trim().split('\n').slice(process.env.DEBUG ? -60 : -4).join('\n') }));
  });
}
const one = process.argv[2];
if (one && (CASES[one] || HIDDEN[one])) {
  try { console.log((await (CASES[one] || HIDDEN[one])()) ?? ''); process.exit(0); } catch (e) { console.log(e.message); process.exit(1); }
}
const names = Object.keys(CASES).filter((n) => !one || n.includes(one));
const queue = [...names];
let bad = 0;
await Promise.all(Array.from({ length: 2 }, async () => {
  while (queue.length) {
    const n = queue.shift();
    const { code, out } = await child(n);
    if (code) bad++;
    console.log(`${code ? 'FAIL' : 'pass'}  ${n}${out ? '\n      ' + out : ''}`);
  }
}));
console.log(`\n${names.length - bad} of ${names.length} passed`);
process.exit(bad ? 1 : 0);
