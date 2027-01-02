// Server side. Which network this copy of the site runs on:
//   local       `npm run dev` started a chain inside Node
//   testnet     config/testnet.json has live addresses, and this server (or the public one) can relay
//   simulation  neither: the round runs in the browser and is labelled as a simulation
import fs from 'node:fs';
import site from '../config/site.json' with { type: 'json' };
import testnet from '../config/testnet.json' with { type: 'json' };
import { parseKey } from './testnetKey.js';

export const RPC = process.env.BSC_TESTNET_RPC_URL || 'https://bsc-testnet.publicnode.com';
let local;
export function deployment() {
  if (process.env.DERBY_LOCAL_FILE) {
    local ??= JSON.parse(fs.readFileSync(/* turbopackIgnore: true */ process.env.DERBY_LOCAL_FILE, 'utf8'));
    return { ...local, mode: 'local' };
  }
  if (testnet.live) return { ...testnet, mode: 'testnet' };
  return { mode: 'simulation' };
}
// A key that can't work counts as no key. Otherwise the site would promise testnet and fail at the first click.
let usable;
export function canRelay() {
  if (!process.env.TESTNET_DEPLOYER_KEY) return false;
  if (usable === undefined) {
    try {
      usable = parseKey(process.env.TESTNET_DEPLOYER_KEY).account.address.toLowerCase() === testnet.deployer?.toLowerCase();
      if (!usable) console.error('TESTNET_DEPLOYER_KEY belongs to another wallet than the one that deployed the contracts.');
    } catch (e) {
      usable = false;
      console.error(e.message); // never contains the value
    }
  }
  return usable;
}

/** What the browser needs to know. No secrets: everything here is public. */
export function publicDeployment() {
  const d = deployment();
  const info = { mode: d.mode, explorer: site.explorer, repo: site.repo };
  if (d.mode === 'simulation') return info;
  const remote = process.env.DERBY_RELAYER || '';
  if (d.mode === 'testnet' && !canRelay() && !remote) return { ...info, mode: 'simulation', reason: 'relayer', toast: d.toast, toastOn: 'testnet' };
  const { addresses, coins, coupons, terms, toast, simulate } = d;
  return { ...info, addresses, coins, coupons, terms, toast, simulate, server: d.deployer, api: remote, rpcUrl: d.mode === 'local' ? '/api/rpc' : RPC };
}

/** Landing page data from the finished TOAST Cup. */
export function cupForLanding() {
  const d = deployment();
  const t = d.toast;
  if (!t) return null;
  const short = (wei) => (Number(wei) / 1e18).toString();
  const secs = (s) => (s % 60 ? `${s}s` : `${s / 60} min`);
  const q = t.seconds / 3;
  const at = (x, i) => {
    let k = 0;
    while (k < t.curves.length - 1 && t.curves[k + 1].at <= x) k++;
    return t.curves[k].v[i];
  };
  return {
    top: t.top.map((i, n) => ({ name: t.players[i].name, character: t.players[i].character, curve: Array.from({ length: 71 }, (_, k) => (k === 70 ? t.players[i].score : k === 0 ? 0 : at((k / 70) * t.seconds, n))) })),
    times: ['Start', secs(Math.round(q)), secs(Math.round(2 * q)), 'End'],
    label: `${t.players.length} test players`,
    mains: t.players.map((p) => p.main),
    each: short(t.each),
    winner: t.players[t.winner].name,
  };
}
