import { after } from 'next/server';
import { reasonOf } from '../../../lib/chain/context.js';
import { deployment } from '../../../lib/deployment.js';
import { speed } from '../../../lib/provers.js';
import { decode, encode } from '../../../lib/json.js';
import { keep, keepStocked, operations, service, UserError } from '../../../lib/server.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

// Anyone may use the public relayer from a local copy of the site. There are no cookies to protect.
const headers = { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type', 'cache-control': 'no-store' };
const json = (x, status = 200) => new Response(encode(x), { status, headers });
export const OPTIONS = () => new Response(null, { headers });

// Contract messages a player may see, in plain words.
const WORDS = [
  [/trading closed/, 'Time’s up. Trading has closed.'],
  [/price moved/, 'The price moved before your order arrived. Try again.'],
  [/order expired/, 'The order took too long to arrive. Try again.'],
  [/more than you have/, 'You don’t have that much left.'],
  [/entry closed/, 'This round just filled up.'],
  [/wrong signature/, 'Your last order is still going through. Try again in a second.'],
  [/already cashed out/, 'Your money is already in the payout pool.'],
  [/insufficient funds/i, 'Our test BNB has run out for now.'],
];

export async function POST(req, { params }) {
  const { op } = await params;
  if (op === 'rpc') return rpc(req);
  if (!Object.hasOwn(operations, op)) return json({ error: 'Not found' }, 404);
  const s = service();
  if (!s) return json({ error: 'This copy of the site has no relayer.', code: 'simulation' }, 503);
  try {
    const text = await req.text();
    if (text.length > 400_000) return json({ error: 'The request was too large.' }, 413);
    const result = await operations[op](s, text ? decode(text) : {}, req);
    // `after` keeps a serverless function alive until this is done. Plain timers there stop with the answer.
    if (op === 'seat') after(async () => {
      if (!result.left) await new Promise((f) => setTimeout(f, 4000)).then(() => keepStocked(s)); // after this visitor's own steps
      await keep(s).catch(() => {});
    });
    if (op === 'pay') after(() => keepStocked(s));
    return json(result ?? { ok: true });
  } catch (e) {
    if (e instanceof UserError) return json({ error: e.message, code: e.code }, 400);
    const why = reasonOf(e);
    // No addresses in the log: a wallet next to a time is exactly what we do not want to keep.
    console.error(`${op} failed: ${why.replace(/0x[0-9a-fA-F]{8,}/g, '0x…').slice(0, 200)}`);
    const plain = WORDS.find(([re]) => re.test(why))?.[1];
    return json({ error: plain ?? 'The network didn’t accept that. Try again.', code: /insufficient funds/i.test(why) ? 'empty' : 'chain' }, 502);
  }
}

// `npm run dev` only: lets the page read the chain that lives inside the dev process.
async function rpc(req) {
  const d = deployment();
  if (d.mode !== 'local') return json({ error: 'Not found' }, 404);
  const r = await fetch(d.rpcUrl, { method: 'POST', headers: { 'content-type': 'application/json' }, body: await req.text() });
  return new Response(r.body, { status: r.status, headers });
}

const coins = new Map();
export async function GET(req, { params }) {
  const { op } = await params;
  const url = new URL(req.url);
  if (op === 'keep') {
    const s = service();
    return json(s ? { did: await keep(s) } : { did: [] });
  }
  if (op === 'speed') return json(await speed()); // how long one proof takes on this server, with a throwaway identity
  if (op !== 'coin') return json({ error: 'Not found' }, 404);
  // Name, picture and price of a real Four.meme coin. Cached, because their API is undocumented and limits requests.
  const address = url.searchParams.get('address') ?? '';
  if (!/^0x[0-9a-fA-F]{40}$/.test(address)) return json({ error: 'Not an address' }, 400);
  const hit = coins.get(address.toLowerCase());
  if (hit && Date.now() - hit.at < 60_000) return json(hit.data);
  try {
    const r = await fetch('https://four.meme/meme-api/v1/private/token/get/v2?address=' + address, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw 0;
    const d = (await r.json())?.data;
    const data = d?.name
      ? { found: true, name: String(d.name).slice(0, 80), symbol: String(d.shortName ?? '').slice(0, 30), pair: String(d.symbol ?? '').slice(0, 12), price: Number(d.tokenPrice?.price) || 0, image: /^https:\/\/static\.four\.meme\//.test(d.image) ? d.image : '' }
      : { found: false };
    if (coins.size > 500) coins.clear();
    coins.set(address.toLowerCase(), { at: Date.now(), data });
    return json(data);
  } catch {
    return json({ error: 'Four.meme is not answering' }, 502);
  }
}
