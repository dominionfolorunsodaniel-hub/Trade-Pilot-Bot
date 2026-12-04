import assert from "node:assert/strict";
import { quality } from "../lib/quality";
const s = { score: 80, entryLow: 100, entryHigh: 100, stop: 95, targets: [110] };
assert.deepEqual([quality(s).netRR, quality(s).pass], [1.9, true]);
assert.equal(quality({ ...s, score: 69 }).pass, false);
assert.equal(quality({ ...s, targets: [105] }).pass, false);
assert.equal(quality({ ...s, stop: 100 }).pass, false);
console.log("batch 3 tests passed");
