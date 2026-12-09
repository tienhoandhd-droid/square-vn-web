// Chỉ báo kỹ thuật tính từ nến Binance. Hàm thuần, không gọi mạng.
// Nến: [openTime, open, high, low, close, volume, closeTime, quoteVolume, trades, takerBuyBase, takerBuyQuote]
// Thiếu dữ liệu thì trả null (không bịa số).

import { rsi } from "./market.mjs";

const num = (k, i) => Number(k[i]);

/** EMA theo từng nến, khởi đầu bằng SMA. Phần tử trước period-1 là null. */
export function emaSeries(values, period) {
  const out = new Array(values.length).fill(null);
  if (values.length < period) return out;
  const k = 2 / (period + 1);
  let e = values.slice(0, period).reduce((a, b) => a + b, 0) / period;
  out[period - 1] = e;
  for (let i = period; i < values.length; i++) {
    e = values[i] * k + e * (1 - k);
    out[i] = e;
  }
  return out;
}

/** MACD(12,26,9). cross = "tăng"/"giảm" nếu histogram đổi dấu trong 3 nến gần nhất. */
export function macd(closes, fast = 12, slow = 26, signalPeriod = 9) {
  if (closes.length < slow + signalPeriod - 1) return null;
  const f = emaSeries(closes, fast), s = emaSeries(closes, slow);
  const line = closes.map((_, i) => (f[i] !== null && s[i] !== null ? f[i] - s[i] : null)).filter((v) => v !== null);
  const sig = emaSeries(line, signalPeriod);
  const hist = line.map((v, i) => (sig[i] !== null ? v - sig[i] : null)).filter((v) => v !== null);
  const h = hist.at(-1);
  let cross = null;
  for (let i = hist.length - 1; i >= Math.max(1, hist.length - 3); i--) {
    if (hist[i] > 0 && hist[i - 1] <= 0) { cross = "tăng"; break; }
    if (hist[i] < 0 && hist[i - 1] >= 0) { cross = "giảm"; break; }
  }
  return { macd: line.at(-1), signal: sig.at(-1), hist: h, histPrev: hist.at(-2) ?? null, cross };
}

/** Dải Bollinger (độ lệch chuẩn tổng thể). widthPct = độ rộng dải so với đường giữa; pctB = vị trí giá trong dải (0 = dải dưới, 1 = dải trên). */
export function bollinger(closes, period = 20, mult = 2) {
  if (closes.length < period) return null;
  const w = closes.slice(-period);
  const mid = w.reduce((a, b) => a + b, 0) / period;
  const sd = Math.sqrt(w.reduce((a, b) => a + (b - mid) ** 2, 0) / period);
  const upper = mid + mult * sd, lower = mid - mult * sd;
  return { mid, upper, lower, widthPct: mid ? ((upper - lower) / mid) * 100 : null, pctB: upper > lower ? (closes.at(-1) - lower) / (upper - lower) : null };
}

/** ATR kiểu Wilder. TR nến đầu = high - low. */
export function atr(klines, period = 14) {
  if (klines.length < period) return null;
  const tr = klines.map((k, i) => {
    const h = num(k, 2), l = num(k, 3);
    if (i === 0) return h - l;
    const pc = num(klines[i - 1], 4);
    return Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc));
  });
  let a = tr.slice(0, period).reduce((x, y) => x + y, 0) / period;
  for (let i = period; i < tr.length; i++) a = (a * (period - 1) + tr[i]) / period;
  return a;
}

/**
 * Vùng hỗ trợ/kháng cự từ các đỉnh/đáy xoay (pivot): một nến là đáy xoay nếu low thấp hơn `left` nến trước và `right` nến sau.
 * Các pivot nằm trong cùng một dải rộng tối đa 1 ATR được gom thành một vùng; touches = số lần chạm.
 * Trả về vùng dưới giá (supports) và trên giá (resistances), GẦN GIÁ NHẤT TRƯỚC. Ưu tiên vùng chạm từ 2 lần;
 * phía nào không có vùng như vậy thì dùng cả vùng chạm 1 lần.
 */
export function swingLevels(klines, { left = 3, right = 3, atrValue = atr(klines) ?? 0, max = 3 } = {}) {
  const price = num(klines.at(-1), 4);
  const pivots = [];
  for (let i = left; i < klines.length - right; i++) {
    const win = klines.slice(i - left, i + right + 1);
    const lo = num(klines[i], 3), hi = num(klines[i], 2);
    if (win.every((k) => num(k, 3) >= lo)) pivots.push(lo);
    if (win.every((k) => num(k, 2) <= hi)) pivots.push(hi);
  }
  const width = Math.max(atrValue, price * 0.002);
  const zones = [];
  for (const p of pivots.sort((a, b) => a - b)) {
    const z = zones.at(-1);
    if (z && p - z.min <= width) { z.sum += p; z.touches++; }
    else zones.push({ sum: p, touches: 1, min: p });
  }
  const levels = zones.map((z) => ({ price: z.sum / z.touches, touches: z.touches }));
  const pick = (side) => {
    const strong = side.filter((l) => l.touches >= 2);
    return (strong.length ? strong : side).sort((a, b) => Math.abs(a.price - price) - Math.abs(b.price - price)).slice(0, max);
  };
  return { supports: pick(levels.filter((l) => l.price < price)), resistances: pick(levels.filter((l) => l.price > price)) };
}

/** Tổng hợp một khung thời gian. trend: "tăng" khi giá > EMA20 > EMA50, "giảm" khi ngược lại, còn lại "đi ngang". */
export function analyzeTimeframe(klines) {
  const closes = klines.map((k) => num(k, 4));
  const last = closes.at(-1);
  const e = (p) => emaSeries(closes, p).at(-1);
  const ema20 = e(20), ema50 = e(50), ema200 = e(200);
  const a = atr(klines);
  return {
    last, ema20, ema50, ema200,
    trend: ema20 !== null && ema50 !== null ? (last > ema20 && ema20 > ema50 ? "tăng" : last < ema20 && ema20 < ema50 ? "giảm" : "đi ngang") : "không rõ",
    rsi: rsi(closes),
    macd: macd(closes),
    bollinger: bollinger(closes),
    atr: a,
    atrPct: a !== null && last ? (a / last) * 100 : null,
  };
}
