/** The contests a visitor sees: one open for entry, one still filling its prize, practice rounds waiting. */
export async function openContests(s, ready, { step = (_, fn) => fn(), log = () => {} } = {}) {
  await step('sprint', () => s.newSprint());
  const t = s.dep.terms.weekend;
  await step('weekend', () => s.createContest(s.dep.coins.MOCHI.vault, { ...t, stake: BigInt(t.stake), fee: BigInt(t.fee), prize: BigInt(t.prize) }));
  for (let i = 0; i < ready; i++) await step('practice ' + i, () => s.preparePractice());
  log(`contests open, ${ready} practice rounds waiting for a 12th player`);
}
