// Shared by the relayer and the in-browser simulation.
export const BOTS = [
  ['PixelWolf', 'white'], ['MintGhost', 'blue'], ['LoudFern', 'black'], ['SaltyMoth', 'green'], ['TinyComet', 'bone'], ['OldRadish', 'white'],
  ['BoldHeron', 'blue'], ['QuietMango', 'green'], ['RustyKoi', 'orange'], ['DuskPanda', 'black'], ['PaperCrow', 'bone'],
];

/** A smooth curve through 0 at both ends. x runs from 0 to 1, the contest address picks its shape. */
export function marketPath(x, h) {
  const bit = (n) => Number((h >> BigInt(n * 16)) & 0xffffn) / 65535;
  const edge = Math.min(1, Math.min(x, 1 - x) * 8);
  const a = Math.sin((1.3 + bit(0)) * 2 * Math.PI * x + bit(1) * 6.28);
  const b = Math.sin((3 + 2 * bit(2)) * 2 * Math.PI * x + bit(3) * 6.28);
  return Math.max(0, edge) * (0.75 * a + 0.35 * b);
}

