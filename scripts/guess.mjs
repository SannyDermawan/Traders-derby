// How often can a stranger find the winner's main wallet from amounts alone?
// Arithmetic only, no blockchain. Deposit 0.010 BNB, smallest piece 0.001 BNB, prize 0.50 BNB.
// The guesser knows every player's main wallet, every final balance, and what each main wallet received,
// and picks the wallet that received the most. Timing, network addresses and habits are NOT modelled.
//   node scripts/guess.mjs
let seed = 13;
const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647; // fixed, so everyone gets the same table
const ROUNDS = 20_000, ALIKE = 10;
console.log('players  others who withdraw  all to main wallet  only the safe amount  average safe amount');
for (const n of [12, 20, 37, 100])
  for (const share of [1, 0.5]) {
    let all = 0, safe = 0, sent = 0;
    for (let k = 0; k < ROUNDS; k++) {
      const pieces = Array.from({ length: n }, () => Math.floor(10 * (0.5 + 1.1 * random())));
      const winner = pieces.indexOf(Math.max(...pieces));
      pieces[winner] += 500;
      const active = pieces.map((_, i) => i === winner || random() < share);
      // The largest amount that at least 10 other players also have.
      const limit = pieces.map((x, i) => Math.min(x, pieces.filter((_, j) => j !== i).sort((a, b) => b - a)[ALIKE - 1] ?? 0));
      const hit = (got) => { const top = Math.max(...got); return top > 0 && got[winner] === top ? 1 / got.filter((x) => x === top).length : 0; };
      all += hit(pieces.map((x, i) => (active[i] ? x : 0)));
      safe += hit(limit.map((x, i) => (active[i] ? x : 0)));
      sent += limit[winner];
    }
    const pc = (x) => ((100 * x) / ROUNDS).toFixed(1) + '%';
    console.log(String(n).padStart(7), (share * 100 + '%').padStart(20), pc(all).padStart(19), pc(safe).padStart(21), ((sent / ROUNDS / 1000).toFixed(4) + ' BNB').padStart(20));
  }
