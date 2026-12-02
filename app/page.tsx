import {
  Activity, ArrowUpRight, Bell, Bot, BrainCircuit, ChartCandlestick,
  ChevronRight, CircleHelp, Clock3, ShieldCheck, Sparkles, Upload,
  WalletCards, Waves
} from "lucide-react";

const bots = [
  { name: "Market Analyst", type: "Market overview", status: "Available in beta", icon: Activity, color: "blue" },
  { name: "Chart Pattern AI", type: "Image-based education", status: "Preview", icon: ChartCandlestick, color: "violet" },
  { name: "Trend Monitor", type: "Watchlist alerts", status: "Coming soon", icon: Waves, color: "gold" },
  { name: "News Context AI", type: "Market news summaries", status: "Coming soon", icon: BrainCircuit, color: "green" }
];

export default function Home() {
  return (
    <main className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="/">
          <span className="brand-mark"><ChartCandlestick size={22} /></span>
          <span>TRADE PILOT <b>BOT</b></span>
        </a>
        <div className="side-label">WORKSPACE</div>
        <a className="nav-item active" href="#"><Activity size={18}/> Overview</a>
        <a className="nav-item" href="#marketplace"><Bot size={18}/> Bot marketplace</a>
        <a className="nav-item" href="#chart-ai"><BrainCircuit size={18}/> AI chart analysis</a>
        <a className="nav-item" href="#watchlist"><Bell size={18}/> Watchlist & alerts</a>
        <a className="nav-item" href="#paper"><WalletCards size={18}/> Paper trading</a>
        <div className="side-bottom">
          <div className="beta-card">
            <Sparkles size={17}/>
            <strong>Early access</strong>
            <p>Trade Pilot Bot is being built. Some tools are previews and do not send live trading orders.</p>
          </div>
          <a className="nav-item" href="#help"><CircleHelp size={18}/> Help & safety</a>
        </div>
      </aside>

      <section className="main-area">
        <header className="topbar">
          <div className="mobile-brand">TRADE PILOT <b>BOT</b></div>
          <div className="crumb">Workspace <ChevronRight size={14}/> <strong>Overview</strong></div>
          <div className="top-actions">
            <span className="status-pill"><span className="status-dot"/> Beta preview</span>
            <button className="icon-button" aria-label="Notifications"><Bell size={18}/></button>
            <div className="avatar">TP</div>
          </div>
        </header>

        <div className="content">
          <section className="welcome-row">
            <div>
              <div className="eyebrow">AI MARKET INTELLIGENCE</div>
              <h1>Welcome to your trading workspace.</h1>
              <p className="subheading">Explore markets, learn chart patterns, and test ideas with virtual tools.</p>
            </div>
            <div className="date-chip"><Clock3 size={15}/> Market data connection: not configured</div>
          </section>

          <section className="hero-card">
            <div className="hero-copy">
              <div className="hero-tag"><Sparkles size={14}/> YOUR AI MARKET COMPANION</div>
              <h2>Understand the market.<br/><span>Make informed decisions.</span></h2>
              <p>Ask questions, explore chart patterns, and see what the data may suggest—with risk and uncertainty clearly explained.</p>
              <a className="primary-button" href="#chart-ai">Explore AI chart analysis <ArrowUpRight size={16}/></a>
            </div>
            <div className="hero-visual" aria-hidden="true">
              <div className="orbit orbit-one"/><div className="orbit orbit-two"/>
              <div className="chart-glow"/>
              <div className="candles">
                <i className="candle red h1"/><i className="candle green h2"/><i className="candle green h3"/>
                <i className="candle red h4"/><i className="candle green h5"/><i className="candle green h6"/>
                <i className="candle red h7"/><i className="candle green h8"/><i className="candle green h9"/>
              </div>
              <div className="floating-label"><span className="status-dot"/> Pattern scan preview</div>
            </div>
          </section>

          <div className="section-heading" id="marketplace">
            <div><h2>Bot marketplace</h2><p>Specialized tools, one connected workspace.</p></div>
            <a href="#marketplace" className="text-link">View all <ChevronRight size={16}/></a>
          </div>
          <div className="bot-grid">
            {bots.map((bot) => {
              const Icon = bot.icon;
              return <article className="bot-card" key={bot.name}>
                <div className={`bot-icon ${bot.color}`}><Icon size={21}/></div>
                <div className="bot-card-top"><span className="bot-status">{bot.status}</span></div>
                <h3>{bot.name}</h3><p>{bot.type}</p>
                <a href="#chart-ai" className="card-link">Open tool <ArrowUpRight size={15}/></a>
              </article>;
            })}
          </div>

          <section className="analysis-layout" id="chart-ai">
            <article className="panel chart-panel">
              <div className="panel-heading">
                <div><h2>AI chart analysis</h2><p>Upload a chart image to ask an educational question.</p></div>
                <span className="preview-badge">UI preview</span>
              </div>
              <label className="upload-zone">
                <input type="file" accept="image/png,image/jpeg,image/webp" />
                <span className="upload-icon"><Upload size={22}/></span>
                <strong>Choose a chart screenshot</strong>
                <span>PNG, JPG, or WebP · Image analysis is not connected yet</span>
              </label>
              <div className="sample-question">
                <span>Example question</span>
                <p>“What patterns are visible here, and what could invalidate this interpretation?”</p>
              </div>
              <button className="secondary-button" disabled>Analyze image — coming soon</button>
            </article>
            <article className="panel watch-panel" id="watchlist">
              <div className="panel-heading"><div><h2>Watchlist</h2><p>Connect market data to activate.</p></div><Bell size={18} className="muted-icon"/></div>
              <div className="watch-empty"><div className="watch-symbol">◎</div><strong>No live market data</strong><p>Prices and alerts will appear after a provider is configured.</p></div>
              <a className="text-link" href="#help">How alerts work <ChevronRight size={15}/></a>
            </article>
          </section>

          <section className="bottom-grid">
            <article className="panel" id="paper">
              <div className="panel-heading"><div><h2>Paper trading</h2><p>Practice with simulated funds.</p></div><WalletCards size={19} className="muted-icon"/></div>
              <div className="paper-value"><span>Virtual balance</span><strong>—</strong><small>Simulation not initialized</small></div>
            </article>
            <article className="panel" id="help">
              <div className="panel-heading"><div><h2>Built around responsible analysis</h2><p>Signals are uncertain, not guarantees.</p></div><ShieldCheck size={19} className="muted-icon"/></div>
              <p className="safety-copy">Trade Pilot Bot is an educational analysis platform. The initial version does not place trades or promise a specific win rate. Always verify data and understand risk.</p>
            </article>
          </section>
          <footer>TRADE PILOT BOT <span>·</span> Early access build <span>·</span> Not financial advice</footer>
        </div>
      </section>
    </main>
  );
}
