// Everything a player holds, derived from one signature by the main wallet.
// Runs in the player's browser. The same code drives our own test players and bots.
import { concatHex, encodeAbiParameters, getContractAddress, hexToString, keccak256, numberToHex, pad, parseAbiParameters, stringToHex, toBytes } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { MAX_NAME } from './constants.js';
import { commitmentOf, identityFrom } from './privacy.js';

/** The text the main wallet signs. It names the site, the network and the contest. */
export const keyMessage = (contest) =>
  `Traders Derby\n\nSign to get your contest wallet. This costs nothing and moves no money.\n\nNetwork: BSC testnet (97)\nContest: ${contest.toLowerCase()}\n\nOnly sign this on Traders Derby. Anyone with this signature can use your contest wallet.`;

export const seedFromSignature = (signature) => keccak256(signature);
const sub = (seed, label, i = 0) => keccak256(concatHex([seed, stringToHex(label), numberToHex(i, { size: 4 })]));

export function playerFrom(seed) {
  const account = privateKeyToAccount(sub(seed, 'contest key'));
  return {
    seed,
    account,
    key: account.address,
    privateKey: sub(seed, 'contest key'),
    entry: () => identityFrom(sub(seed, 'entry')),
    coupon: (big, i) => identityFrom(sub(seed, big ? 'big coupon' : 'small coupon', i)),
    couponCommitment: (big, i) => commitmentOf(identityFrom(sub(seed, big ? 'big coupon' : 'small coupon', i))),
  };
}

/** The contest wallet's address, known before any transaction (CREATE2 clone salted with the key). */
export function accountAddress({ contest, accountImpl, key }) {
  const code = concatHex(['0x3d602d80600a3d3981f3363d3d373d3d3d363d73', accountImpl, '0x5af43d82803e903d91602b57fd5bf3']);
  return getContractAddress({ opcode: 'CREATE2', from: contest, salt: pad(key, { size: 32 }), bytecodeHash: keccak256(code) });
}

// ── names ─────────────────────────────────────────────────────────────────
// 32 bytes: one byte for character and bot label, then the name.
export const CHARACTERS = ['orange', 'white', 'blue', 'black', 'green', 'bone'];
export function packName({ name, character = 'orange', bot = false }) {
  const clean = [...name.normalize('NFC').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim()].slice(0, MAX_NAME);
  let text = clean.join('');
  while (toBytes(text).length > 31) text = [...text].slice(0, -1).join('');
  const head = numberToHex((bot ? 0x80 : 0) | Math.max(0, CHARACTERS.indexOf(character)), { size: 1 });
  return pad(concatHex([head, stringToHex(text)]), { dir: 'right', size: 32 });
}
export function unpackName(b32) {
  const head = Number(b32.slice(0, 4));
  let name = '';
  try {
    name = hexToString(('0x' + b32.slice(4)).replace(/(00)+$/, '')).slice(0, 31);
  } catch {}
  return { name: name || 'No name', character: CHARACTERS[head & 7] ?? 'orange', bot: !!(head & 0x80) };
}

// ── messages bound into proofs (must match the contracts) ─────────────────
const h = (types, values) => BigInt(keccak256(encodeAbiParameters(parseAbiParameters(types), values)));
export const openMessage = (contest, key, name) => h('string, address, address, bytes32', ['open', contest, key, name]);
export const reclaimMessage = (contest, to) => h('string, address, address', ['reclaim', contest, to]);
export const enterMessage = (contest, commitment, refundTo) => h('string, address, uint256, address', ['enter', contest, commitment, refundTo]);

// ── signed orders ─────────────────────────────────────────────────────────
const domain = (account) => ({ name: 'Traders Derby', version: '1', chainId: 97, verifyingContract: account });
export async function signTrade(player, account, { nonce, isBuy, amount, minOut, deadline }) {
  const message = { nonce, isBuy, amount, minOut, deadline };
  const signature = await player.account.signTypedData({
    domain: domain(account),
    types: { Trade: [{ name: 'nonce', type: 'uint256' }, { name: 'isBuy', type: 'bool' }, { name: 'amount', type: 'uint256' }, { name: 'minOut', type: 'uint256' }, { name: 'deadline', type: 'uint256' }] },
    primaryType: 'Trade',
    message,
  });
  return [isBuy, amount, minOut, deadline, signature];
}
export async function signCashOut(player, account, { nonce, big, small, minOut, deadline }) {
  const coupons = keccak256(encodeAbiParameters(parseAbiParameters('uint256[], uint256[]'), [big, small]));
  const signature = await player.account.signTypedData({
    domain: domain(account),
    types: { CashOut: [{ name: 'nonce', type: 'uint256' }, { name: 'coupons', type: 'bytes32' }, { name: 'minOut', type: 'uint256' }, { name: 'deadline', type: 'uint256' }] },
    primaryType: 'CashOut',
    message: { nonce, coupons, minOut, deadline },
  });
  return [big, small, minOut, deadline, signature];
}

/**
 * Enough coupon commitments for `total`, with spares in case the last sale lands a little higher.
 * `keepSmall` asks for at least that many small coupons, so a player can send a small, common amount.
 */
export function couponsFor(player, { total, BIG, SMALL, keepSmall = 0 }) {
  const high = (total * 11n) / 10n + SMALL;
  const reserve = BigInt(keepSmall) * SMALL;
  const big = keepSmall ? Number(total > reserve ? ((total * 9n) / 10n > reserve ? ((total * 9n) / 10n - reserve) / BIG : 0n) : 0n) : Number(high / BIG);
  const small = keepSmall ? Number((high - BigInt(big) * BIG) / SMALL) + 1 : Number(BIG / SMALL) + 1;
  return {
    big: Array.from({ length: big }, (_, i) => player.couponCommitment(true, i)),
    small: Array.from({ length: small }, (_, i) => player.couponCommitment(false, i)),
  };
}
