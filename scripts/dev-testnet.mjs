// npm run dev:testnet: the site on this computer, the contracts on BSC testnet, and our public relayer.
// Needs internet, no key. DERBY_RELAYER=https://... points it at another copy of the site.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const json = (f) => JSON.parse(fs.readFileSync(new URL('../config/' + f, import.meta.url), 'utf8'));
const relayer = process.env.DERBY_RELAYER || json('site.json').site;
if (!json('testnet.json').live) {
  console.error('The contracts are not on BSC testnet yet, so there is nothing to connect to. Use `npm run dev` for the local chain.');
  process.exit(1);
}
if (!relayer && !process.env.TESTNET_DEPLOYER_KEY) {
  console.error('No public relayer address in config/site.json. Set DERBY_RELAYER=https://... and try again.');
  process.exit(1);
}
const next = createRequire(import.meta.url).resolve('next/dist/bin/next');
spawn(process.execPath, [next, 'dev', '-p', process.env.PORT || '3000'], { stdio: 'inherit', env: { ...process.env, DERBY_RELAYER: process.env.TESTNET_DEPLOYER_KEY ? '' : relayer, NEXT_TELEMETRY_DISABLED: '1' } }).on('exit', (c) => process.exit(c ?? 0));
