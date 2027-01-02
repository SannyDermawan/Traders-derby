// Plays the judge flow on a running copy of the site, by pressing the page's own buttons.
// It loads the real page and the real interface code into a simulated page (jsdom), so there is
// no browser here: layout and wallet extensions are not covered, clicks, signing, proofs and chain calls are.
//
//   npm run dev                     (in one terminal)
//   npm run test:flow               (in another)   -- --runs 5 --url http://localhost:3000
import fs from 'node:fs';
import { openApp, wait } from './page.mjs';

const opt = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const url = opt('url', 'http://localhost:3000').replace(/\/$/, '');
const runs = Number(opt('runs', 1));
const { app, info, w, $, text, click, until, open, calls, errors } = await openApp({ url, simulation: process.argv.includes('--simulation') });

const results = [];
for (let run = 1; run <= runs; run++) {
  const t0 = Date.now(), T = {};
  const mark = (k) => (T[k] = +((Date.now() - t0) / 1000).toFixed(1));
  if (run === 1) {
    await until('welcome', () => open('#d1'), 10);
    if (!$('#b').disabled || !text('#ca').includes('$0.00')) throw new Error('Money or Buy shown before a deposit');
    click('#st');
    await until('wallet list', () => open('#d5'), 5);
    click('#wd');
  } else click('#rsm') ;
  await until('contest wallet', () => open('#d7') && !$('#k7').disabled);
  mark('contest wallet shown');
  click('#k7');
  click('#jb');
  await until('deposit', () => text('#jm').includes('in the pool'));
  mark('deposit paid');
  await until('round start', () => $('#jb').dataset.go);
  mark('12 wallets open');
  click('#jb');
  await until('trading', () => !$('#b').disabled, 10);
  click('#b');
  await until('bought', () => /You bought/.test(text('#say')), 20);
  mark('first buy done');
  await wait(12_000);
  click('#am button:nth-child(3)');
  click('#s');
  await until('sold', () => /You sold/.test(text('#say')), 20);
  await until('result', () => open('#d2'), 120);
  mark('round over');
  const result = text('#rs');
  click('#d2 [data-p]');
  await until('private balance', () => !$('#nm').hidden && text('#sa') !== '…', 120);
  mark('in the shared pool');
  click('#nm');
  await until('new wallet', () => !$('#se').disabled, 10);
  const amount = text('#sa'), to = $('#na').value;
  click('#se');
  await until('paid', () => open('#d4') || text('#pe'), 180);
  if (!open('#d4')) throw new Error(text('#pe'));
  mark('paid to a new wallet');
  const shown = text('#hs').match(/You did it all in (\d+):(\d\d)/);
  if (!shown || Math.abs(+shown[1] * 60 + +shown[2] - T['paid to a new wallet']) > 3) throw new Error('The end screen shows the wrong total time: ' + text('#hs'));
  results.push({ seconds: T, result, amount, to });
  console.log(`run ${run}:`, T, '\n  ', result, '\n  ', amount, 'sent to', to);
  click('#d4 [data-x]');
  const s = app.state();
  if (s.coupons.length) throw new Error('Money left in the private balance after sending all of it');
  if (run < runs) { click('#ag'); if (!open('#d7')) await until('next', () => open('#d7')); click('#d7 [data-x]'); await wait(300); }
}

// Nothing secret may leave the page.
const s = app.state();
const secrets = [s.WAL.privateKey, s.P.privateKey, s.P.seed].filter(Boolean).map((x) => x.replace('0x', ''));
const leaks = calls.filter((c) => secrets.some((x) => String(c.body ?? '').includes(x) || c.url.includes(x)));
console.log(`\n${calls.length} requests sent, ${leaks.length} contained a private key or seed`);
const outside = [...new Set(calls.map((c) => c.url).filter((u) => /^http/.test(u) && !u.startsWith(url)).map((u) => new URL(u).host))];
console.log('Other hosts contacted:', outside.join(', ') || 'none');
if (errors.length) console.log('Unhandled errors:', errors);
if (opt('save')) fs.writeFileSync(opt('save'), JSON.stringify({ date: new Date().toISOString(), mode: info.mode, url, results, requests: calls.length, leaks: leaks.length, outside }, null, 1));
const slow = Math.max(...results.map((r) => r.seconds['paid to a new wallet']));
console.log(slow < 120 ? `PASS: slowest run ${slow}s, under 2 minutes` : `FAIL: slowest run ${slow}s, over 2 minutes`);
process.exit(leaks.length || errors.length || slow >= 120 ? 1 : 0);
