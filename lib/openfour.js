// Our own copy of OpenFour, and launching a coin on it.
//
// Why a copy: the public OpenFour Core on BSC testnet only accepts coins signed by Four.meme's own
// server. OpenFour documents a way for developers to run their own set: new proxies that reuse the
// public implementations (four-meme-community/openfour-docs, developer/fork-deploy). This file does
// the same steps with viem, for the one coin type we use (Bonding Tax V1). It is a copy for testing
// and is not run or endorsed by Four.meme.
import { encodeAbiParameters, encodeFunctionData, encodePacked, getAddress, keccak256, maxUint256, parseAbi, parseAbiParameters, parseEther, parseEventLogs, parseUnits, stringToHex, zeroAddress, zeroHash } from 'viem';
import contracts from './contracts.json' with { type: 'json' };

export const SOURCE = {
  registry: '0xE5014c0616e528B0ABF7CC120A58032c1FbE7060',
  feeRouter: '0x5BEA99298A6E731897ef2516EafC1f0289e0cc87',
  core: '0xd6DAC7815A3B007822E0829bcDB3f193041285Db',
  createDeployer: '0x8B67c37f17856B13Ff86A33Cc5386bC0A589D37B',
  tools: '0xdECbE01E91A3c0Abf841d3E32c1587a3b62E38c6',
};
export const WBNB = '0xae13d989daC2f0dEbFf460aC112a837C89BAa7cd';
export const PANCAKE_ROUTER = '0xD99D1c33F9fC3444f8101754aBC46c52416550D1';
export const BONDING_TAX_V1 = 1778027615723n;
const id = (s) => keccak256(stringToHex(s));
const FORWARD_VAULT = id('SafuSkill.ForwardVault.v1');
const IMPL_SLOT = '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';
const MODULES = [['TOKEN_TAX', 0], ['VAULT_TAX_BONDING', 1], ['CURVE_BONDING', 2], ['TRADE_TAX_BONDING', 3], ['MIGRATE_BONDING_TAX', 4]];

const META = '(bytes32 moduleId, string version, string name, string description, address author, uint16 feeShareBps)';
const PRESET = '(uint256 id, string name, string description, string version, bool active, bool createEnabled, address validator, bytes32 tokenModuleId, bytes32 vaultModuleId, bytes32 curveModuleId, bytes32 tradeModuleId, bytes32 migrateModuleId, bytes32 tokenImplId, bytes32 customDataId, address author)';
const FEE = '(uint16 protocolFeeBps, uint16 developerFeePoolBps, uint16 maxProtocolDevFeeBps, uint16 maxTaxBps, uint8 maxTaxTiers, uint256 partnerProtocolShareBps, uint256 p2, uint256 p3, uint256 p4, uint256 p5, uint256 p6)';
const PRESET_FEE = '(uint16 protocolFeeBps, uint16 developerFeePoolBps, uint16 maxProtocolDevFeeBps, uint16 maxTaxBps, uint8 maxTaxTiers, bool active, uint256 partnerProtocolShareBps)';
const PARAM = '(string name, string abiType, uint8 decimals, bool optional, string title, string defaultValue, string hint, string minValue, string maxValue)';
const SCHEMA = `(string kind, uint8 version, ${PARAM}[] params)`;
const ESTIMATE = '(uint256 curveQuote, uint256 totalFee, uint256 userPays, uint256 userReceives, uint256 tokenAmount, uint256 executionPrice)';

export const abi = {
  registry: parseAbi([
    'function initialize()',
    `function getModule(bytes32) view returns ((address beacon, uint8 kind, ${META} metadata, bool active))`,
    'function getModuleImplementation(bytes32) view returns (address)',
    `function getPreset(uint256) view returns (${PRESET})`,
    'function getTokenImpl(bytes32) view returns ((address implementation, string version))',
    'function taxVaultRegistry() view returns (address)',
    'function setTaxVaultRegistry(address)',
    'function setOpenFourCore(address)',
    'function setOpenFourTool(address)',
    'function setCreateDeployer(address)',
    `function upsertModule(bytes32 key, address implementation, uint8 kind, ${META} metadata, bool active)`,
    'function upsertTokenImpl(bytes32 id, address implementation, string version)',
    `function upsertPreset(${PRESET} preset)`,
  ]),
  feeRouter: parseAbi([
    'function initialize(address registry, address treasury)',
    'function setCore(address)',
    `function feeConfig() view returns (uint16 protocolFeeBps, uint16 developerFeePoolBps, uint16 maxProtocolDevFeeBps, uint16 maxTaxBps, uint8 maxTaxTiers, uint256 partnerProtocolShareBps, uint256 p2, uint256 p3, uint256 p4, uint256 p5, uint256 p6)`,
    `function setFeeConfig(${FEE} cfg)`,
    'function presetFeeConfig(uint256) view returns (uint16 protocolFeeBps, uint16 developerFeePoolBps, uint16 maxProtocolDevFeeBps, uint16 maxTaxBps, uint8 maxTaxTiers, bool active, uint256 partnerProtocolShareBps)',
    `function setPresetFeeConfig(uint256 id, ${PRESET_FEE} cfg)`,
  ]),
  core: parseAbi([
    'function initialize(address registry, address feeRouter, address wrappedNative, address signer)',
    'function createToken(bytes createArgs, bytes signature) payable returns (address)',
    'function buyByBudget(address token, uint256 maxPay, uint256 minOut, uint256 options, bytes proof) payable',
    'function sell(address token, uint256 amount, uint256 minReceive, uint256 options, bytes proof)',
    'function signer() view returns (address)',
    'event TokenCreated(uint256 requestId, uint256 indexed presetId, address indexed creator, address indexed token, string name, string symbol, uint256 maxSupply, uint256 saleAmount, uint256 raiseAmount, uint256 initialPrice, address quoteAsset, address vault, address curveModule, address tradeModule, address migrateModule, address customData, address tokenModule, string tokenMetaUri, uint256 flags, bytes encodedTags)',
  ]),
  deployer: parseAbi(['function initialize(address registry)', 'function setCore(address)']),
  tools: parseAbi([
    'function initialize(address core)',
    `function getPresetEncodeSchemas(uint256) view returns (${SCHEMA}, ${SCHEMA}, ${SCHEMA}, ${SCHEMA}, ${SCHEMA}, ${SCHEMA})`,
    `function estimateSell(address token, address trader, uint256 amount, uint256 options, bytes proof) returns (${ESTIMATE})`,
    `function estimateBuyByBudget(address token, address trader, uint256 budget, uint256 options, bytes proof) returns (${ESTIMATE})`,
  ]),
  token: parseAbi([
    'function name() view returns (string)',
    'function symbol() view returns (string)',
    'function founder() view returns (address)',
    'function sellFeeRate() view returns (uint256)',
    'function dispatchTax()',
    'function balanceOf(address) view returns (uint256)',
    'function transfer(address, uint256) returns (bool)',
    'function approve(address, uint256) returns (bool)',
  ]),
  forwardVault: parseAbi(['function clonedVault() view returns (address)']),
  curveVault: parseAbi(['function phase() view returns (uint8)', 'function totalRaised() view returns (uint256)', 'function remainingForSale() view returns (uint256)']),
  wbnb: parseAbi(['function deposit() payable', 'function withdraw(uint256)', 'function approve(address, uint256) returns (bool)', 'function balanceOf(address) view returns (uint256)', 'function transfer(address, uint256) returns (bool)']),
};

async function implementationOf(ctx, proxy) {
  const raw = await ctx.pub.getStorageAt({ address: proxy, slot: IMPL_SLOT });
  const a = getAddress('0x' + raw.slice(-40));
  if (a === zeroAddress) throw new Error(proxy + ' is not the proxy we expected');
  return a;
}

/** Deploys our OpenFour set. `step(name, fn)` lets a caller resume after a failure. */
export async function copyOpenFour(ctx, step = (_, fn) => fn()) {
  const src = (k, a) => ({ address: SOURCE[k], abi: a });
  const proxy = async (k, a, args) =>
    (await ctx.deploy(contracts.ERC1967Proxy, [await implementationOf(ctx, SOURCE[k]), encodeFunctionData({ abi: a, functionName: 'initialize', args })])).address;
  const me = ctx.address;

  const registry = { address: await step('registry', () => proxy('registry', abi.registry, [])), abi: abi.registry };
  const feeRouter = { address: await step('feeRouter', () => proxy('feeRouter', abi.feeRouter, [registry.address, me])), abi: abi.feeRouter };
  const core = { address: await step('core', () => proxy('core', abi.core, [registry.address, feeRouter.address, WBNB, me])), abi: abi.core };
  const deployer = { address: await step('createDeployer', () => proxy('createDeployer', abi.deployer, [registry.address])), abi: abi.deployer };
  const tools = { address: await step('tools', () => proxy('tools', abi.tools, [core.address])), abi: abi.tools };

  const from = src('registry', abi.registry);
  const tx = (name, c, fn, args, o) => step(name, async () => (await ctx.send(c, fn, args, o)).transactionHash);
  await tx('wire1', registry, 'setOpenFourCore', [core.address]);
  await tx('wire2', registry, 'setOpenFourTool', [tools.address]);
  await tx('wire3', registry, 'setCreateDeployer', [deployer.address]);
  await tx('wire4', feeRouter, 'setCore', [core.address]);
  await tx('wire5', deployer, 'setCore', [core.address]);
  // OpenFour's deployer checks that a founder can receive BNB by sending it 1 gwei.
  await step('dust', async () => (await ctx.raw({ to: deployer.address, value: 1_000_000_000n, label: 'dust' })).transactionHash);
  const named = (fn, r) => Object.fromEntries(abi.feeRouter.find((x) => x.name === fn).outputs.map((o, i) => [o.name, r[i]]));
  await tx('fees', feeRouter, 'setFeeConfig', [named('feeConfig', await ctx.read(src('feeRouter', abi.feeRouter), 'feeConfig'))]);
  await tx('taxVaults', registry, 'setTaxVaultRegistry', [await ctx.read(from, 'taxVaultRegistry')]);
  const preset = await ctx.read(from, 'getPreset', [BONDING_TAX_V1]);
  const impl = await ctx.read(from, 'getTokenImpl', [preset.tokenImplId]);
  await tx('tokenImpl', registry, 'upsertTokenImpl', [preset.tokenImplId, impl.implementation, impl.version || '1']);
  for (const [name, kind] of MODULES) {
    const key = id(name);
    const m = await ctx.read(from, 'getModule', [key]);
    const implementation = await ctx.read(from, 'getModuleImplementation', [key]);
    await tx('module ' + name, registry, 'upsertModule', [key, implementation, kind, { ...m.metadata, moduleId: key, name, author: me }, m.active]);
  }
  await tx('preset', registry, 'upsertPreset', [{ ...preset, author: me }]);
  const pf = named('presetFeeConfig', await ctx.read(src('feeRouter', abi.feeRouter), 'presetFeeConfig', [BONDING_TAX_V1]));
  if (pf.active) await tx('presetFee', feeRouter, 'setPresetFeeConfig', [BONDING_TAX_V1, pf]);
  return { registry: registry.address, feeRouter: feeRouter.address, core: core.address, createDeployer: deployer.address, tools: tools.address };
}

/** Launches a coin whose 1% tax goes to a DerbyVault. Returns the coin and its vault. */
export async function launchCoin(ctx, { core, tools, template, config, name, symbol, raise = '1', supply = '5000000', sale = '4000000', tokenUri = '' }) {
  const vaultAbi = contracts.DerbyVault.abi;
  const cfg = vaultAbi.find((x) => x.name === 'config').outputs;
  const initData = encodeAbiParameters(cfg, [config]);
  const form = {
    founder: ctx.address,
    buyFeeRate: '100', sellFeeRate: '100', // 1% each way
    rateFounder: '100', rateHolder: '0', rateBurn: '0', rateLiquidity: '0', // all of it to the vault
    minShare: '10000',
    taxVaultTypeId: FORWARD_VAULT,
    taxVaultInitParams: encodeAbiParameters(parseAbiParameters('(address, bytes)'), [[template, initData]]),
  };
  const T = { address: tools, abi: abi.tools };
  const C = { address: core, abi: abi.core };
  const schemas = await ctx.read(T, 'getPresetEncodeSchemas', [BONDING_TAX_V1]);
  const empty = { address: zeroAddress, bool: false, string: '', bytes: '0x', bytes32: zeroHash };
  const encode = ({ params }) => {
    if (!params.length) return '0x';
    const values = params.map((p) => {
      const v = form[p.name] ?? (p.defaultValue || null);
      if (v === null) return empty[p.abiType] ?? 0n;
      if (/^u?int/.test(p.abiType)) return Number(p.decimals) ? parseUnits(v, Number(p.decimals)) : BigInt(v);
      return p.abiType === 'bool' ? v === 'true' : v;
    });
    return encodeAbiParameters([{ type: 'tuple', components: params.map((p) => ({ type: p.abiType })) }], [values]);
  };
  const now = (await ctx.pub.getBlock()).timestamp;
  const args = encodeAbiParameters(
    parseAbiParameters('(uint256, uint256, uint256, uint256, uint256, bool, address, (string, string, string, uint256, uint256, uint256, address, bytes32, bytes, bytes, bytes, bytes, bytes, bytes))'),
    [[BigInt(Date.now()) * 1000n + BigInt(Math.floor(Math.random() * 1000)), BONDING_TAX_V1, now + 3600n, 0n, 0n, false, zeroAddress,
      [name, symbol, tokenUri, parseEther(supply), parseEther(sale), parseEther(raise), WBNB, zeroHash, ...schemas.map(encode)]]],
  );
  const digest = keccak256(encodePacked(['string', 'uint256', 'address', 'bytes32'], ['createOpenFourToken', 97n, ctx.address, keccak256(args)]));
  const signature = await ctx.account.signMessage({ message: { raw: digest } });
  const receipt = await ctx.send(C, 'createToken', [args, signature]);
  const { token, vault: curveVault } = parseEventLogs({ abi: abi.core, logs: receipt.logs, eventName: 'TokenCreated' })[0].args;
  const founder = await ctx.read({ address: token, abi: abi.token }, 'founder');
  const vault = await ctx.read({ address: founder, abi: abi.forwardVault }, 'clonedVault');
  return { token, vault, curveVault, hash: receipt.transactionHash };
}

export async function sellCoin(ctx, { core, token, amount }) {
  await ctx.send({ address: token, abi: abi.token }, 'approve', [core, amount]);
  return ctx.send({ address: core, abi: abi.core }, 'sell', [token, amount, 1n, 0n, '0x']);
}

/** Wraps BNB, buys the coin with it. Used to fill a test coin's pool. */
export async function buyCoin(ctx, { core, token, amount }) {
  const w = { address: WBNB, abi: abi.wbnb };
  await ctx.send(w, 'deposit', [], { value: amount });
  await ctx.send(w, 'approve', [core, maxUint256]);
  return ctx.send({ address: core, abi: abi.core }, 'buyByBudget', [token, amount, 0n, 0n, '0x']);
}
