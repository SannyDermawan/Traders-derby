// The two sets of amounts. Nothing else in the code hard-codes a size: pages read these from the chain.
import { parseEther } from 'viem';
const e = (x) => parseEther(x).toString();
const HOUR = 3600;

export const LOCAL = {
  liquidityMultiple: 200,
  coupons: { big: e('0.01'), small: e('0.001') },
  coin: { raise: '18', supply: '5000000', sale: '4000000' },
  terms: {
    practice: { stake: e('0.01'), fee: e('0.001'), prize: e('0.001'), registrationSeconds: 14 * 24 * HOUR, openingSeconds: 300, tradingSeconds: 60, minPlayers: 12, maxPlayers: 12 },
    sprint: { stake: e('0.01'), fee: e('0.001'), prize: e('0.5'), registrationSeconds: 14 * HOUR, openingSeconds: 12 * HOUR, tradingSeconds: 24 * HOUR, minPlayers: 12, maxPlayers: 200 },
    weekend: { stake: e('0.01'), fee: e('0.001'), prize: e('1.2'), registrationSeconds: 24 * HOUR, openingSeconds: 12 * HOUR, tradingSeconds: 24 * HOUR, minPlayers: 12, maxPlayers: 200 },
    cup: { stake: e('0.01'), fee: e('0.001'), prize: e('0.5'), registrationSeconds: HOUR, openingSeconds: HOUR, tradingSeconds: 90, minPlayers: 12, maxPlayers: 37 },
  },
  // pool: BNB kept in the coin's curve. wash: our own buys and sells that fill the prize through the real 1% tax.
  coins: {
    TOAST: { name: 'Toast', pool: e('2.3'), pot: e('0.5'), wash: e('10') },
    KITE: { name: 'Kite', pool: e('2.3'), pot: e('0.55'), wash: e('10') },
    MOCHI: { name: 'Mochi', pool: e('1.4'), pot: e('0.71'), wash: e('10') },
  },
  // How far the market bot moves the pool, in BNB.
  market: { practice: e('0.7'), cup: e('0.9') },
  simulate: { volume: e('10'), size: e('2.5') },
  cup: { toMain: 5 },
  demoFund: e('0.05'),
  readyRounds: 2,
};

// Twenty times smaller, so one faucet claim (0.3 tBNB) is enough for the whole setup.
export const TESTNET = {
  ...LOCAL,
  needed: '0.295', // the rehearsal had at most 0.287 in use
  coupons: { big: e('0.0005'), small: e('0.00005') },
  coin: { raise: '0.9', supply: '250000', sale: '200000' },
  terms: {
    practice: { ...LOCAL.terms.practice, stake: e('0.0005'), fee: e('0.00005'), prize: e('0.00005') },
    sprint: { ...LOCAL.terms.sprint, stake: e('0.0005'), fee: e('0.00005'), prize: e('0.0025') },
    weekend: { ...LOCAL.terms.weekend, stake: e('0.0005'), fee: e('0.00005'), prize: e('0.006') },
    cup: { ...LOCAL.terms.cup, stake: e('0.0005'), fee: e('0.00005'), prize: e('0.0025'), tradingSeconds: 150 },
  },
  coins: {
    TOAST: { name: 'Toast', pool: e('0.105'), pot: e('0.0025'), wash: e('0.025') },
    KITE: { name: 'Kite', pool: e('0.105'), pot: e('0.004'), wash: e('0.025') },
    MOCHI: { name: 'Mochi', pool: e('0.025'), pot: e('0.001'), wash: e('0.025') },
  },
  market: { practice: e('0.02'), cup: e('0.03') },
  simulate: { volume: e('0.1'), size: e('0.025') },
  demoFund: e('0.0015'),
  readyRounds: 2,
};
