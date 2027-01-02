/** A problem we can explain to the player in plain words. */
export class Trouble extends Error {
  constructor(message, { code, retry = false, quiet = false } = {}) {
    super(message);
    Object.assign(this, { code, retry, quiet });
  }
}
const deepest = (e) => { let x = e; while (x?.cause) x = x.cause; return x === e ? '' : typeof x === 'string' ? x : x?.message; };
/** Wallet libraries wrap the wallet's own error, sometimes twice. Collects the codes and texts on the way down. */
function unwrap(e) {
  const codes = [], words = [];
  for (let x = e, i = 0; x && i < 8; x = x.cause ?? x.data?.originalError, i++) {
    if (typeof x.code === 'number') codes.push(x.code);
    words.push(x.shortMessage, x.details, x.message ?? (typeof x === 'string' ? x : ''));
  }
  return { codes, text: words.filter(Boolean).join(' '), short: String(e?.details || deepest(e) || e?.shortMessage || e?.message || e) };
}
/** Turns anything that was thrown into one sentence a player can act on. */
export function explain(e, wallet = 'your wallet') {
  if (e instanceof Trouble) return e.message;
  const { codes, text, short } = unwrap(e);
  const is = (...c) => c.some((x) => codes.includes(x));
  const W = wallet[0].toUpperCase() + wallet.slice(1);
  if (is(4001, 5000) || /user rejected|denied/i.test(text)) return 'You closed the request. Try again when you’re ready.';
  if (is(-32002) || /already pending/i.test(text)) return `${W} already has a request waiting. Open ${wallet}, finish or close it, then try again.`;
  if (is(4100) || /not been authorized|unauthorized/i.test(text)) return `${W} no longer shares this account with us. Press your address at the top to disconnect, then connect again.`;
  if (is(4900, 4901) || /disconnected/i.test(text)) return `${W} lost its connection. Reload this page and connect again.`;
  if (/insufficient funds/i.test(text)) return 'This wallet doesn’t have enough test BNB.';
  if (is(-32005, 429) || /rate limit|too many requests|limit exceeded/i.test(text)) return 'The network is busy. Wait a few seconds and try again.';
  if (/fetch|network|timeout|timed out|HTTP/i.test(text)) return 'The network isn’t answering. Try again in a moment.';
  console.warn(e); // no keys or seeds are ever part of these errors
  const why = short.split('\n')[0].replace(/0x[0-9a-fA-F]{20,}/g, '0x…').slice(0, 90);
  return `Something went wrong with ${wallet}. Try again. (${[codes[0], why].filter((x) => x !== undefined && x !== '').join(': ')})`;
}
