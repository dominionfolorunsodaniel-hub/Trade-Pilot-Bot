/** Draws a small candlestick PNG (with entry, stop and target lines) without any image library. */
import { deflateSync } from "node:zlib";
import type { Candle } from "./strategies/types";

const table = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b: Buffer) => { let c = 0xffffffff; for (const x of b) c = table[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc(body), body.length + 4);
  return out;
}

export function chartPng(candles: Candle[], levels: { price: number; color: number[] }[], W = 800, H = 440): Buffer {
  const px = Buffer.alloc((W * 3 + 1) * H);
  const rect = (x: number, y: number, w: number, h: number, c: number[]) => {
    for (let j = Math.max(0, Math.round(y)); j < Math.min(H, Math.round(y + h)); j++)
      for (let i = Math.max(0, Math.round(x)); i < Math.min(W, Math.round(x + w)); i++) { const o = j * (W * 3 + 1) + 1 + i * 3; px[o] = c[0]; px[o + 1] = c[1]; px[o + 2] = c[2]; }
  };
  rect(0, 0, W, H, [14, 22, 36]);
  const prices = [...candles.flatMap((c) => [c.h, c.l]), ...levels.map((l) => l.price)];
  const hi = Math.max(...prices), lo = Math.min(...prices), range = hi - lo || 1;
  const y = (p: number) => 15 + ((hi - p) / range) * (H - 30);
  const step = (W - 20) / candles.length;
  candles.forEach((c, i) => {
    const col = c.c >= c.o ? [69, 214, 160] : [255, 109, 125], x = 10 + i * step;
    rect(x + step / 2 - 0.5, y(c.h), 1, Math.max(1, y(c.l) - y(c.h)), col);
    rect(x + step * 0.15, y(Math.max(c.o, c.c)), Math.max(2, step * 0.7), Math.max(1, Math.abs(y(c.o) - y(c.c))), col);
  });
  for (const l of levels) for (let x = 0; x < W; x += 14) rect(x, y(l.price) - 1, 8, 2, l.color);
  const head = Buffer.alloc(13); head.writeUInt32BE(W, 0); head.writeUInt32BE(H, 4); head[8] = 8; head[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", deflateSync(px)), chunk("IEND", Buffer.alloc(0))]);
}
