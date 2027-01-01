// Loads the real app page and its interface code into a simulated page, so tests can press its buttons.
import { JSDOM, VirtualConsole } from 'jsdom';

export const wait = (ms) => new Promise((f) => setTimeout(f, ms));
export async function openApp({ url, simulation = false, change = (x) => x, storage = {}, wallets = [], network = (next) => next() }) {
  const net = globalThis.fetch;
  const html = await (await net(url + '/app')).text();
  const at = html.indexOf('<div class="pre sim"');
  if (at < 0) throw new Error(`No app page at ${url}/app`);
  // The deployment details the page was rendered with, as the server put them in the page.
  const flight = [...html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)].map((m) => JSON.parse(m[1])).join('');
  const from = flight.indexOf('"info":{') + 7;
  let depth = 0, end = from;
  do { if (flight[end] === '{') depth++; if (flight[end] === '}') depth--; end++; } while (depth);
  let info = JSON.parse(flight.slice(from, end));
  if (simulation) info = { mode: 'simulation', explorer: info.explorer, repo: info.repo };

  const dom = new JSDOM(html.replace(/<script[\s\S]*?<\/script>/g, ''), { url: url + '/app', pretendToBeVisual: true, virtualConsole: new VirtualConsole() });
  const w = dom.window;
  w.HTMLCanvasElement.prototype.getContext = () => null;
  w.Element.prototype.scrollIntoView = () => {};
  w.scrollTo = () => {};
  const D = w.HTMLDialogElement.prototype;
  if (!D.showModal) {
    D.showModal = function () { this.setAttribute('open', ''); };
    D.close = function () { if (!this.hasAttribute('open')) return; this.removeAttribute('open'); this.dispatchEvent(new w.Event('close')); };
  }
  for (const [k, v] of Object.entries(storage)) w.localStorage.setItem(k, v);
  info = change(info) ?? info;
  const calls = [];
  for (const k of ['document', 'location', 'localStorage', 'sessionStorage', 'HTMLElement', 'Event']) Object.defineProperty(globalThis, k, { value: w[k], configurable: true });
  Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'flow test', clipboard: { writeText: async () => {} } }, configurable: true });
  globalThis.window = w;
  globalThis.CustomEvent = w.CustomEvent;
  w.addEventListener('eip6963:requestProvider', () => { for (const detail of wallets) w.dispatchEvent(new w.CustomEvent('eip6963:announceProvider', { detail })); });
  globalThis.devicePixelRatio = 1;
  globalThis.scrollTo = () => {};
  globalThis.fetch = (u, o) => { const s = String(u); calls.push({ url: s, body: o?.body }); return network(() => net(s.startsWith('/') ? url + s : s, o), s, o); };
  const errors = [];
  process.on('unhandledRejection', (e) => errors.push(String(e?.stack ?? e).slice(0, 400)));

  const { mountApp } = await import('../lib/ui/app.js');
  const app = mountApp(info);
  const $ = (s) => w.document.querySelector(s);
  const text = (s) => $(s).textContent.replace(/\s+/g, ' ').trim();
  const click = (s) => { const e = typeof s === 'string' ? $(s) : s; if (!e) throw new Error('no ' + s); if (e.disabled) throw new Error(s + ' is off'); e.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); };
  async function until(what, f, seconds = 120) {
    for (const t = Date.now(); Date.now() - t < seconds * 1000; await wait(60)) { const x = f(); if (x) return x; }
    throw new Error(`Timed out: ${what}. Message on screen: "${text('#say')}" / "${text('#kb')}" / "${text('#jm')}" / "${text('#pe')}"`);
  }
  const open = (id) => $(id).hasAttribute('open');
  return { app, info, w, $, text, click, until, open, calls, errors };
}
