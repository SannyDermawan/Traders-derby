// A BSC-testnet-like chain inside this Node process (Hardhat's simulated network).
// It starts from a small recorded copy of the public OpenFour, WBNB and PancakeSwap contracts,
// so the local site runs the same bytecode as BSC testnet with no RPC, key or faucet.
import fs from 'node:fs';
import http from 'node:http';
import zlib from 'node:zlib';
import { createHardhatRuntimeEnvironment } from 'hardhat/hre';

const FIXTURE = new URL('./fixture.json.gz', import.meta.url);

export async function startLocalChain({ forkUrl, forkBlock, interval = 1000, fixture = true, startAt } = {}) {
  const hre = await createHardhatRuntimeEnvironment({
    chainDescriptors: { 97: { name: 'BSC testnet', hardforkHistory: { cancun: { blockNumber: 0 } } } },
    networks: {
      local: {
        type: 'edr-simulated',
        chainType: 'generic',
        chainId: 97,
        hardfork: 'cancun',
        gasPrice: 0n,
        initialBaseFeePerGas: 0,
        blockGasLimit: 120_000_000n,
        allowBlocksWithSameTimestamp: true,
        mining: { auto: true, interval },
        ...(startAt ? { initialDate: startAt } : {}),
        ...(forkUrl ? { forking: { url: forkUrl, blockNumber: forkBlock } } : {}),
      },
    },
  });
  const { provider } = await hre.network.create({ network: 'local' });
  const request = (method, params = []) => provider.request({ method, params });
  if (!forkUrl && fixture) {
    const state = JSON.parse(zlib.gunzipSync(fs.readFileSync(FIXTURE)));
    for (const [address, a] of Object.entries(state.accounts)) {
      if (a.code) await request('hardhat_setCode', [address, a.code]);
      if (a.balance) await request('hardhat_setBalance', [address, a.balance]);
      for (const [slot, value] of Object.entries(a.storage ?? {})) await request('hardhat_setStorageAt', [address, slot, value]);
    }
  }
  return {
    provider,
    request,
    fund: (address, wei) => request('hardhat_setBalance', [address, '0x' + wei.toString(16)]),
    skip: async (seconds) => {
      await request('evm_increaseTime', [seconds]);
      await request('evm_mine');
    },
  };
}

// JSON-RPC over HTTP on this computer only, for the Next.js process.
// Admin methods (setBalance and friends) are not reachable from outside this process.
export function serveRpc(chain, port = 0) {
  const ok = /^(eth|net|web3)_/;
  const one = async ({ id, method, params }) => {
    try {
      if (!ok.test(method)) throw Object.assign(new Error('method not available'), { code: -32601 });
      return { jsonrpc: '2.0', id, result: await chain.request(method, params) };
    } catch (e) {
      return { jsonrpc: '2.0', id, error: { code: e.code ?? -32000, message: e.message, data: e.data } };
    }
  };
  const server = http.createServer(async (req, res) => {
    let body = '';
    for await (const c of req) body += c;
    try {
      const q = JSON.parse(body);
      const r = Array.isArray(q) ? await Promise.all(q.map(one)) : await one(q);
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify(r));
    } catch {
      res.statusCode = 400;
      res.end();
    }
  });
  return new Promise((done, fail) => {
    server.once('error', fail);
    server.listen(port, '127.0.0.1', () => done({ url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() }));
  });
}
