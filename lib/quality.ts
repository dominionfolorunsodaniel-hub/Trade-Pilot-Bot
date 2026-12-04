/** Capital-protection filter. It rejects weak setups; it cannot make any trade profitable. */
export function quality(s: { score: number; entryLow: number; entryHigh: number; stop: number; targets: number[] }, costR = 0.1) {
  const entry = (s.entryLow + s.entryHigh) / 2, risk = Math.abs(entry - s.stop);
  const netRR = risk > 0 && s.targets.length ? Math.round((Math.abs(s.targets[0] - entry) / risk - costR) * 100) / 100 : 0;
  const pass = s.score >= 70 && netRR >= 1.5;
  return { netRR, pass, label: pass ? "Passes the protection filter (practise it first)" : "Skip: score below 70 or reward too small for the risk" };
}
