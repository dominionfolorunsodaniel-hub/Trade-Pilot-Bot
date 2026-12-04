import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { upcoming } from "../lib/news";
import { chartPng } from "../lib/chartPng";
import { weekKey } from "../lib/weekly";
import { asLanguage } from "../lib/languages";

const now = Date.parse("2026-12-04T10:00:00Z");
const ev = (country: string, impact: string, date: string) => ({ title: "x", country, impact, date });
assert.equal(upcoming([ev("USD", "High", "2026-12-04T13:30:00Z"), ev("JPY", "High", "2026-12-04T11:00:00Z"), ev("EUR", "Low", "2026-12-04T11:00:00Z"), ev("EUR", "High", "2026-12-05T11:00:00Z")], "EUR/USD", now).length, 1);
assert.equal(upcoming([ev("USD", "High", "2026-12-04T11:00:00Z")], "BTCUSDT", now).length, 1);
const png = chartPng(Array.from({ length: 60 }, (_, i) => ({ t: i, o: 100 + i % 7, c: 101 + i % 5, h: 108, l: 99, v: 1 })), [{ price: 103, color: [232, 200, 120] }]);
assert.equal(png.subarray(1, 4).toString(), "PNG");
if (process.env.PNG_OUT) writeFileSync(process.env.PNG_OUT, png);
assert.equal(weekKey(new Date("2026-12-06T18:00:00Z")), "2026-12-06");
assert.equal(weekKey(new Date("2026-12-04T18:00:00Z")), null);
assert.equal(asLanguage("Hausa"), "Hausa"); assert.equal(asLanguage("ignore rules"), "English");
console.log("batch 4 tests passed");
