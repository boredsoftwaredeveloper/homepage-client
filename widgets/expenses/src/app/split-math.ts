/**
 * Client-side preview of how an expense will be divided.
 * The server is the source of truth and uses the same largest-remainder method,
 * so the numbers shown here match what gets stored.
 */

export function toMinor(amount: number, digits: number): number {
  return Math.round(amount * 10 ** digits);
}

export function fromMinor(minor: number, digits: number): number {
  return minor / 10 ** digits;
}

/** Divides totalMinor in proportion to weights; the parts always add up to the total exactly. */
export function allocate(totalMinor: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (weights.length === 0 || sum <= 0) return weights.map(() => 0);

  const exact = weights.map((w) => (totalMinor * w) / sum);
  const parts = exact.map((x) => Math.floor(x + 1e-9));
  let remainder = totalMinor - parts.reduce((a, b) => a + b, 0);

  const order = exact
    .map((x, i) => ({ i, frac: x - Math.floor(x + 1e-9) }))
    .sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (let k = 0; remainder > 0 && k < order.length; k++, remainder--) parts[order[k].i] += 1;
  return parts;
}
