// The app, ported from the approved design. Layout, words and timing are the design's.
// Numbers come from a backend: the chain (local or BSC testnet), or the in-browser simulation.
import { BOTS } from '../game.js';
import { chainBackend } from './backend.chain.js';
import { simBackend } from './backend.sim.js';
import { adr, av, brand, esc, fmt, im, line, me, setClo, setNick, sht, SW } from './core.js';
import { explain, Trouble } from './trouble.js';

const $ = (i) => document.getElementById(i);
const RT = 457; // US dollars for 1 BNB, 30 Dec 2026. Only used for the "about $" figures.
const num = (wei) => Number(wei) / 1e18;
const usd = (bnb) => '$' + (bnb * RT).toFixed(2);
const cut = (a) => a.slice(0, 6) + '…' + a.slice(-4);
const wait = (ms) => new Promise((f) => setTimeout(f, ms));
const pct = (r, x) => (num(x - r.stake) / num(r.stake)) * 100;
const PRE = 24;

export function mountApp(info) {
  brand();
  let b = info.mode === 'simulation' ? simBackend(info) : chainBackend(info);
  const space = 'derby:' + (info.addresses?.entryPool ?? 'sim').slice(0, 12) + (info.toast?.contest ?? '').slice(2, 8);
  const T = info.toast ?? null; // the finished TOAST Cup, or null for the labelled sample

  const places = () => Math.ceil(Math.log10(1e18 / Number(b.SMALL)) - 1e-9);
  const bn = (wei, d = places()) => num(wei).toFixed(d) + ' BNB';
  const prizeText = (wei) => (num(wei) >= 0.1 ? num(wei).toFixed(2) : num(wei).toFixed(places())) + ' BNB';
  const a = (address, text = cut(address), kind = 'address') => (b.explorer ? `<a href="${b.explorer}/${kind}/${address}" target="_blank" rel="noopener">${text}</a>` : text);

  // ── state ───────────────────────────────────────────────────────────────
  let WAL = null; // connected main wallet
  let P = null; // the player's keys for the current contest
  let R = null; // latest data of the current contest
  let TRIP = 0, T0 = 0, aft = null, am = 0.5, poll = null, busy = false, offset = 0;
  let coupons = []; // unspent coupons = private balance
  let sessions = load('sessions') ?? []; // [{contest, seed, kind}]
  let G = fresh();
  function fresh() {
    return { p: [], t0: 0, mk: [], curves: new Map(), last: new Map(), on: false, end: false, ev: [], cost: 0 };
  }
  function load(k) {
    try { return JSON.parse((k === 'own' ? sessionStorage : localStorage).getItem(space + k)); } catch { return null; }
  }
  function save(k, v, where = localStorage) {
    try { v == null ? where.removeItem(space + k) : where.setItem(space + k, JSON.stringify(v)); } catch {}
  }

  const sim = () => {
    $('simb').hidden = b.real;
  };
  /** Testnet is stuck or out of test BNB: play the same round in the browser, clearly labelled. */
  function useSim() {
    if (!b.real) return;
    b = simBackend(info);
    Object.assign(G, fresh());
    [WAL, P, R, coupons, sessions] = [null, null, null, [], []];
    sim();
    coinsDom();
    money();
    overview();
  }
  const stuck = (e) => b.real && b.mode === 'testnet' && (e?.code === 'empty' || e?.code === 'simulation' || (e instanceof Trouble && e.retry));

  // ── coins ───────────────────────────────────────────────────────────────
  const coin = (k) => {
    const c = b.coins[k];
    return `<div class="cn"><img src="/art/c-${k.toLowerCase()}.svg" alt="${esc(c.name)} coin image"><div><b>${esc(c.name)} <span class="mut">${k}</span></b><button type="button" class="ad" data-cp="${c.token}" title="${c.token}" aria-label="Copy the ${esc(c.name)} coin address"><span>${cut(c.token)}</span><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a1 1 0 0 1 1-1h9"/></svg></button><span class="tt">Test coin</span></div></div>`;
  };
  const coinsDom = () => document.querySelectorAll('[data-coin]').forEach((e) => (e.innerHTML = coin(e.dataset.coin)));
  document.addEventListener('click', async (e) => {
    const x = e.target.closest('[data-cp]');
    if (!x) return;
    const t = x.firstChild;
    try { await navigator.clipboard.writeText(x.dataset.cp); t.textContent = 'Copied'; } catch { t.textContent = 'Copy failed'; }
    setTimeout(() => (t.textContent = cut(x.dataset.cp)), 1200);
  });

  // ── the round on screen ─────────────────────────────────────────────────
  const mine = () => (R && P ? R.list.find((x) => x.account.toLowerCase() === P.accountAddress.toLowerCase()) : null);
  const colors = ['#fff0dc', '#4f74ff', '#e8382c', '#9a94a0', '#6f7bb0', '#6c6660', '#8aa0ff', '#c9b27a', '#d9745f', '#7d8296', '#a79c8d'];
  /** Everyone on the podium: real players of this round, or the waiting bots at 0%. */
  function racers() {
    const m = mine();
    if (R?.list.length && (G.on || G.end)) {
      let k = 0;
      return R.list.map((x) => ({ id: x.account, n: x.name, c: x.character, bot: x.bot, me: x === m, tr: x.trades, v: pct(R, x.value), k: x === m ? '#ff8f2b' : colors[k++ % colors.length], a: G.curves.get(x.account) ?? [0] }));
    }
    return [{ id: 'me', n: me.nick, c: me.clo, me: true, tr: 0, v: 0, k: '#ff8f2b', a: [0] }, ...BOTS.map(([n, c], i) => ({ id: n, n, c, bot: true, tr: 0, v: 0, k: colors[i], a: [0] }))];
  }
  const ranked = () => racers().sort((x, y) => y.v - x.v);
  const left = () => (G.on && R ? Math.max(0, Math.ceil(R.endsAt - (Date.now() / 1000 + offset))) : G.end ? 0 : 60);
  const clock = (t) => (t >= 3600 ? Math.floor(t / 3600) + 'h ' + Math.floor((t % 3600) / 60) + 'm' : Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'));
  const price = (p) => { const v = p * RT; return !v ? '$0' : '$' + (v < 0.001 ? v.toFixed(7) : v.toFixed(5)); };
  const say = (t) => ($('say').innerHTML = t);

  function ui() {
    if (!$('play').classList.contains('on')) return;
    const m = mine(), idle = !G.on && !G.end;
    const cash = m && !idle ? num(m.cash) : 0, val = m && !idle ? num(m.value) : 0, hold = Math.max(0, val - cash);
    const stake = R ? num(R.stake) : 0, d = idle ? 0 : val - stake, r = stake ? (d / stake) * 100 : 0;
    const L = ranked(), place = L.findIndex((x) => x.me) + 1;
    $('px').textContent = G.p.length ? price(G.p[G.p.length - 1]) : '…';
    $('tl').textContent = clock(left());
    $('up').innerHTML = Math.abs(d * RT) < 0.005 ? '$0.00' : `<span class="${d >= 0 ? 'g' : 'rd'}">${d >= 0 ? '+' : '−'}${usd(Math.abs(d))}</span>`;
    $('us').textContent = idle ? 'You haven’t joined this round yet.' : (r > 0.04 ? 'You’re up ' : r < -0.04 ? 'You’re down ' : 'You’re even at ') + Math.abs(r).toFixed(1) + '%. Place ' + place + ' of ' + L.length + '.';
    $('wt').textContent = idle ? 'No contest wallet yet' : 'Your contest wallet';
    $('wx').textContent = idle ? 'You get one when you join.' : 'Made for this round. Your main wallet never trades.';
    $('mx').parentNode.classList.toggle('nol', idle);
    if (idle && !$('rsm')) say(`<button class="btn" id="rsm">${TRIP ? 'Continue' : 'Start'} the practice round</button><span class="mut idl">Buy, Sell and the price start once you join.</span>`);
    $('mx').style.width = idle || !val ? 0 : (cash / val) * 100 + '%';
    $('ca').textContent = 'Cash ' + usd(cash);
    $('co').textContent = 'KITE ' + usd(hold);
    const open = G.on && left() > 0 && !busy && m;
    $('b').disabled = !open || m.cash <= 1000n;
    $('s').disabled = !open || m.coins <= 1000n;
    const bought = G.mk.some((x) => x.b), stage = G.end ? -1 : !G.on ? 0 : !bought ? 0 : hold > 1e-6 ? (G.p.length - 1 - (G.mk[G.mk.length - 1]?.k ?? 0) < 8 ? 1 : 2) : 0;
    [...$('gd').children].forEach((e, i) => (e.className = i === stage ? 'on' : bought && i < stage ? 'ok' : ''));
    const base = G.p[0] || 1;
    line($('cv'), [{ a: (G.p.length ? G.p : [1, 1]).map((x) => (x / base) * 100), k: '#fff0dc', fill: 1, hot: 1, marks: G.mk }], { n: Math.max(50, G.p.length * 1.12), ticks: 0, pr: 14, lo: 99, hi: 101 });

    const top = L.slice(0, 5), self = L.find((x) => x.me);
    if (self && !top.includes(self)) top.push(self);
    const slot = [41, 22, 60, 3, 79, 79], ht = [128, 100, 86, 72, 66, 66], sg = $('sg');
    const ids = new Set(L.map((x) => x.id));
    for (const e of [...sg.children]) if (!ids.has(e.dataset.n)) e.remove();
    for (const t of L) {
      let e = [...sg.children].find((x) => x.dataset.n === t.id);
      const i = top.indexOf(t);
      if (!e) {
        sg.insertAdjacentHTML('beforeend', `<div class="pl ${t.me ? 'me' : ''}" data-n="${esc(t.id)}"><img src="${im(t.c)}" alt=""><div class="bx"><span class="nm">${t.me ? 'You' : esc(t.n)}</span><span class="dd tn"></span></div></div>`);
        e = sg.lastChild;
      }
      e.style.display = i < 0 || (i === 4 && top.length === 6) ? 'none' : '';
      if (i >= 0) {
        e.style.left = slot[i] + 1 + '%';
        e.querySelector('.bx').style.height = ht[i] + 'px';
        const q = e.querySelector('.dd');
        q.textContent = fmt(t.v);
        q.className = 'dd tn ' + (t.v >= 0 ? 'g' : 'rd');
      }
    }
    $('fd').innerHTML = '<h2 style="margin-bottom:6px">What others are doing</h2>' + (G.ev.slice(0, 3).map(([t, act, v]) => `<div>${av(t.character)}<span><b>${esc(t.name)}</b> ${act} ${v} ${t.bot ? '(bot)' : ''}</span></div>`).join('') || '<div>Nothing yet.</div>');
    if ($('play').classList.contains('ispro')) {
      const n = Math.max(60, ...L.map((x) => x.a.length));
      line($('cr'), L.map((t) => ({ a: t.a, k: t.k, hot: t.me })), { n, x: R && R.seconds > 60 && !idle ? ['Start', '', '', clock(R.seconds)] : ['Start', '0:20', '0:40', '1:00'], lo: -6, hi: 10 });
      $('tb').innerHTML = L.map((t, i) => `<tr><td class="dd">${i + 1}</td><td>${esc(t.n)} <span class="mut">${t.me ? '(you)' : t.bot ? '(bot)' : ''}</span></td><td class="r">${t.tr}</td><td class="r tn ${t.v >= 0 ? 'g' : 'rd'}">${fmt(t.v)}</td></tr>`).join('');
    }
  }

  function take(r) {
    R = r;
    offset = r.time - Date.now() / 1000;
    G.p.push(r.price);
    for (const x of r.list) {
      const was = G.last.get(x.account);
      if (was && x.trades > was.trades && x !== mine()) {
        const diff = num(x.cash - was.cash);
        if (diff) G.ev.unshift([x, diff < 0 ? 'bought' : 'sold', usd(Math.abs(diff))]);
      }
      G.last.set(x.account, x);
      const c = G.curves.get(x.account) ?? [0];
      c.push(pct(r, x.value));
      G.curves.set(x.account, c);
    }
  }

  let misses = 0;
  /** One look per second. Survives short network drops: it just keeps trying. */
  async function loop() {
    clearTimeout(poll);
    const g = G;
    try {
      if (g.on) {
        b.tick(R.contest)?.catch?.(() => {});
        const r = await b.round(R.contest);
        if (g !== G) return;
        take(r);
        if (misses > 2) say('Back online.');
        misses = 0;
        if (r.stage >= b.STAGE.ENDED) return finish();
      } else if (!g.end && $('play').classList.contains('on')) {
        const [r] = await b.latest('KITE', 1);
        if (g !== G || g.on) return;
        if (r) { g.p.push(r.price); if (g.p.length > PRE) g.p.shift(); }
      }
    } catch {
      if (++misses === 3 && G.on) say('The connection dropped. Your coins are safe in the contest contract, and we keep trying.');
    }
    ui();
    poll = setTimeout(loop, 1000);
  }

  async function begin(r, resume = false) {
    const before = G.p.slice(-8);
    G = fresh();
    G.p = before;
    $('sg').innerHTML = '';
    R = r;
    G.on = true;
    who();
    titles();
    take(r);
    say(resume ? 'Welcome back. Your round kept going while you were away.' : `You have ${usd(num(r.stake))} of test money. Pick an amount, then press Buy.`);
    if (mine()?.coins > 0n) G.mk.push({ k: G.p.length - 1, b: 1 });
    ui();
    loop();
  }
  const titles = () => {
    const long = R && R.seconds > 300 && (G.on || G.end);
    $('ph').textContent = long ? 'KITE Sprint' : 'Practice round';
    $('ps').textContent = long ? 'Finish with more than you started. The best total wins the prize.' : 'Finish with more than you started. One minute, test money.';
  };

  async function finish() {
    if (G.end) return;
    G.on = false;
    G.end = true;
    clearTimeout(poll);
    ui();
    say('Round over. Counting everyone’s result at the same moment…');
    try {
      for (let i = 0; ; i++) {
        try {
          if (R.stage < b.STAGE.SCORED) await b.finish(R.contest);
          take(await b.round(R.contest));
          if (R.stage >= b.STAGE.SCORED) break;
        } catch (e) { if (i > 8) throw e; }
        await wait(700);
      }
    } catch (e) {
      say(`${esc(explain(e))} <button class="lnk" id="rfin">Try again</button>`);
      G.end = false;
      G.on = true;
      return;
    }
    say('Round over.');
    ui();
    const m = mine(), L = ranked(), i = L.findIndex((x) => x.me);
    const order = ['1st', '2nd', '3rd'][i] || i + 1 + 'th', won = R.winners.includes(m.account.toLowerCase());
    $('rs').innerHTML = `<img src="${im(me.clo)}" alt=""><h2>You finished ${order} of ${L.length}</h2><p>${won ? `You won with ${fmt(L[i].v)}, plus the ${bn(R.prizeEach)} prize. Your main wallet stays hidden.` : `${esc(L[0].n)} won with ${fmt(L[0].v)}. You ended at ${fmt(L[i].v)}.`} Now take your money out.</p>`;
    $('d2').showModal();
    cash().catch(() => {}); // the send dialog tries again and shows the reason
  }

  // Contest wallet -> shared payout pool. Starts as soon as scores are final, together with everyone else.
  let cashing = null;
  const cash = () => (cashing ??= (async () => {
    // Look again first: another tab, or an answer that got lost, may have done it already.
    for (let i = 0; ; i++) {
      R = await b.round(R.contest);
      const m = mine();
      if (m.cashedOut) break;
      try { await b.cashOut(P, R, m); break; } catch (e) { if (i >= 2) throw e; await wait(1500); }
    }
    b.mixWith(R.contest);
    await refresh();
    spare().catch(() => {});
  })().catch((e) => { cashing = null; throw e; }));
  // A fresh wallet is the usual choice, so its proofs start now. It is only used if the player asks for one.
  let SPARE = null;
  async function spare() {
    const { generatePrivateKey, privateKeyToAccount } = await import('viem/accounts');
    const k = generatePrivateKey();
    SPARE = { k, a: privateKeyToAccount(k).address };
    b.prepare(pick(max()), SPARE.a);
  }

  $('b').onclick = () => trade(true);
  $('s').onclick = () => trade(false);
  async function trade(isBuy, keepGoing = false) {
    const m = mine();
    if (!m || busy) return;
    busy = true;
    const share = am;
    say(isBuy ? 'Buying…' : 'Selling…');
    ui();
    try {
      const x = await b.trade(P, R, m, { isBuy, share, keepGoing });
      if (x.needsOk) {
        say(`Your entry fee covers ${x.covered} trades and you have used them. We can keep paying for your trades in this test. <button class="lnk" id="more" data-buy="${isBuy ? 1 : ''}">Keep trading</button>`);
        return;
      }
      const r = await b.round(R.contest);
      const was = num(m.cash);
      if (G.on) take(r);
      const now = mine();
      G.mk.push({ k: G.p.length - 1, b: isBuy });
      const moved = Math.abs(num(now.cash) - was);
      say(isBuy ? `You bought ${usd(moved)} of KITE. If the price goes up, so do you.` : `You sold for ${usd(moved)}. That part is safe from price moves now.`);
    } catch (e) {
      say(esc(explain(e)));
    } finally {
      busy = false;
      ui();
    }
  }
  $('am').onclick = (e) => {
    const i = [...$('am').children].indexOf(e.target);
    if (i < 0) return;
    am = [0.25, 0.5, 1][i];
    [...$('am').children].forEach((x, k) => x.classList.toggle('on', k === i));
  };
  $('tg').onclick = (e) => {
    const i = [...$('tg').children].indexOf(e.target);
    if (i < 0) return;
    $('play').classList.toggle('ispro', i === 1);
    [...$('tg').children].forEach((x, k) => x.classList.toggle('on', k === i));
    ui();
  };
  $('ag').onclick = () => { $('d2').close(); tour(); };

  function who() {
    $('mee').innerHTML = av(me.clo) + esc(me.nick);
    $('mi').src = $('oi').src = im(me.clo);
    $('sw').innerHTML = SW();
  }
  $('sw').onclick = (e) => { const c = e.target.dataset.c; if (c) { setClo(c); who(); } };
  $('nk').value = me.nick;
  $('mee').onclick = () => $('d1').showModal();
  $('st').onclick = () => {
    setNick($('nk').value.trim());
    $('d1').close();
    who();
    if (G.on) return;
    show('play');
    tour();
  };

  // ── private balance and sending ─────────────────────────────────────────
  const bal = () => coupons.reduce((n, c) => n + (c.big ? b.BIG : b.SMALL), 0n);
  const units = (wei) => Number(wei / b.SMALL);
  function money() {
    $('mb').textContent = bn(bal());
    $('mp').disabled = !coupons.length;
    $('mn').textContent = coupons.length ? '' : 'Finish a round and your money lands here.';
  }
  async function refresh() {
    const players = sessions.map((s) => b.playerFromSeed(s.seed, s.contest));
    if (P && !players.some((p) => p.key === P.key)) players.push(P);
    coupons = players.length || !b.real ? await b.unspent(players) : [];
    money();
  }
  let dest = 0;
  const per = () => units(b.BIG);
  const nBig = () => coupons.filter((c) => c.big).length, nSmall = () => coupons.length - nBig();
  const max = () => nBig() * per() + nSmall();
  /** Money leaves in fixed pieces, so some amounts are not possible. Takes the nearest one below. */
  const snap = (n) => { const k = Math.min(nBig(), Math.floor(n / per())); return Math.min(n, k * per() + Math.min(nSmall(), n - k * per())); };
  const pick = (n) => { const k = Math.min(nBig(), Math.floor(n / per())); return [...coupons.filter((c) => c.big).slice(0, k), ...coupons.filter((c) => !c.big).slice(0, n - k * per())]; };
  /** How many other players of this contest have at least n pieces to send. */
  const oth = (n) => {
    if (!R) return 0;
    const m = mine();
    return R.list.filter((x) => x !== m && units(x.value + (R.winners.includes(x.account.toLowerCase()) ? R.prizeEach : 0n)) >= n).length;
  };
  const safe = () => { let n = max(); while (n > 1 && (oth(n) < 10 || snap(n) !== n)) n--; return Math.max(1, n); };
  const okA = (v) => /^0x[0-9a-f]{40}$/i.test(v);
  let NEW = null, sending = false;
  $('wh').onclick = (e) => {
    const i = [...$('wh').children].indexOf(e.target);
    if (i < 0 || sending) return;
    dest = i;
    $('rg').max = max();
    $('rg').value = safe();
    pay();
  };
  function pay() {
    if (sending) return;
    [...$('wh').children].forEach((x, i) => x.classList.toggle('on', i === dest));
    $('nw').style.display = dest ? 'none' : '';
    $('rg').style.display = dest ? '' : 'none';
    $('rg').max = max();
    const n = dest ? snap(+$('rg').value) : max(), k = oth(n), ok = !dest || k >= 10;
    const A = bn(BigInt(n) * b.SMALL), ready = coupons.length > 0;
    $('sa').textContent = ready ? A : '…';
    $('sl2').textContent = ready ? 'about ' + usd(num(BigInt(n) * b.SMALL)) : 'moving into the shared pool';
    $('mm').className = 'mt' + (ok ? '' : ' bad');
    $('mm').innerHTML = !dest
      ? '<b>All of it can go now</b><span>People see this wallet got paid, but nothing public ties it to your main wallet. Don’t move money between the two.</span>'
      : ok
        ? `<b>Good hiding spot</b><span>${k} other players have at least this much to send. ${n < max() ? 'The rest stays in your private balance.' : ''}</span>`
        : `<b>You would stand out</b><span>Only ${k} other players have this much to send, so people could guess this wallet is yours.</span>`;
    $('se').disabled = !ready || (!dest && !okA($('na').value.trim())) || (dest === 1 && !WAL);
    $('se').textContent = ok ? 'Send ' + (ready ? A : '') : 'Send anyway, I need it fast';
  }
  $('rg').oninput = pay;
  $('na').oninput = () => { NEW = null; $('nb').innerHTML = ''; $('nm').hidden = false; pay(); };
  $('nm').onclick = async () => {
    $('nm').hidden = true;
    if (!SPARE) await spare();
    NEW = SPARE;
    SPARE = null;
    $('na').value = NEW.a;
    $('nb').innerHTML = keyRow(NEW.k) + '<p class="er">Save this key. We don’t keep a copy, and it’s the only way into this wallet.</p>';
    pay();
  };
  async function openPay() {
    $('d2').close();
    dest = 0;
    NEW = null;
    $('na').value = '';
    $('nb').innerHTML = '';
    $('pe').textContent = '';
    $('nm').hidden = false;
    stp();
    pay();
    $('d3').showModal();
    if (!coupons.length && R?.stage >= b.STAGE.SCORED && mine())
      try { await cash(); pay(); } catch (e) { $('pe').innerHTML = `${esc(explain(e))} <button type="button" class="lnk" data-p>Try again</button>`; }
  }
  $('se').onclick = async () => {
    const to = dest ? WAL.address : $('na').value.trim(), n = dest ? snap(+$('rg').value) : max(), k = oth(n) + 1;
    if (!dest && WAL && to.toLowerCase() === WAL.address.toLowerCase()) { $('pe').textContent = 'That is your main wallet. Choose “My main wallet” above to see how much is safe to send there.'; return; }
    const fast = dest === 1 && oth(n) < 10, list = pick(n);
    sending = true;
    $('pe').textContent = '';
    $('se').disabled = true;
    $('se').textContent = 'Leaving the shared pool…';
    const lock = (e) => e.preventDefault();
    $('d3').addEventListener('cancel', lock);
    try {
      const hashes = await b.send(list, to, { contest: list[0].player.contest, fast, onProgress: (i, all) => ($('se').textContent = i < all ? `Leaving the shared pool… ${i} of ${all}` : fast ? 'Sending…' : 'Mixing with other players…') });
      await refresh();
      $('d3').close();
      TRIP || P ? result(to, n, k, hashes) : trace();
    } catch (e) {
      $('pe').textContent = explain(e);
      await refresh().catch(() => {});
    } finally {
      sending = false;
      $('d3').removeEventListener('cancel', lock);
      pay();
    }
  };

  // ── the end of the trip: three wallets, no link ─────────────────────────
  function result(to, n, k, hashes) {
    const t = Math.round((Date.now() - T0) / 1000), L = ranked(), i = L.findIndex((x) => x.me) + 1;
    const row = (w, address, x) => `<div class="tr3"><span class="mut">${w}</span><code>${address ? a(address) : 'Hidden'}</code><small>${x}</small></div>`, br = (x) => `<div class="brk"><b>${x}</b></div>`;
    $('d4').classList.remove('wide');
    $('hh').textContent = 'Now try to find your main wallet';
    $('hs').textContent = `${TRIP && T0 ? `You did it all in ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}. ` : ''}This is everything the public can see.`;
    $('hp').innerHTML = row('Your main wallet', WAL?.address, `Paid ${bn(R.stake + R.fee)} into the shared pool, like ${R.players - 1} other players`) + br('No public link') + row('Your contest wallet', P?.accountAddress, `${esc(me.nick)} finished ${i} of ${L.length}, and every trade is public`) + br(k > 1 ? `${k} of ${L.length} players could own the next one` : 'The amount matches your score, but not your main wallet') + row(dest ? 'Your main wallet again' : 'Your new wallet', to, `Got ${bn(BigInt(n) * b.SMALL)} from the shared pool`);
    if (!b.real) $('hp').insertAdjacentHTML('beforeend', '<p class="mut" style="margin-top:12px">Simulation, not on the blockchain.</p>');
    TRIP = 0;
    $('d4').showModal();
  }

  // ── find the winner's wallet ────────────────────────────────────────────
  // The answer can be shown because all 37 players of TOAST Cup are ours.
  function trace() {
    const S = T ? T.players : Array.from({ length: 37 }, (_, i) => ({ name: i === 22 ? 'PixelWolf' : 'Player ' + (i + 1), character: 'white', main: adr(i), account: adr(90), score: 38.4, trades: 31 }));
    const ANS = T ? T.winner : 22, W = S[ANS], N = S.length, each = T ? num(BigInt(T.each)) + ' BNB' : '0.005 BNB', join = bn(T ? BigInt(info.terms?.cup.stake ?? b.BIG) + BigInt(info.terms?.cup.fee ?? b.SMALL) : b.BIG + b.SMALL);
    const X = T && (info.mode === 'testnet' || info.toastOn === 'testnet') ? info.explorer : null;
    const go = (x, text, kind = 'address') => (X && x ? `<a href="${X}/${kind}/${x}" target="_blank" rel="noopener">${text}</a>` : text);
    let pk = -1, done = 0;
    const D = $('d4');
    D.classList.add('wide');
    $('hh').textContent = 'Can you find the winner’s wallet?';
    $('hs').textContent = `${W.name} won TOAST Cup and was paid in private. One of these ${N} wallets is ${W.name}’s main wallet. Which one?${T ? '' : ' Sample data, not on the blockchain.'}`;
    $('hp').innerHTML = `<div class="fw"><div class="fl" role="group" aria-label="Wallets paid from the pool">${S.map((x, i) => `<button type="button" data-w="${i}" aria-pressed="false"><img src="/art/m-w-same.webp" alt=""><span><code>${sht(x.main)}</code><small>${each}</small></span></button>`).join('')}</div><div class="fr" id="fr" aria-live="polite"></div></div>`;
    const kv = (x, y) => `<div class="kv"><span>${x}</span><b>${y}</b></div>`, F = $('fr');
    F.innerHTML = `<div class="fh"><img src="${im(W.character)}" alt=""><div><h3>${esc(W.name)}</h3><span class="mut">Won with ${fmt(W.score)}</span></div></div>${kv('Contest wallet', `<code>${go(W.account, sht(W.account))}</code>`)}${kv('Trades', W.trades + ', all public')}${kv('Prize paid into', 'The shared pool')}${kv('Main wallet', 'Unknown')}<p class="mut">Click a wallet to see its public record.</p>`;
    const rec = () => {
      const x = S[pk];
      F.innerHTML = `<div class="fh"><img src="/art/m-w-same.webp" alt=""><div><h3>Wallet ${pk + 1}</h3><button type="button" class="lnk" data-ck="${x.main}">Copy</button></div></div><code class="fa">${go(x.main, x.main)}</code>${kv(go(x.deposit, 'Joined', 'tx'), `Paid ${join}`)}${kv(go(x.payout, 'Got paid', 'tx'), `Got ${each} from pool`)}${kv('Its contest wallet', 'Not public')}<p class="mut oth">The other ${N - 1} records say the same thing.</p><button type="button" class="btn" id="gu">This is ${esc(W.name)}</button>`;
    };
    D.querySelector('.fl').onclick = (e) => {
      const x = e.target.closest('button');
      if (!x || done) return;
      pk = +x.dataset.w;
      D.querySelectorAll('.fl button').forEach((y) => y.setAttribute('aria-pressed', y === x));
      rec();
      $('gu').scrollIntoView({ block: 'nearest' });
    };
    F.onclick = (e) => {
      if (e.target.id !== 'gu') return;
      done = 1;
      const ok = pk === ANS, w = D.querySelector(`[data-w="${ANS}"]`);
      D.querySelector('.fl').classList.add('end');
      w.classList.add('win');
      w.scrollIntoView({ block: 'nearest' });
      F.innerHTML = `<div class="fh"><img src="${ok ? im(W.character) : '/art/m-w-hide.webp'}" alt=""><div><h3>${ok ? 'Lucky guess' : 'Not that one'}</h3><span class="mut">You had a 1 in ${N} chance</span></div></div>${kv('You picked', `<code>${go(S[pk].main, sht(S[pk].main))}</code>`)}${kv(`${esc(W.name)}’s wallet`, `<code>${go(W.main, sht(W.main))}</code>`)}<div class="mt"><b>Nothing on the chain gave it away</b><span>We can show the answer because these are our own test players. In a real contest, the public record can’t.</span></div>`;
    };
    D.showModal();
  }

  // ── contests page ───────────────────────────────────────────────────────
  let SP = null, MO = null; // KITE Sprint, MOCHI Weekend
  const bar = (t, v, n) => `<div><span>${t}</span><b class="tn">${fine(v)} of ${fine(n)} BNB</b></div><i role="progressbar" aria-label="${t}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.min(100, (v / n) * 100) | 0}"><u style="width:${Math.min(100, (v / n) * 100)}%"></u></i>`;
  const fine = (x) => x.toFixed(info.terms && num(BigInt(info.terms.practice.stake)) < 0.005 ? 4 : 2);
  const hours = (s) => (s > 5400 ? Math.round(s / 3600) + ' hours' : s > 90 ? Math.round(s / 60) + ' minutes' : 'a minute');
  const days = (s) => { const d = s / 86_400; return d === 1 ? '1 day' : d > 1 ? +d.toFixed(1) + ' days' : hours(s); };
  const STEP = { 1: 'Join this contest', 2: 'Open my contest wallet', 3: 'Trade now', 4: 'See my result', 5: 'Get my money' };
  let joinedSprint = false;
  async function overview() {
    try {
      const [k, m] = await Promise.all([b.latest('KITE', 80), b.latest('MOCHI', 6)]);
      const long = k.filter((r) => r.maxPlayers > 12);
      const ses = sessions.find((s) => s.kind === 'sprint' && long.some((r) => r.contest === s.contest));
      SP = (ses && long.find((r) => r.contest === ses.contest)) || long.find((r) => r.stage === 1) || long[0] || null;
      joinedSprint = Boolean(ses && SP?.contest === ses.contest);
      MO = m.find((r) => r.stage >= 1 && r.stage < 5) || m[0] || null;
    } catch {
      if (!SP) { $('spj').disabled = true; $('spj').textContent = 'Loading…'; setTimeout(overview, 3000); }
      return;
    }
    if (SP) {
      const S = b.STAGE, t = SP.time;
      $('sp1').textContent = prizeText(SP.prize);
      $('sp2').textContent = bn(SP.stake);
      $('sp3').textContent = bn(SP.fee);
      const [label, until] = SP.stage === S.REGISTRATION ? ['Entry closes in', SP.entryEndsAt] : SP.stage === S.OPENING ? ['Wallets open for', SP.openingEndsAt] : SP.stage === S.TRADING ? ['Ends in', SP.endsAt] : ['Status', 0];
      $('sp5').textContent = label;
      $('sp4').textContent = until ? hours(until - t) : SP.stage === S.REFUNDING ? 'Cancelled, money back' : 'Finished';
      $('spb').textContent = SP.stage === S.REGISTRATION ? 'Open now' : SP.stage === S.OPENING ? 'Opening wallets' : SP.stage === S.TRADING ? 'Trading' : SP.stage === S.REFUNDING ? 'Cancelled' : 'Finished';
      $('spb').className = SP.stage === S.REGISTRATION ? 'bg' : 'bg s';
      const can = SP.stage === S.REGISTRATION ? !joinedSprint : joinedSprint && STEP[SP.stage];
      $('spj').disabled = !can;
      $('spj').textContent = joinedSprint && SP.stage === S.REGISTRATION ? 'You’re in' : joinedSprint ? STEP[SP.stage] ?? 'Refund sent' : SP.stage === S.REGISTRATION ? STEP[1] : 'Entry is closed';
    }
    meters();
    $('tw').textContent = T ? T.players[T.winner].name : 'PixelWolf';
    $('tr').textContent = T ? fmt(T.players[T.winner].score) : '+38.4%';
    $('tr').className = !T || T.players[T.winner].score >= 0 ? 'g' : 'rd';
    $('tn').textContent = T ? T.players.length : 37;
  }
  $('spj').onclick = async () => {
    if (!SP) return;
    if (SP.stage === b.STAGE.REGISTRATION) {
      TRIP = 0;
      stp();
      return WAL ? joinD(SP.contest, 'sprint') : ((aft = () => joinD(SP.contest, 'sprint')), wOpen());
    }
    const s = sessions.find((x) => x.contest === SP.contest);
    P = b.playerFromSeed(s.seed, s.contest);
    $('spj').disabled = true;
    try {
      let r = await b.round(SP.contest);
      if (r.stage === b.STAGE.OPENING) {
        $('spj').textContent = 'Opening…';
        await b.openWallet(SP.contest, P, { name: me.nick, character: me.clo });
        r = await b.round(SP.contest);
      }
      if (r.stage === b.STAGE.TRADING) { show('play'); return begin(r, true); }
      if (r.stage >= b.STAGE.ENDED && r.list.some((x) => x.account === P.accountAddress)) { R = r; show('play'); G.end = false; return finish(); }
    } catch (e) { $('spj').textContent = explain(e).slice(0, 40); setTimeout(overview, 2500); return; }
    overview();
  };

  // ── create page ─────────────────────────────────────────────────────────
  let SEL = 0, fT;
  const field = (i) => Math.max(0, parseFloat($(i).value.replace(',', '.')) || 0);
  function find() {
    clearTimeout(fT);
    const v = $('c4').value.trim(), f = $('fnd'), ok = (x) => { SEL = x ? 1 : 0; meters(); };
    ok(0);
    if (!v) { f.innerHTML = '<button class="lnk" id="smp">Use our test coin</button>'; return; }
    if (!okA(v)) { f.innerHTML = '<p class="er">That doesn’t look like a coin address. It starts with 0x and has 42 characters.</p>'; return; }
    const bad = (t) => (f.innerHTML = `<p class="er">${t}</p>`), k = Object.keys(b.coins).find((x) => b.coins[x].token.toLowerCase() === v.toLowerCase());
    f.innerHTML = '<p class="mut">Looking for the coin…</p>';
    fT = setTimeout(async () => {
      if (k && k !== 'MOCHI') return bad(b.coins[k].name + ' already has a contest.');
      if (k) { f.innerHTML = `<div class="fc">${coin(k)}<div class="kv"><span>Price</span><b>${price(MO?.price ?? 0)}</b></div></div>`; return ok(1); }
      let d;
      try { d = await b.lookup(v); } catch (e) { return $('c4').value.trim() === v && bad(esc(explain(e))); }
      if ($('c4').value.trim() !== v) return;
      if (!d.found) return bad('We couldn’t find a Four.meme coin at this address. Check it and paste it again.');
      const p = d.price, ps = p ? '$' + (p < 0.001 ? p.toFixed(12).replace(/^(0\.0*\d{4}).*/, '$1') : p.toPrecision(4)) : 'No trades yet';
      f.innerHTML = `<div class="fc"><div class="cn">${d.image ? `<img src="${esc(d.image)}" alt="${esc(d.name)} coin image">` : ''}<div><b>${esc(d.name)} <span class="mut">${esc(d.symbol)}</span></b><a class="ad" href="https://four.meme/en/token/${v}" target="_blank" rel="noopener"><span>${cut(v)}</span></a><span class="tt re">Live from Four.meme</span></div></div><div class="kv"><span>Price</span><b>${esc(ps)}</b></div><div class="kv"><span>Trades against</span><b>${esc(d.pair)}</b></div></div><p class="er">This coin was launched without a contest, so it can’t host one. Launch a new coin with our template, then paste its address here.</p>`;
      const pic = f.querySelector('.cn img');
      if (pic) pic.onerror = () => pic.remove();
    }, 400);
  }
  $('c4').oninput = find;
  $('fnd').onclick = (e) => {
    if (e.target.id !== 'smp') return;
    $('c4').value = b.coins.MOCHI.token;
    $('c1').value = prizeText(MO?.prize ?? 0n);
    $('c2').value = bn(MO?.stake ?? b.BIG);
    find();
  };
  // Same conditions as the contract: pool at least 200 times one player's stake, and the full prize collected.
  function meters() {
    const isOpen = MO && MO.stage >= 1, w = field('c1'), d = field('c2'), times = MO ? Number(MO.poolNeeded / MO.stake) : 200, need = times * d, set = w > 0 && d > 0;
    const pot = MO ? num(MO.pot) + (isOpen ? num(MO.prize) : 0) : 0, tx = SEL ? pot : 0, po = SEL && MO ? num(MO.pool) : 0;
    const A = [set, SEL, SEL && set && po >= need - 1e-9, SEL && set && tx >= w - 1e-9];
    A.forEach((x, i) => { const e = $('k' + (i + 1)); e.className = x ? 'ok' : ''; e.firstChild.textContent = x ? '✓' : i + 1; });
    $('m3').innerHTML = set ? bar('In the pool', po, need) : '';
    $('m4').innerHTML = set ? bar('Collected from tax', tx, w) : '';
    const all = A.every(Boolean), L = w - tx;
    $('op').disabled = !all || isOpen;
    $('op').textContent = isOpen && SEL ? 'Contest is open' : 'Open contest';
    $('on').textContent = !set ? 'Set a prize and a starting amount first.' : !SEL ? 'Paste your coin’s address to see how much is collected.' : isOpen ? 'Players can join now.' : all ? 'Everything is ready.' : L > 1e-9 ? `${fine(Math.max(L, 10 ** -places()))} BNB is missing from the prize. That takes about ${(L / 0.01 >= 10 ? Math.ceil(L / 0.01 - 1e-6) : +(L / 0.01).toFixed(2))} BNB more in trades.` : 'The prize is ready. The pool needs more BNB.';
    $('sim').hidden = !SEL || isOpen || all;
    $('ad').hidden = L <= 1e-9;
    if (!MO) return;
    const goal = num(MO.prize);
    $('mo1').innerHTML = bar('Prize collected', isOpen ? goal : Math.min(num(MO.pot), goal), goal);
    $('mob').textContent = isOpen ? 'Open now' : 'Filling the prize';
    $('mob').className = isOpen ? 'bg' : 'bg s';
    $('mo2').textContent = bn(MO.stake);
    $('mo3').textContent = bn(MO.fee);
    $('mo4').textContent = days(MO.seconds);
    $('r1').textContent = 'Everyone starts with ' + bn(MO.stake);
    $('r2').textContent = 'You trade Mochi for ' + (MO.seconds === 86_400 ? 'one day' : days(MO.seconds));
  }
  $('c1').oninput = $('c2').oninput = meters;
  const act = (id, text, fn) => async () => {
    const e = $(id), was = e.textContent;
    e.disabled = true;
    e.textContent = text;
    $('se2').textContent = '';
    try { await fn(); } catch (x) { $('se2').textContent = explain(x); $('sim').hidden = false; }
    e.textContent = was;
    e.disabled = false;
    await overview();
  };
  $('sm').onclick = act('sm', 'Trading…', () => b.simulateTrades('MOCHI'));
  $('ad').onclick = act('ad', 'Adding…', () => b.addPrize('MOCHI', BigInt(Math.ceil((field('c1') - num(MO.pot)) * 1e6)) * 10n ** 12n, WAL));
  $('op').onclick = act('op', 'Opening…', () => {
    const t = $('c3').value.toLowerCase(), n = parseFloat(t) || { one: 1, two: 2, three: 3 }[t.trim().split(' ')[0]] || 0;
    const wei = (x) => BigInt(Math.round(x * 1e6)) * 10n ** 12n;
    return b.create('MOCHI', { prize: wei(field('c1')), stake: wei(field('c2')), days: /hour/.test(t) ? n / 24 : n });
  });
  $('rl').onclick = () => $('d8').showModal();

  // ── the trip: connect, contest wallet, deposit, trade, get paid ─────────
  const EYE = ['Show key', 'Hide key'];
  const adRow = (x) => `<div class="kr"><span class="mut">Address</span><code>${x}</code><button type="button" data-ck="${x}">Copy</button></div>`;
  const keyRow = (k) => `<div class="kr"><span class="mut">Private key</span><code data-pk="${k}">${'•'.repeat(24)}</code><button type="button" data-eye>${EYE[0]}</button><button type="button" data-ck="${k}">Copy</button></div>`;
  document.addEventListener('click', async (e) => {
    const x = e.target.closest('button');
    if (!x) return;
    if ('eye' in x.dataset) {
      const c = x.parentNode.querySelector('[data-pk]'), o = c.textContent[0] === '•';
      c.textContent = o ? c.dataset.pk : '•'.repeat(24);
      x.textContent = EYE[+o];
    }
    if (x.dataset.ck) {
      try { await navigator.clipboard.writeText(x.dataset.ck); x.textContent = 'Copied'; } catch { x.textContent = 'Copy failed'; }
      setTimeout(() => (x.textContent = 'Copy'), 1200);
    }
  });
  const NS = ['Connect', 'Contest wallet', 'Deposit', 'Trade', 'Get paid'];
  function stp() {
    document.querySelectorAll('[data-stp]').forEach((e) => {
      const n = +e.dataset.stp;
      e.hidden = !TRIP;
      e.innerHTML = NS.map((_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('') + `<span>Step ${n} of 5: ${NS[n - 1]}</span>`;
    });
  }
  document.addEventListener('close', () => { if (!G.on && !G.end) $('rsm')?.remove(); ui(); }, true);
  const practice = () => joinD(null, 'practice');
  function tour() {
    if (!TRIP) T0 = Date.now();
    TRIP = 1;
    if (G.end) { G = fresh(); R = null; P = null; cashing = null; titles(); loop(); }
    say('');
    ui();
    stp();
    b.warmUp();
    WAL ? practice() : ((aft = practice), wOpen());
  }

  let joining = null, ahead = null;
  /** Finds the seat and starts the proofs while the demo wallet's test BNB is still on its way. */
  function goAhead(w) {
    ahead = { address: w.address, seat: (async () => {
      const c = await b.seat(), player = await b.playerKey(w, c);
      b.warm(c, player, { name: me.nick, character: me.clo });
      return { c, player, r: await b.round(c) };
    })().catch(() => null) };
  }
  /** Closing this dialog and opening it again must not start a second round next to the first. */
  let asking = null;
  function joinD(contest, kind) {
    const same = asking?.contest === contest && asking.kind === kind && asking.wallet === WAL;
    if (same) { if (!$('d7').open) $('d7').showModal(); return asking.done; }
    const mineNow = (asking = { contest, kind, wallet: WAL });
    return (mineNow.done = seatMe(contest, kind).finally(() => { if (asking === mineNow) asking = null; }));
  }
  async function seatMe(contest, kind) {
    $('kb').innerHTML = '<p class="mut">Making your contest wallet…</p>';
    $('k7').disabled = true;
    $('k7').textContent = 'Next: pay the deposit';
    if (!$('d7').open) $('d7').showModal();
    const slow = setTimeout(() => $('d7').open && kind === 'practice' && ($('kb').innerHTML = '<p class="mut">Seating 11 bots for your round. This takes about 10 seconds.</p>'), 2500);
    try {
      if (joining?.kind !== kind || joining.wallet !== WAL || (contest && joining.contest !== contest)) {
        const early = ahead?.address === WAL.address && kind === 'practice' && !contest ? await ahead.seat : null;
        ahead = null;
        const c = early?.c ?? contest ?? (await b.seat());
        const player = early?.player ?? (await b.playerKey(WAL, c, (n) => WAL.demo || ($('kb').innerHTML = `<p class="mut">${esc(WAL.name)} asks you to sign ${n === 1 ? 'a message. It costs nothing.' : 'once more, to check your key can always be recovered.'}</p>`)));
        if (kind === 'practice' && !early) b.warm(c, player, { name: me.nick, character: me.clo });
        joining = { kind, wallet: WAL, contest: c, player, r: early?.r ?? (await b.round(c)) };
      }
      clearTimeout(slow);
      P = joining.player;
      R = joining.r;
      $('kb').innerHTML = adRow(P.accountAddress) + keyRow(P.privateKey);
      $('k7').disabled = false;
    } catch (e) {
      clearTimeout(slow);
      if (stuck(e) && kind === 'practice') { $('d7').close(); useSim(); aft = practice; return wOpen('BSC testnet isn’t responding, so this round is a simulation. Nothing here touches a blockchain.'); }
      $('kb').innerHTML = `<p class="er">${esc(explain(e, WAL?.name))}</p><button type="button" class="lnk" id="k7r">Try again</button>`;
      $('k7r').onclick = () => joinD(contest, kind);
    }
  }
  $('k7').onclick = () => {
    delete $('jb').dataset.go;
    $('d7').close();
    $('jf').textContent = cut(WAL.address);
    $('jp').textContent = cut(b.poolAddress);
    $('jd').textContent = `${num(R.stake).toFixed(places())} + ${num(R.fee).toFixed(places())} BNB`;
    $('jm').innerHTML = '';
    $('jb').disabled = false;
    $('jn').hidden = false;
    $('jb').textContent = `Pay ${bn(R.stake + R.fee)}`;
    $('d6').showModal();
  };
  const tick3 = (x) => $('jm').insertAdjacentHTML('beforeend', `<div class="dn"><i>✓</i>${x}</div>`);
  const trip = { paid: false };
  $('jb').onclick = async () => {
    const j = joining;
    if ($('jb').dataset.go) {
      delete $('jb').dataset.go;
      $('d6').close();
      if (j.kind !== 'practice') { joining = null; show('contests'); return overview(); }
      const r = trip.r;
      joining = null;
      cashing = null;
      return begin(r);
    }
    $('jb').disabled = true;
    $('jn').hidden = true;
    $('jm').querySelectorAll('.er').forEach((x) => x.remove());
    const lock = (e) => e.preventDefault();
    $('d6').addEventListener('cancel', lock);
    try {
      if (trip.paid !== j.contest) {
        $('jb').textContent = WAL.demo ? 'Paying…' : `Confirm in ${WAL.name}…`;
        await b.deposit(j.contest, WAL, j.player, j.r);
        trip.paid = j.contest;
        keep(j);
        tick3('Your deposit is in the pool');
      }
      if (j.kind === 'practice') {
        if (!$('jm').textContent.includes('12 of 12')) tick3('You’re player 12 of 12, so the round can start');
        $('jb').textContent = 'Opening 12 wallets together…';
        let r;
        for (let i = 0; ; i++) {
          r = await b.round(j.contest);
          if (r.stage >= b.STAGE.TRADING) break;
          try { await b.openWallet(j.contest, j.player, { name: me.nick, character: me.clo }); } catch (e) { if (i >= 2) throw e; await wait(1200); }
        }
        trip.r = await b.round(j.contest);
        tick3(`The pool gave your contest wallet ${bn(r.stake)}`);
      } else tick3(`Your contest wallet gets ${bn(j.r.stake)} when entry closes`);
      $('jb').dataset.go = 1;
      $('jb').textContent = j.kind === 'practice' ? 'Start trading' : 'Done';
      // The minute is already running on the chain, so don't let it pass behind this dialog.
      if (j.kind === 'practice') setTimeout(() => $('d6').open && $('jb').dataset.go && $('jb').click(), 3000);
    } catch (e) {
      if (e?.code === 'full') joining = null;
      $('jm').insertAdjacentHTML('beforeend', `<p class="er">${esc(explain(e, WAL?.name))}</p>`);
      $('jb').textContent = e?.code === 'full' ? 'Find another round' : trip.paid === j.contest ? 'Try again' : `Pay ${bn(j.r.stake + j.r.fee)}`;
      if (e?.code === 'full') { $('d6').close(); joinD(j.kind === 'practice' ? null : j.contest, j.kind); }
      $('jn').hidden = trip.paid === j.contest;
    } finally {
      $('jb').disabled = false;
      $('d6').removeEventListener('cancel', lock);
    }
  };
  /** Remembers this contest's key in this browser, so a reload does not lose the round. */
  function keep(j) {
    sessions = [...sessions.filter((s) => s.contest !== j.contest), { contest: j.contest, seed: j.player.seed, kind: j.kind }].slice(-12);
    if (!b.real) return;
    WAL.demo ? save('sessions', sessions) : save('own', sessions, sessionStorage);
  }

  // ── wallets ─────────────────────────────────────────────────────────────
  const FW = new Map(), SUG = [['MetaMask', 'io.metamask', 'https://metamask.io/download'], ['Binance Wallet', 'com.binance', 'https://www.binance.com/en/binancewallet'], ['Trust Wallet', 'com.trustwallet', 'https://trustwallet.com/download']];
  window.addEventListener('eip6963:announceProvider', (e) => { const d = e.detail; if (d?.info?.uuid && d.provider) { FW.set(d.info.rdns || d.info.uuid, d); if ($('d5').open) wList(); } });
  window.dispatchEvent(new Event('eip6963:requestProvider'));
  // Only wallets that can use BNB Chain's test network. Others that are installed (Phantom, for example) are not shown.
  const BSC = /^(io\.metamask|com\.binance|com\.trustwallet|io\.rabby|com\.okex)/;
  const phone = /Android|iPhone|iPad/i.test(navigator.userAgent);
  const inApp = { MetaMask: () => 'https://metamask.app.link/dapp/' + location.host + '/app', 'Trust Wallet': () => 'https://link.trustwallet.com/open_url?coin_id=20000714&url=' + encodeURIComponent(location.origin + '/app') };
  function wList() {
    const has = [...FW.values()].filter((d) => BSC.test(d.info.rdns || '')), w = $('wl');
    w.textContent = '';
    for (const d of has) {
      const x = document.createElement('button'), i = document.createElement('img'), t = document.createElement('span'), n = document.createElement('b'), m = document.createElement('small');
      x.className = 'wo';
      const ic = (d.info.icon || '').trim();
      if (/^data:image\//.test(ic)) i.src = ic; else i.hidden = true;
      i.alt = '';
      n.textContent = d.info.name;
      m.textContent = 'Installed';
      t.append(n, m);
      x.append(i, t);
      x.onclick = () => wConn(d);
      w.append(x);
    }
    for (const [n, id, u] of SUG)
      if (!has.some((d) => (d.info.rdns || '').startsWith(id) || d.info.name === n)) {
        const app = phone && inApp[n];
        w.insertAdjacentHTML('beforeend', `<a class="wo" href="${app ? app() : u}" target="_blank" rel="noopener"><i>${n[0]}</i><span><b>${n}</b><small>${app ? 'Open this page in the app' : 'Not found in this browser. Get it'}</small></span></a>`);
      }
  }
  function wOpen(note = '') { $('we').textContent = note; wList(); $('d5').showModal(); }
  async function wConn(d) {
    $('we').textContent = 'Check ' + d.info.name + ' to approve.';
    try {
      const address = (await d.provider.request({ method: 'eth_requestAccounts' }))[0];
      if (!address) throw 0;
      wSet(await b.ownWallet(d.provider, d.info.name, address));
      d.provider.on?.('accountsChanged', (l) => { if (WAL?.provider === d.provider && l[0]?.toLowerCase() !== WAL.address.toLowerCase()) wSet(null); });
    } catch (e) {
      $('we').textContent = e instanceof Trouble ? e.message : e?.code === 4001 ? 'You closed the request. Try again when you’re ready.' : 'Couldn’t connect. Open ' + d.info.name + ' and try again.';
    }
  }
  function wSet(w) {
    WAL = w;
    if (!w) {
      clearTimeout(poll);
      [P, R, joining, cashing, TRIP, coupons, sessions] = [null, null, null, null, 0, [], []];
      save('wallet', null);
      save('sessions', null);
      save('own', null, sessionStorage);
      G = fresh();
      money();
      titles();
      say('');
      loop();
    } else if (w.demo && b.real) save('wallet', w.privateKey);
    $('cwb').textContent = w ? (w.demo ? 'Demo wallet' : cut(w.address)) : 'Connect wallet';
    $('cwb').title = w ? 'Disconnect' : '';
    if (w) { $('d5').close(); const f = aft; aft = null; f?.(); }
  }
  let making = false;
  $('wd').onclick = async () => {
    if (making) return;
    making = true;
    const small = $('wd').querySelector('small'), was = small.textContent;
    small.textContent = 'Putting test BNB in your wallet…';
    try {
      wSet(await b.demoWallet(undefined, (w) => aft === practice && goAhead(w)));
    } catch (e) {
      if (stuck(e)) { const f = aft; useSim(); aft = f && practice; $('we').textContent = 'BSC testnet isn’t responding, so this round is a simulation. Nothing here touches a blockchain.'; sim(); } else $('we').textContent = explain(e);
    } finally {
      making = false;
      small.textContent = was;
    }
  };
  $('cwb').onclick = () => {
    // On the practice page, connecting is the first step of a round, so carry on with it.
    if (!WAL) { aft = $('play').classList.contains('on') && !G.on && !G.end ? tour : null; return wOpen(); }
    if (WAL.demo && (G.on || coupons.length) && $('cwb').dataset.sure !== '1') {
      // A demo wallet's key lives only here. One extra click before it is gone.
      $('cwb').dataset.sure = '1';
      $('cwb').textContent = 'Remove it?';
      setTimeout(() => { delete $('cwb').dataset.sure; if (WAL) $('cwb').textContent = WAL.demo ? 'Demo wallet' : cut(WAL.address); }, 2500);
      return;
    }
    delete $('cwb').dataset.sure;
    wSet(null);
  };

  // ── pages ───────────────────────────────────────────────────────────────
  function show(v) {
    if (!['play', 'contests', 'create', 'money'].includes(v)) v = 'play';
    document.querySelectorAll('.vw').forEach((e) => e.classList.toggle('on', e.id === v));
    document.querySelectorAll('[data-v]').forEach((x) => x.classList.toggle('on', x.dataset.v === v));
    try { scrollTo(0, 0); } catch {}
    if (v === 'play') ui();
    else overview();
  }
  document.addEventListener('click', (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    const d = t.dataset;
    if (d.v || d.v2) show(d.v || d.v2);
    if ('p' in d) openPay();
    if ('t' in d) { $('d2').close(); trace(); }
    if ('x' in d && !sending) t.closest('dialog').close();
    if (t.id === 'rsm') tour();
    if (t.id === 'rfin') { G.on = false; finish(); }
    if (t.id === 'more') trade(Boolean(t.dataset.buy), true);
  });

  // ── start ───────────────────────────────────────────────────────────────
  sim();
  coinsDom();
  who();
  money();
  const w0 = info.terms ? BigInt(info.terms.sprint.prize) : 5n * 10n ** 17n;
  $('c1').value = prizeText(w0);
  $('c2').value = bn(info.terms ? BigInt(info.terms.sprint.stake) : b.BIG);
  $('sm').textContent = `Simulate ${num(BigInt(info.simulate?.volume ?? 10n ** 19n))} BNB of trades`;
  overview();
  setInterval(() => { if ($('contests').classList.contains('on') || $('create').classList.contains('on')) overview(); }, 8000);
  const h = location.hash.slice(1);
  show(h || 'play');
  window.addEventListener('resize', ui);
  document.fonts?.ready.then(ui);
  loop();
  (async () => {
    const back = await restore().catch(() => false);
    if (!back && (!h || h === 'play')) $('d1').showModal();
  })();

  /** After a reload: same demo wallet, same round, same private balance. */
  async function restore() {
    if (!b.real) return false;
    const key = load('wallet');
    const own = load('own');
    if (own?.length) sessions = own;
    if (!key && !own?.length) return false;
    if (key) {
      const { privateKeyToAccount } = await import('viem/accounts');
      const account = privateKeyToAccount(key);
      wSet({ demo: true, name: 'Demo wallet', address: account.address, privateKey: key, sign: (message) => account.signMessage({ message }) });
    }
    const last = sessions.at(-1);
    if (last?.kind === 'practice') {
      const r = await b.round(last.contest);
      const p = b.playerFromSeed(last.seed, last.contest);
      const S = b.STAGE;
      if (r.stage === S.OPENING || r.stage === S.TRADING || r.stage === S.ENDED || (r.stage === S.SCORED && !r.list.find((x) => x.account === p.accountAddress)?.cashedOut)) {
        P = p;
        TRIP = 1;
        T0 = 0;
        if (r.stage === S.OPENING) await b.openWallet(last.contest, p, { name: me.nick, character: me.clo });
        const r2 = await b.round(last.contest);
        show('play');
        if (r2.stage === S.TRADING) await begin(r2, true);
        else { R = r2; finish(); }
        refresh().catch(() => {});
        return true;
      }
      if (r.stage === S.SCORED) { R = r; P = p; }
    }
    await refresh();
    overview();
    return true;
  }
  return { state: () => ({ G, R, P, WAL, coupons, mode: b.mode }) };
}
