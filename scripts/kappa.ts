/** Cohen's kappa for two raters over the same items (labels compared as strings). */
export function cohensKappa(a: string[], b: string[]): { kappa: number | null; observed: number; expected: number; n: number } {
  if (a.length !== b.length) throw new Error("rating lists differ in length");
  const n = a.length;
  if (!n) return { kappa: null, observed: 0, expected: 0, n };
  const cats = [...new Set([...a, ...b])];
  const observed = a.filter((x, i) => x === b[i]).length / n;
  const expected = cats.reduce((s, c) => s + (a.filter((x) => x === c).length / n) * (b.filter((x) => x === c).length / n), 0);
  const kappa = expected === 1 ? (observed === 1 ? 1 : null) : (observed - expected) / (1 - expected);
  return { kappa, observed, expected, n };
}
