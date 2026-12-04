/** The recommended choice for each section, so nobody has to pick at random. */
export const SUGGESTIONS: Record<string, string> = {
  "/dashboard": "Start with the checklist below, one step at a time.",
  "/dashboard/bots": "Keep one bot running until you understand its results.",
  "/dashboard/bots/new": "Beginner choice: 1 market, 1h timeframe, Trend following, scan every 60 minutes, Alerts only.",
  "/dashboard/analyze": "Run a backtest before a bot. Choose 1h and look at the number of trades and worst drop, not just win rate.",
  "/dashboard/live": "Choose your bot's 1h chart. If it says no setup, waiting is the correct move.",
  "/dashboard/check": "Check one market. If the answer is WAIT, do not force a trade.",
  "/dashboard/paper": "Practise at least 30 setups before judging the bot.",
  "/dashboard/performance": "Watch worst drop and number of trades. Fewer than 30 trades says very little.",
  "/dashboard/compare": "Pick 1h first. Ignore strategies with few trades.",
  "/dashboard/risk": "Beginner choice: risk 0.5% to 1% or less. Practise on paper first.",
  "/dashboard/learn": "Do the lessons in order, from 1 to 5.",
  "/dashboard/ask": "Try asking: How do I test my bot without real money?",
  "/dashboard/connections": "Suggested: Binance TESTNET only, with withdrawals disabled.",
  "/dashboard/activity": "Open the newest setup and read what would cancel it.",
  "/dashboard/strategies": "Beginners: start with Trend following.",
  "/dashboard/billing": "Choose the smallest plan that fits. A bigger plan does not make signals more accurate.",
  "/dashboard/settings": "Turn on 2-step verification first and save your backup codes.",
  "/dashboard/best": "If it says WAIT, wait.",
  "/dashboard/history": "Judge the bot only after 30 or more results, including the losses.",
  "/dashboard/journal": "Set the daily loss limit to 3 or lower and write one note after each practice trade.",
  "/dashboard/more": "New here? Open Learn, then Market check, then Paper trading."
};
