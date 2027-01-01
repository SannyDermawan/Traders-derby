// Compiles contracts/ with the solc npm package, so no Foundry is needed.
// Writes lib/contracts.json, which is committed: running the site never compiles anything.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const POSEIDON = '0x3333333C0A88F9BE4fd23ed0536F9B6c427e3B93'; // official PoseidonT3, same address on every chain
const KEEP = ['DerbyVault', 'Contest', 'ContestAccount', 'EntryPool', 'PayoutPool', 'Batcher', 'Lens', 'Semaphore', 'SemaphoreVerifier', 'ERC1967Proxy'];

export function compile({ dir = path.join(root, 'contracts'), only = KEEP, patch = {} } = {}) {
  const solc = require('solc');
  const sources = {};
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.sol')))
    sources['contracts/' + f] = { content: patch[f] ?? fs.readFileSync(path.join(dir, f), 'utf8') };
  const input = {
    language: 'Solidity',
    sources,
    settings: {
      optimizer: { enabled: true, runs: 200 },
      viaIR: true,
      evmVersion: 'cancun',
      libraries: { 'poseidon-solidity/PoseidonT3.sol': { PoseidonT3: POSEIDON } },
      outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object', 'evm.deployedBytecode.object'] } },
    },
  };
  const out = JSON.parse(
    solc.compile(JSON.stringify(input), {
      import: (p) => {
        try {
          return { contents: fs.readFileSync(path.join(root, 'node_modules', p), 'utf8') };
        } catch {
          return { error: 'not found: ' + p };
        }
      },
    }),
  );
  const errors = (out.errors ?? []).filter((e) => e.severity === 'error');
  if (errors.length) throw new Error(errors.map((e) => e.formattedMessage).join('\n'));
  const result = {};
  for (const file of Object.values(out.contracts))
    for (const [name, c] of Object.entries(file))
      if (only.includes(name)) {
        if (/__\$/.test(c.evm.bytecode.object)) throw new Error(name + ' has an unlinked library');
        result[name] = { abi: c.abi, bytecode: '0x' + c.evm.bytecode.object, size: c.evm.deployedBytecode.object.length / 2 };
      }
  return result;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const t = Date.now();
  // --ours skips the third-party contracts, which are slow to compile and never change.
  const ours = process.argv.includes('--ours');
  const file = path.join(root, 'lib', 'contracts.json');
  const before = ours ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  const r = compile(ours ? { patch: { 'Libraries.sol': '// SPDX-License-Identifier: MIT\npragma solidity 0.8.28;' } } : {});
  fs.writeFileSync(file, JSON.stringify({ ...before, ...Object.fromEntries(Object.entries(r).map(([k, v]) => [k, { abi: v.abi, bytecode: v.bytecode }])) }));
  for (const [k, v] of Object.entries(r)) console.log(k.padEnd(18), v.size, 'bytes');
  console.log('compiled in', ((Date.now() - t) / 1000).toFixed(1) + 's');
}
