// Makes the testnet deployer wallet on this computer.
// The private key goes into .wallet/ (gitignored) and is never printed or sent anywhere.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { createPublicClient, formatEther, http } from 'viem';
import { bscTestnet } from 'viem/chains';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '.wallet');
const file = path.join(dir, 'deployer.json');

let address;
if (fs.existsSync(file)) {
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  address = privateKeyToAccount(saved.privateKey).address;
  console.log('You already have a testnet wallet. Nothing was changed.');
} else {
  const privateKey = generatePrivateKey();
  address = privateKeyToAccount(privateKey).address;
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  fs.writeFileSync(
    file,
    JSON.stringify({ note: 'BSC TESTNET ONLY. Never send real BNB here. Never share this file.', address, privateKey }, null, 2),
    { mode: 0o600, flag: 'wx' },
  );
  console.log('New testnet wallet created.');
}

console.log('\n  Address: ' + address);
console.log('  Key:     saved in ' + file);
console.log('           (git ignores this folder. Back it up, and never share it.)');

try {
  const client = createPublicClient({
    chain: bscTestnet,
    transport: http('https://bsc-testnet.publicnode.com', { timeout: 8000, retryCount: 1 }),
  });
  console.log('  Balance: ' + formatEther(await client.getBalance({ address })) + ' tBNB on BSC testnet');
} catch {
  console.log('  Balance: could not reach BSC testnet right now');
}
console.log('\nSend only test BNB (tBNB) to this address. It is not for real money.');
