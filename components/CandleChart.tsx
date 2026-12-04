type C = { t: number; o: number; h: number; l: number; c: number };
export type Level = { label: string; price: number; color: string };

/** Dependency-free candlestick chart drawn as SVG. */
export function CandleChart({ candles, levels }: { candles: C[]; levels: Level[] }) {
  const W = 640, H = 340, R = 74;
  const prices = [...candles.flatMap((c) => [c.h, c.l]), ...levels.map((l) => l.price)];
  const hi = Math.max(...prices), lo = Math.min(...prices), pad = (hi - lo) * 0.05 || hi * 0.001;
  const y = (p: number) => ((hi + pad - p) / (hi - lo + 2 * pad)) * H;
  const step = (W - R) / candles.length;
  const f = (p: number) => p.toFixed(p >= 100 ? 2 : 5);
  const last = candles[candles.length - 1];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Candlestick chart">
      {candles.map((c, i) => { const col = c.c >= c.o ? "#45d6a0" : "#ff6d7d", x = i * step + step / 2; return (
        <g key={c.t} stroke={col} fill={col}><line x1={x} x2={x} y1={y(c.h)} y2={y(c.l)} /><rect x={x - step * 0.35} width={step * 0.7} y={y(Math.max(c.o, c.c))} height={Math.max(1, Math.abs(y(c.o) - y(c.c)))} /></g>); })}
      {[...levels, { label: "Last", price: last.c, color: "#6da8ff" }].map((l) => (
        <g key={l.label}><line x1={0} x2={W - R} y1={y(l.price)} y2={y(l.price)} stroke={l.color} strokeDasharray="5 4" />
          <text x={W - R + 3} y={y(l.price) + 3} fill={l.color} fontSize="10">{l.label} {f(l.price)}</text></g>))}
    </svg>
  );
}
