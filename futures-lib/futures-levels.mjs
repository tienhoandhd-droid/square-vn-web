import { atr } from "./indicators.mjs";

function confirmedPivots(rows, frame, side, left = 3, right = 3) {
  const ix = side === "support" ? 3 : 2, type = side === "support" ? "low" : "high", out = [];
  for (let i = left; i < rows.length - right; i++) {
    const p = rows[i][ix], neighbors = rows.slice(i - left, i + right + 1).filter((_, j) => j !== left).map((k) => k[ix]);
    if ((side === "support" ? neighbors.every((v) => p < v) : neighbors.every((v) => p > v))) {
      out.push({ time: rows[i][0], price: p, type, confirmedAt: rows[i + right][6], timeframe: frame });
    }
  }
  return out;
}

export function buildConfirmedZones(rows, frame, side, current, { filterByPrice = true, max = 3 } = {}) {
  if (rows.length < 7 || !(current > 0)) return [];
  const ps = confirmedPivots(rows, frame, side), av = atr(rows) ?? current * 0.004;
  const tolerance = Math.max(current * 0.005, av * 0.5), groups = [];
  for (const p of ps.sort((a, b) => a.price - b.price)) {
    const g = groups.find((x) => Math.max(p.price, x.high) - Math.min(p.price, x.low) <= tolerance);
    if (g) { g.pivots.push(p); g.low = Math.min(g.low, p.price); g.high = Math.max(g.high, p.price); }
    else groups.push({ low: p.price, high: p.price, pivots: [p] });
  }
  return groups.map((g) => {
    const center = g.pivots.reduce((sum, p) => sum + p.price, 0) / g.pivots.length;
    return { low: g.low, high: g.high, center, side, timeframe: frame, touches: g.pivots.length,
      pivots: g.pivots.map(({ time, price, type, confirmedAt }) => ({ time, price, type, confirmedAt })),
      explanation: `${g.pivots.length} ${side === "support" ? "đáy xoay" : "đỉnh xoay"} khung ${frame} đã xác nhận bằng 3 nến bên phải; biên vùng lấy từ giá các đỉnh/đáy thực tế. ${g.pivots.length === 1 ? "Chỉ có một đỉnh/đáy làm bằng chứng; vùng còn yếu." : "Số đỉnh/đáy tạo vùng không phải xác suất giá sẽ giữ được vùng."}`,
      invalidation: `Nến ${frame} đóng ${side === "support" ? "dưới biên thấp" : "trên biên cao"} là điều kiện đánh giá vùng đã bị phá; một râu nến chưa đủ xác nhận.`,
      distancePct: (center / current - 1) * 100 };
  }).filter((z) => !filterByPrice || (side === "support" ? z.high < current : z.low > current))
    .sort((a, b) => Math.abs(a.distancePct) - Math.abs(b.distancePct)).slice(0, max);
}
