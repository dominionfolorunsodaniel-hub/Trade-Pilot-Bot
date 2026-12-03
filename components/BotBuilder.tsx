"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { OptionDef } from "../lib/strategies/types";

export type BuilderProps = {
  mode: "wizard" | "analyze";
  providers: { id: string; label: string; configured: boolean; markets: string[]; notes: string }[];
  instruments: { symbol: string; provider: string; market: string; locked: boolean; needPlan: string }[];
  timeframes: { value: string; allowed: boolean }[];
  strategies: { slug: string; name: string; description: string; instructions: string; minPlan: string; locked: boolean; enabled: boolean; options: OptionDef[] }[];
  maxInstruments: number; minScan: number;
  canAuto: boolean; connections: { id: string; label: string; environment: string }[];
};

type SetupResult = { strategy: string; direction: string; zoneType: string; entryLow: number; entryHigh: number; stop: number; targets: number[]; rewardRisk: number; score: number; factors: { name: string; points: number; max: number; met: boolean }[]; reasons: string[]; invalidation: string };
type Out = { outcome?: string; notes?: string[]; setup?: SetupResult; explanation?: string | null; dataTimestamp?: string; result?: Record<string, any> };

const n = (x: number) => (Math.abs(x) >= 1000 ? x.toFixed(2) : Math.abs(x) >= 10 ? x.toFixed(3) : x.toFixed(5));

export function BotBuilder(p: BuilderProps) {
  const router = useRouter();
  const wizard = p.mode === "wizard";
  const steps = wizard ? ["Platform", "Instruments", "Timeframes", "Strategy", "Risk & scanning", "Review"] : ["Platform", "Instrument", "Timeframe", "Strategy", "Risk"];
  const [step, setStep] = useState(0);
  const firstProvider = p.providers.find((x) => x.configured) ?? p.providers[0];
  const [provider, setProvider] = useState(firstProvider?.id ?? "");
  const [symbols, setSymbols] = useState<string[]>([]);
  const [tfs, setTfs] = useState<string[]>([]);
  const [strategy, setStrategy] = useState((p.strategies.find((s) => s.slug === "auto" && !s.locked && s.enabled) ?? p.strategies.find((s) => !s.locked && s.enabled))?.slug ?? "");
  const strat = p.strategies.find((s) => s.slug === strategy);
  const [settings, setSettings] = useState<Record<string, string | number>>({});
  const [risk, setRisk] = useState({ rewardRisk: 2, stopBufferAtr: 0.2, minScore: 60 });
  const [name, setName] = useState("");
  const [scan, setScan] = useState(Math.max(p.minScan, 60));
  const [execMode, setExecMode] = useState<"alerts" | "auto">("alerts");
  const [connectionId, setConnectionId] = useState(p.connections[0]?.id ?? "");
  const [riskPct, setRiskPct] = useState(0.5);
  const [maxOpen, setMaxOpen] = useState(1);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [out, setOut] = useState<Out | null>(null);

  const insts = useMemo(() => p.instruments.filter((i) => i.provider === provider), [p.instruments, provider]);
  const markets = [...new Set(insts.map((i) => i.market))];
  const [market, setMarket] = useState("");
  const activeMarket = market && markets.includes(market) ? market : markets[0] ?? "";
  const shown = insts.filter((i) => i.market === activeMarket);

  const opt = (o: OptionDef) => settings[o.key] ?? o.default;
  const cleanSettings = () => Object.fromEntries((strat?.options ?? []).map((o) => [o.key, opt(o)]));
  const toggle = (arr: string[], v: string, max: number, set: (x: string[]) => void) =>
    set(arr.includes(v) ? arr.filter((x) => x !== v) : arr.length < max ? [...arr, v] : arr);

  function canNext(): string {
    if (step === 0 && !p.providers.find((x) => x.id === provider)?.configured) return "This data provider is not configured on the server yet.";
    if (step === 1 && symbols.length === 0) return "Choose at least one instrument.";
    if (step === 2 && tfs.length === 0) return "Choose at least one timeframe.";
    if (step === 3 && (!strat || strat.locked)) return "Choose a strategy included in your plan.";
    return "";
  }

  async function post(url: string, body: unknown) {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || j.ok === false) throw new Error(j.error ?? "Request failed");
    return j;
  }

  async function create() {
    setBusy("create"); setError("");
    try {
      await post("/api/bots", { name, provider, instruments: symbols, timeframes: tfs, strategy, settings: cleanSettings(), risk, scanMinutes: scan, executionMode: execMode, connectionId: execMode === "auto" ? connectionId : null, riskPerTradePct: riskPct, maxOpenTrades: maxOpen });
      router.push("/dashboard/bots"); router.refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Failed"); setBusy(""); }
  }

  async function runAnalysis(kind: "analyze" | "backtest") {
    setBusy(kind); setError(""); setOut(null);
    try {
      const j = await post(`/api/${kind}`, { provider, symbol: symbols[0], timeframe: tfs[0], strategy, settings: cleanSettings(), risk });
      setOut(j);
    } catch (e) { setError(e instanceof Error ? e.message : "Failed"); }
    setBusy("");
  }

  const last = step === steps.length - 1;
  const single = !wizard;

  return (
    <div className="builder">
      <ol className="steps" aria-label="Progress">
        {steps.map((s, i) => <li key={s} className={i === step ? "on" : i < step ? "done" : ""}><span>{i + 1}</span>{s}</li>)}
      </ol>

      <div className="panel">
        {step === 0 && (
          <div className="stack">
            <h2>Trading platform / data source</h2>
            <p className="muted">Trade Pilot Bot reads real market candles and produces analysis. It does not place trades and never asks for broker passwords or withdrawal permissions.</p>
            {p.providers.map((pr) => (
              <label key={pr.id} className={`choice ${provider === pr.id ? "sel" : ""} ${pr.configured ? "" : "dim"}`}>
                <input type="radio" name="provider" checked={provider === pr.id} onChange={() => { setProvider(pr.id); setSymbols([]); setMarket(""); }} />
                <div><strong>{pr.label}</strong><small>{pr.configured ? pr.notes : "Not configured on this server yet (the owner must add the API key)."}</small></div>
              </label>
            ))}
          </div>
        )}

        {step === 1 && (
          <div className="stack">
            <h2>{single ? "Instrument" : "Market and instruments"}</h2>
            <div className="chips">{markets.map((m) => <button key={m} type="button" className={`chip ${m === activeMarket ? "on" : ""}`} onClick={() => { setMarket(m); setSymbols([]); }}>{m}</button>)}</div>
            <p className="muted">{single ? "Pick one." : `Pick up to ${p.maxInstruments}.`} Locked items need a higher plan.</p>
            <div className="chips">
              {shown.map((i) => (
                <button key={i.symbol} type="button" disabled={i.locked} className={`chip ${symbols.includes(i.symbol) ? "on" : ""}`}
                  onClick={() => single ? setSymbols([i.symbol]) : toggle(symbols, i.symbol, p.maxInstruments, setSymbols)}>
                  {i.symbol}{i.locked && <em> · needs {i.needPlan}</em>}
                </button>
              ))}
              {shown.length === 0 && <p className="muted">No instruments are enabled for this source yet.</p>}
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="stack">
            <h2>{single ? "Timeframe" : "Timeframes"}</h2>
            <p className="muted">{single ? "Pick one." : "Pick up to 3."} Shorter timeframes produce more noise.</p>
            <div className="chips">
              {p.timeframes.map((t) => (
                <button key={t.value} type="button" disabled={!t.allowed} className={`chip ${tfs.includes(t.value) ? "on" : ""}`}
                  onClick={() => single ? setTfs([t.value]) : toggle(tfs, t.value, 3, setTfs)}>{t.value}{!t.allowed && <em> · higher plan</em>}</button>
              ))}
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="stack">
            <h2>Strategy</h2>
            <div className="strat-list">
              {p.strategies.map((s) => (
                <button key={s.slug} type="button" disabled={s.locked || !s.enabled} onClick={() => { setStrategy(s.slug); setSettings({}); }} className={`choice ${strategy === s.slug ? "sel" : ""} ${s.locked || !s.enabled ? "dim" : ""}`}>
                  <div><strong>{s.name}</strong>{s.locked && <span className="lock">🔒 {s.minPlan} plan</span>}{!s.enabled && <span className="lock">disabled</span>}<small>{s.description}</small></div>
                </button>
              ))}
            </div>
            {strat && !strat.locked && (
              <div className="settings">
                <h3>{strat.name} settings</h3>
                <p className="muted">{strat.instructions}</p>
                {strat.options.map((o) => (
                  <label key={o.key} className="field"><span>{o.label}</span>
                    {o.type === "select"
                      ? <select value={String(opt(o))} onChange={(e) => setSettings({ ...settings, [o.key]: e.target.value })}>{o.choices.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select>
                      : <input type="number" min={o.min} max={o.max} step={o.step} value={Number(opt(o))} onChange={(e) => setSettings({ ...settings, [o.key]: Number(e.target.value) })} />}
                    <small>{o.help}</small>
                  </label>
                ))}
              </div>
            )}
          </div>
        )}

        {step === 4 && (
          <div className="stack">
            <h2>Risk{single ? "" : " and scanning"}</h2>
            <p className="muted">These control how stop and target levels are calculated and how strict the filter is. They do not remove risk.</p>
            <label className="field"><span>Reward : risk for the first target</span><input type="number" min={1} max={5} step={0.5} value={risk.rewardRisk} onChange={(e) => setRisk({ ...risk, rewardRisk: Number(e.target.value) })} /></label>
            <label className="field"><span>Stop buffer beyond the invalidation level (ATR)</span><input type="number" min={0} max={2} step={0.1} value={risk.stopBufferAtr} onChange={(e) => setRisk({ ...risk, stopBufferAtr: Number(e.target.value) })} /></label>
            <label className="field"><span>Minimum confluence score (30–95)</span><input type="number" min={30} max={95} step={5} value={risk.minScore} onChange={(e) => setRisk({ ...risk, minScore: Number(e.target.value) })} /><small>Higher = fewer, more selective signals. The score counts rules met; it is not a probability.</small></label>
            {wizard && <>
              <label className="field"><span>Bot name</span><input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="e.g. Gold 4H swings" /></label>
              <label className="field"><span>What should the bot do with a setup?</span>
                <select value={execMode} onChange={(e) => setExecMode(e.target.value as "alerts" | "auto")}>
                  <option value="alerts">Send me alerts only (recommended)</option>
                  <option value="auto" disabled={!p.canAuto || p.connections.length === 0}>Trade my connected Binance account automatically</option>
                </select>
                <small>{p.canAuto ? (p.connections.length ? "Auto mode places spot BUY orders with a stop-loss and take-profit. It can never withdraw funds. Longs only; shorts are alert-only on spot." : "Connect a Binance account on the Brokers page first.") : "Auto-execution is included from the Pilot plan upward."}</small></label>
              {execMode === "auto" && <>
                <label className="field"><span>Binance account</span><select value={connectionId} onChange={(e) => setConnectionId(e.target.value)}>{p.connections.map((c) => <option key={c.id} value={c.id}>{c.label} ({c.environment})</option>)}</select></label>
                <label className="field"><span>Risk per trade (% of free USDT)</span><input type="number" min={0.1} max={2} step={0.1} value={riskPct} onChange={(e) => setRiskPct(Number(e.target.value))} /><small>If the stop-loss is hit you lose about this share of your free USDT. Start at 0.5% or lower.</small></label>
                <label className="field"><span>Max open trades</span><input type="number" min={1} max={5} step={1} value={maxOpen} onChange={(e) => setMaxOpen(Number(e.target.value))} /></label>
              </>}
              <label className="field"><span>Scan every (minutes)</span><input type="number" min={p.minScan} max={1440} step={5} value={scan} onChange={(e) => setScan(Number(e.target.value))} /><small>Your plan scans at most every {p.minScan} minutes.</small></label>
            </>}
          </div>
        )}

        {wizard && step === 5 && (
          <div className="stack">
            <h2>Review</h2>
            <dl className="review">
              <dt>Data source</dt><dd>{p.providers.find((x) => x.id === provider)?.label}</dd>
              <dt>Instruments</dt><dd>{symbols.join(", ")}</dd>
              <dt>Timeframes</dt><dd>{tfs.join(", ")}</dd>
              <dt>Strategy</dt><dd>{strat?.name}</dd>
              <dt>Risk</dt><dd>R:R {risk.rewardRisk} · stop buffer {risk.stopBufferAtr} ATR · min score {risk.minScore}</dd>
              <dt>Scan</dt><dd>every {scan} min</dd>
              <dt>Mode</dt><dd>{execMode === "auto" ? `Auto-trade (risk ${riskPct}% per trade, max ${maxOpen} open)` : "Alerts only"}</dd>
            </dl>
            <p className="muted">Saving creates the profile in a stopped state. Start it from your bots page. The bot analyses and reports; it does not place orders.</p>
          </div>
        )}

        {error && <p className="msg err" role="alert">{error}</p>}
        {canNext() && step < steps.length - 1 && <p className="muted small">{canNext()}</p>}

        <div className="row">
          {step > 0 && <button type="button" className="ghost-button" onClick={() => setStep(step - 1)}>Back</button>}
          {!last && <button type="button" className="primary-button" disabled={!!canNext()} onClick={() => setStep(step + 1)}>Next</button>}
          {last && wizard && <button type="button" className="primary-button" disabled={busy === "create" || name.trim().length < 2} onClick={create}>{busy ? "Saving…" : "Save bot profile"}</button>}
          {single && step === 4 && <>
            <button type="button" className="primary-button" disabled={!!busy} onClick={() => runAnalysis("analyze")}>{busy === "analyze" ? "Analysing…" : "Analyse now"}</button>
            <button type="button" className="ghost-button" disabled={!!busy} onClick={() => runAnalysis("backtest")}>{busy === "backtest" ? "Backtesting…" : "Run backtest"}</button>
          </>}
        </div>
      </div>

      {out?.outcome && <Analysis out={out} />}
      {out?.result && <Backtest r={out.result} />}
    </div>
  );
}

function Analysis({ out }: { out: Out }) {
  if (out.outcome !== "setup" || !out.setup) {
    return <div className="panel"><h2>No valid setup</h2><ul>{(out.notes ?? []).map((x) => <li key={x}>{x}</li>)}</ul><p className="muted small">That is a normal result: the rules were not met, so the tool does not force a signal.{out.dataTimestamp && ` Latest closed candle: ${new Date(out.dataTimestamp).toUTCString()}.`}</p></div>;
  }
  const s = out.setup;
  return (
    <div className="panel">
      <h2>{s.direction === "long" ? "Possible long setup" : "Possible short setup"} <span className="score">score {s.score}/100</span></h2>
      <p className="muted small">Rules-based analysis of real closed candles. Not a guarantee and not financial advice.</p>
      <dl className="review">
        <dt>{s.zoneType === "zone" ? "Entry zone" : "Reference price"}</dt><dd>{s.zoneType === "zone" ? `${n(s.entryLow)} – ${n(s.entryHigh)}` : n(s.entryLow)}</dd>
        <dt>Stop-loss</dt><dd>{n(s.stop)}</dd>
        <dt>Targets ({s.rewardRisk}R, {s.rewardRisk + 1}R)</dt><dd>{s.targets.map(n).join(" · ")}</dd>
        <dt>Invalidation</dt><dd>{s.invalidation}</dd>
      </dl>
      <h3>Why</h3><ul>{s.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
      <h3>Score breakdown</h3>
      <ul className="factors">{s.factors.filter((f) => f.max > 0).map((f) => <li key={f.name} className={f.met ? "met" : "miss"}>{f.met ? "✓" : "✗"} {f.name} <em>{f.points}/{f.max}</em></li>)}</ul>
      {out.explanation && <><h3>Plain-English summary <small className="muted">(AI wording of the results above; it adds no numbers)</small></h3><p>{out.explanation}</p></>}
      {out.dataTimestamp && <p className="muted small">Latest closed candle: {new Date(out.dataTimestamp).toUTCString()}</p>}
    </div>
  );
}

function Backtest({ r }: { r: Record<string, any> }) {
  return (
    <div className="panel">
      <h2>Backtest result</h2>
      <div className="stats">
        <div><b>{r.trades}</b><span>trades</span></div><div><b>{r.winRate ?? "–"}{r.winRate !== null && "%"}</b><span>win rate</span></div>
        <div><b>{r.avgR ?? "–"}</b><span>avg R</span></div><div><b>{r.totalR}</b><span>total R</span></div>
        <div><b>{r.maxDrawdownR}</b><span>max drawdown (R)</span></div><div><b>{r.profitFactor ?? "–"}</b><span>profit factor</span></div>
      </div>
      <p className="muted small">{r.candles} candles tested · {r.signals} signals · {r.unfilled} never filled.</p>
      <ul>{(r.caveats as string[]).map((c) => <li key={c}>{c}</li>)}</ul>
      {r.trades < 30 && <p className="msg err">Only {r.trades} trades: too few to draw conclusions.</p>}
    </div>
  );
}
