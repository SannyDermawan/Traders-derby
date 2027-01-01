// npm run dev: starts a chain inside this process, then the site on top of it. Nothing to set up.
// npm run dev -- --port 4000        another port
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(root);
if (Number(process.versions.node.split('.')[0]) < 20) {
  console.error(`Node.js 20.9 or newer is needed. This is ${process.version}.`);
  process.exit(1);
}
const arg = process.argv.indexOf('--port');
const wanted = Number(arg > 0 ? process.argv[arg + 1] : process.env.PORT) || 3000;
const free = (port) => new Promise((ok) => { const s = net.createServer().once('error', () => ok(false)).once('listening', () => s.close(() => ok(true))).listen(port); });
let port = wanted;
while (!(await free(port))) port++;

const t0 = Date.now();
const { startWorld } = await import('../lib/chain/start.js');
const { serveRpc } = await import('../lib/chain/local.js');
const { chain, dep } = await startWorld({ log: (m) => console.log('  ' + m) });
const rpc = await serveRpc(chain);
const dir = path.join(root, '.local');
fs.mkdirSync(dir, { recursive: true });
const file = path.join(dir, 'deployment.json');
fs.writeFileSync(file, JSON.stringify({ ...dep, mode: 'local', rpcUrl: rpc.url }));
fs.writeFileSync(path.join(dir, 'rpc.json'), JSON.stringify({ url: rpc.url }));
console.log(`  local chain started in ${((Date.now() - t0) / 1000).toFixed(1)}s. No keys, no faucet, no internet needed.\n`);

const next = createRequire(import.meta.url).resolve('next/dist/bin/next');
const production = process.argv.includes('--built');
const child = spawn(process.execPath, [next, production ? 'start' : 'dev', '-p', String(port)], { stdio: 'inherit', env: { ...process.env, DERBY_LOCAL_FILE: file, DERBY_ROOT: root, TESTNET_DEPLOYER_KEY: '', NEXT_TELEMETRY_DISABLED: '1' } });
console.log(`  Traders Derby: http://localhost:${port}\n`);
const stop = () => { fs.rmSync(path.join(dir, 'rpc.json'), { force: true }); child.kill(); process.exit(); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
child.on('exit', (code) => { fs.rmSync(path.join(dir, 'rpc.json'), { force: true }); process.exit(code ?? 0); });
