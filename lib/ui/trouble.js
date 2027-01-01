/** A problem we can explain to the player in plain words. */
export class Trouble extends Error {
  constructor(message, { code, retry = false, quiet = false } = {}) {
    super(message);
    Object.assign(this, { code, retry, quiet });
  }
}
/** Turns anything that was thrown into one sentence a player can act on. */
export function explain(e, wallet = 'your wallet') {
  if (e instanceof Trouble) return e.message;
  const t = `${e?.shortMessage ?? ''} ${e?.message ?? e} ${e?.details ?? ''}`;
  if (e?.code === 4001 || /user rejected|denied/i.test(t)) return 'You closed the request. Try again when you’re ready.';
  if (/insufficient funds/i.test(t)) return 'This wallet doesn’t have enough test BNB.';
  if (/fetch|network|timeout|timed out|HTTP/i.test(t)) return 'The network isn’t answering. Try again in a moment.';
  console.warn(e); // no keys or seeds are ever part of these errors
  return `Something went wrong with ${wallet}. Try again.`;
}
