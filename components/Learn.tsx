"use client";
import { useState } from "react";

const LESSONS = [
  { title: "Candles", text: "Each candle shows open, high, low and close for one period.", q: "A green candle means price…", a: ["closed above its open", "will rise next", "had no sellers"] },
  { title: "Stop loss", text: "A stop is the price where your idea is wrong. It limits loss, but fills can be worse.", q: "A stop loss is for…", a: ["limiting loss", "guaranteeing profit", "adding to a trade"] },
  { title: "Risk size", text: "Decide how much you can lose before choosing position size. Small, such as 1% or less.", q: "What do you decide first?", a: ["how much you can lose", "how much you will win", "the biggest size possible"] },
  { title: "Scores", text: "A rule score says how many rules agree. It is not the chance of winning.", q: "A 100/100 score means…", a: ["all scored rules agree", "the trade cannot lose", "100% win rate"] },
  { title: "Testing", text: "One winning trade proves nothing. Collect at least 30 practice trades and include costs.", q: "One good signal proves…", a: ["very little", "the bot is accurate", "you should use real money"] }
];

export function Learn() {
  const [picked, setPicked] = useState<Record<number, number>>({});
  return <div className="stack">{LESSONS.map((l, i) => {
    const order = [0, 1, 2].map((k) => (k + i) % 3);
    return <div className="panel" key={l.title}><h2>{i + 1}. {l.title}</h2><p>{l.text}</p><p><strong>{l.q}</strong></p>
      {order.map((k) => <button type="button" key={k} className="ghost-button" style={{ display: "block", margin: "0 0 6px" }} onClick={() => setPicked({ ...picked, [i]: k })}>{l.a[k]}</button>)}
      {picked[i] !== undefined && <p className={picked[i] === 0 ? "msg ok" : "msg err"}>{picked[i] === 0 ? "Correct." : `Not quite. Answer: ${l.a[0]}.`}</p>}</div>;
  })}</div>;
}
