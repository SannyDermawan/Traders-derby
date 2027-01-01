// The first account of the public "test test test ... junk" phrase that every Ethereum toolkit prints.
// Everybody knows this key. It is used only on the chain inside `npm run dev`, never on a public network.
import { mnemonicToAccount } from 'viem/accounts';
import { keccak256, stringToHex } from 'viem';
export const LOCAL_ACCOUNT = mnemonicToAccount('test test test test test test test test test test test junk');
export const LOCAL_SECRET = keccak256(stringToHex('Traders Derby local chain, public value'));
