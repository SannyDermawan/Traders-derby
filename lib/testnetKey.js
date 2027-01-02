// Node only. Reads the testnet deployer key from TESTNET_DEPLOYER_KEY or .wallet/deployer.json.
// Error messages never contain the value.
import fs from 'node:fs';
import { concatHex, keccak256, stringToHex } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';

export class KeyError extends Error {}
export function parseKey(raw) {
  // Forgives what copying from an .env file brings along: the name, quotes, spaces and invisible characters.
  let k = (raw ?? '').trim().replace(/^(export\s+)?TESTNET_DEPLOYER_KEY\s*[=:]\s*/, '').replace(/^["']|["']$/g, '');
  if (!k.startsWith('{')) k = k.replace(/[\s\u200b-\u200f\u2060\ufeff]/g, '');
  if (!k) throw new KeyError('TESTNET_DEPLOYER_KEY is empty.');
  if (k.startsWith('{')) {
    try {
      k = JSON.parse(k).privateKey ?? '';
    } catch {
      k = '';
    }
  }
  if (!k.startsWith('0x')) k = '0x' + k;
  if (/^0x[0-9a-fA-F]{40}$/.test(k)) throw new KeyError('TESTNET_DEPLOYER_KEY holds a wallet address. It should hold the private key of that wallet, 64 letters and digits.');
  if (!/^0x[0-9a-fA-F]{64}$/.test(k)) throw new KeyError('TESTNET_DEPLOYER_KEY is not a private key. It should be 64 letters and digits (0-9, a-f), with or without 0x in front.');
  try {
    return { account: privateKeyToAccount(k), secret: keccak256(concatHex([k, stringToHex('traders derby server secret')])) };
  } catch {
    throw new KeyError('TESTNET_DEPLOYER_KEY is not a valid private key.');
  }
}
export function loadKey(file) {
  if (process.env.TESTNET_DEPLOYER_KEY?.trim()) return parseKey(process.env.TESTNET_DEPLOYER_KEY);
  if (file && fs.existsSync(file)) return parseKey(fs.readFileSync(file, 'utf8'));
  throw new KeyError('No testnet wallet found. Run `npm run wallet` first, or set TESTNET_DEPLOYER_KEY.');
}
