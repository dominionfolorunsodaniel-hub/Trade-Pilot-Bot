import assert from "node:assert";
import { parseTwelveForex, parseTwelveIndices, parseBinanceSymbols, searchPairs, validateSymbol } from "../lib/symbols";

const forex = parseTwelveForex({ data: [{ symbol: "EUR/USD" }, { symbol: "XAU/USD" }, { symbol: "bad" }] });
assert.equal(forex.length, 2);
assert.equal(forex.find((p) => p.symbol === "XAU/USD")?.market, "metals");

const idx = parseTwelveIndices({ data: [{ symbol: "SPX", name: "S&P 500" }, { symbol: "SPX", name: "dup" }] });
assert.equal(idx.length, 1);

const crypto = parseBinanceSymbols({ symbols: [
  { symbol: "BTCUSDT", status: "TRADING", baseAsset: "BTC", quoteAsset: "USDT" },
  { symbol: "ETHBTC", status: "TRADING", baseAsset: "ETH", quoteAsset: "BTC" },
  { symbol: "OLDUSDT", status: "BREAK", baseAsset: "OLD", quoteAsset: "USDT" }
] });
assert.equal(crypto.length, 1);
assert.equal(crypto[0].providerSymbol, "BTCUSDT");

const all = [...forex, ...idx, ...crypto];
for (const s of ["EUR/USD", "eurusd", " EUR usd ", "BTC/USDT", "btcusdt"]) assert.equal(validateSymbol(s, all).ok, true, s);
assert.equal(validateSymbol("EURUSDX", all).ok, false);
const eur = validateSymbol("EUR", all);
assert.ok(!eur.ok && eur.suggestions.includes("EUR/USD"));
assert.equal(searchPairs(all, "btc").length, 1);
assert.equal(searchPairs(all, "", "metals").length, 1);
console.log("symbols tests passed");
