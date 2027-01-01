// A thin wrapper around viem used by every script and by the relayer:
// explicit gas, wait for the receipt, fail loudly, count gas.
import { createPublicClient, createWalletClient, custom, decodeErrorResult, encodeDeployData, encodeFunctionData, getContractAddress, http, parseAbi } from 'viem';
import { bscTestnet } from 'viem/chains';

export const CHAIN_ID = 97;
export const GAS_PRICE = 100_000_000n; // 0.1 gwei, what BSC testnet accepts

// Chain 97 only. Mainnet (56) is refused here, so no code path can reach it.
export async function assertTestnet(client) {
  const id = await client.getChainId();
  if (id !== CHAIN_ID) throw new Error(`Wrong network (chain ${id}). Traders Derby runs on BSC testnet (97) or the local chain only.`);
}

export function transportFor({ rpcUrl, provider }) {
  if (provider) return custom(provider, { retryCount: 0 });
  return http(rpcUrl, { timeout: 20_000, retryCount: 3 });
}

export function publicClient(opts) {
  return createPublicClient({ chain: bscTestnet, transport: transportFor(opts), pollingInterval: opts.pollingInterval ?? (opts.provider || /127\.0\.0\.1|localhost/.test(opts.rpcUrl ?? '') ? 60 : 700), cacheTime: 0 });
}

const REVERT = parseAbi(['error Error(string)', 'error Panic(uint256)']);
export function reasonOf(e) {
  const walk = [];
  for (let x = e; x; x = x.cause) {
    walk.push(x);
    const data = typeof x.data === 'string' ? x.data : (x.data?.data ?? x.raw);
    if (typeof data === 'string' && data.startsWith('0x') && data.length > 10)
      try {
        return String(decodeErrorResult({ abi: REVERT, data }).args[0]);
      } catch {
        return 'reverted with ' + data.slice(0, 10);
      }
  }
  const last = walk.find((x) => x.reason) ?? walk[walk.length - 1] ?? e;
  return String(last?.reason || last?.details || last?.shortMessage || last?.message || e);
}

export function context({ account, gasPrice = GAS_PRICE, onTx, ...conn }) {
  const pub = conn.client ?? publicClient(conn);
  const wallet = createWalletClient({ account, chain: bscTestnet, transport: transportFor(conn) });
  const ctx = { pub, account, provider: conn.provider, rpcUrl: conn.rpcUrl, address: account.address, gasUsed: 0n, txs: 0, gasPrice };

  // viem would estimate, sign and send. We do it in order with a local nonce so several sends can be in flight.
  let nonce = null;
  let queue = Promise.resolve();
  const inOrder = (fn) => (queue = queue.then(fn, fn));

  ctx.raw = async ({ to, data, value = 0n, gas, label = 'tx' }) => {
    const hash = await inOrder(async () => {
      if (!gas) {
        const est = await pub.estimateGas({ account: account.address, to, data, value, gasPrice });
        gas = (est * 125n) / 100n + 20_000n;
      }
      // Another server instance may use the same number first. Nothing was sent then, so read it again.
      for (let tries = 0; ; tries++) {
        nonce ??= await pub.getTransactionCount({ address: account.address, blockTag: 'pending' });
        try {
          const h = await wallet.sendTransaction({ to, data, value, gas, gasPrice, nonce, type: 'legacy' });
          nonce++;
          return h;
        } catch (e) {
          nonce = null;
          if (tries >= 5 || !/nonce|replacement|already known/i.test(`${e.message} ${e.details ?? ''}`)) throw e;
          await new Promise((f) => setTimeout(f, 150 + Math.random() * 400));
        }
      }
    });
    const receipt = await pub.waitForTransactionReceipt({ hash, timeout: 90_000 });
    ctx.gasUsed += receipt.gasUsed;
    ctx.txs++;
    onTx?.(label, receipt);
    if (receipt.status !== 'success') throw new Error(`${label} failed on chain (${hash})`);
    return receipt;
  };
  ctx.send = (c, functionName, args = [], o = {}) =>
    ctx.raw({ to: c.address, data: encodeFunctionData({ abi: c.abi, functionName, args }), label: functionName, ...o });
  ctx.read = (c, functionName, args = [], o = {}) => pub.readContract({ address: c.address, abi: c.abi, functionName, args, ...o });
  ctx.call = async (c, functionName, args = [], o = {}) =>
    (await pub.simulateContract({ address: c.address, abi: c.abi, functionName, args, account: account.address, ...o })).result;
  ctx.deploy = async ({ abi, bytecode }, args = [], o = {}) => {
    const r = await ctx.raw({ data: encodeDeployData({ abi, bytecode, args }), label: 'deploy', ...o });
    return { address: r.contractAddress ?? getContractAddress({ from: account.address, nonce: BigInt(r.nonce ?? 0) }), abi, receipt: r };
  };
  return ctx;
}
