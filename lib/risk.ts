/** Position size so that hitting the stop loses about riskPct of the account (fees and slippage excluded). */
export function positionSize(balance: number, riskPct: number, entry: number, stop: number) {
  if (![balance, riskPct, entry, stop].every((n) => Number.isFinite(n) && n > 0) || riskPct > 100 || entry === stop) return null;
  const riskAmount = (balance * riskPct) / 100;
  const units = riskAmount / Math.abs(entry - stop);
  return { riskAmount, units, positionValue: units * entry, exceedsBalance: units * entry > balance };
}
