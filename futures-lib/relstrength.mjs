// Sức mạnh của một coin SO VỚI BTC, tính từ nến 1 giờ của cả hai (yêu cầu của chủ dự án: mọi phân tích coin phải xét BTC).
// Ý tưởng: BTC giảm mà coin giảm ít hơn, BTC tăng mà coin tăng nhiều hơn -> coin mạnh, có dòng tiền riêng.
// Hàm thuần, không gọi mạng.

export const MIN_HOURS = 12;   // ít hơn thì không kết luận
const MOVE_PCT = 0.15;         // giờ BTC đổi dưới mức này coi là đứng yên, không dùng để đo "bắt nhịp"

/**
 * @param {Array} coinK  nến 1h của coin [openTime, o, h, l, close, …]
 * @param {Array} btcK   nến 1h của BTC, cùng định dạng
 * @param {number} hours số giờ gần nhất dùng để so (mặc định 72)
 * @returns {null | {hours, correlation, beta, upCapture, downCapture, rel24hPct, relPeriodPct, verdict}}
 *  correlation: tương quan % thay đổi từng giờ (1 = đi cùng nhịp)
 *  beta: BTC đổi 1% thì coin đổi trung bình bao nhiêu %
 *  upCapture: trong các giờ BTC tăng, coin tăng bằng bao nhiêu lần BTC (trên 1 = tăng mạnh hơn)
 *  downCapture: trong các giờ BTC giảm, coin giảm bằng bao nhiêu lần BTC (dưới 1 = giảm ít hơn)
 *  rel24hPct / relPeriodPct: hiệu suất coin trừ hiệu suất BTC trong 24 giờ / cả giai đoạn
 *  up24 / down24: trong 24 giờ gần nhất, tổng % của các giờ BTC tăng / giảm ({btcPct, coinPct, hoursCount})
 *  verdict (theo 24 giờ): "mạnh hơn BTC" (tăng nhiều hơn VÀ giảm ít hơn) | "yếu hơn BTC" | "biến động mạnh hơn BTC cả hai chiều"
 *           | "ì hơn BTC cả hai chiều" | "đi sát BTC" | "ít phụ thuộc BTC" (tương quan dưới 0,4)
 */
export function relativeStrength(coinK, btcK, hours = 72) {
  const btcBy = new Map(btcK.map((k) => [Number(k[0]), Number(k[4])]));
  const pairs = coinK.map((k) => [Number(k[0]), Number(k[4]), btcBy.get(Number(k[0]))]).filter((p) => p[2] > 0 && p[1] > 0).slice(-(hours + 1));
  if (pairs.length < MIN_HOURS + 1) return null;
  const rc = [], rb = [];
  for (let i = 1; i < pairs.length; i++) {
    if (pairs[i][0] - pairs[i - 1][0] !== 3600e3) continue; // chỉ so hai nến liền nhau
    rc.push((pairs[i][1] / pairs[i - 1][1] - 1) * 100);
    rb.push((pairs[i][2] / pairs[i - 1][2] - 1) * 100);
  }
  if (rc.length < MIN_HOURS) return null;
  const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  const mc = mean(rc), mb = mean(rb);
  const cov = mean(rc.map((v, i) => (v - mc) * (rb[i] - mb)));
  const vb = mean(rb.map((v) => (v - mb) ** 2)), vc = mean(rc.map((v) => (v - mc) ** 2));
  if (!(vb > 0)) return null; // BTC không nhúc nhích: không có gì để so
  const correlation = vc > 0 ? cov / Math.sqrt(vb * vc) : 0;
  const capture = (pick) => {
    const idx = rb.map((v, i) => (pick(v) ? i : -1)).filter((i) => i >= 0);
    if (idx.length < 3) return null;
    const b = mean(idx.map((i) => rb[i]));
    return b !== 0 ? mean(idx.map((i) => rc[i])) / b : null;
  };
  const upCapture = capture((v) => v >= MOVE_PCT), downCapture = capture((v) => v <= -MOVE_PCT);
  const perf = (col, n) => { const a = pairs.at(-1)[col], b = pairs.at(-1 - Math.min(n, pairs.length - 1))[col]; return (a / b - 1) * 100; };
  const rel24hPct = perf(1, 24) - perf(2, 24), relPeriodPct = perf(1, pairs.length - 1) - perf(2, pairs.length - 1);
  // 24 GIỜ GẦN NHẤT (yêu cầu của chủ dự án): cộng % thay đổi của các giờ BTC tăng, và riêng các giờ BTC giảm,
  // rồi xem trong chính những giờ đó coin đi được bao nhiêu. Đây là cách cơ bản để chọn coin khoẻ khi tìm cơ hội long.
  const last = Math.min(24, rc.length), from = rc.length - last;
  const sumWhere = (pick) => { let b = 0, c = 0, n = 0; for (let i = from; i < rc.length; i++) if (pick(rb[i])) { b += rb[i]; c += rc[i]; n++; } return { btcPct: b, coinPct: c, hoursCount: n }; };
  const up24 = sumWhere((v) => v > 0), down24 = sumWhere((v) => v < 0);
  let verdict = "đi sát BTC";
  if (Math.abs(correlation) < 0.4) verdict = "ít phụ thuộc BTC";
  else if (up24.hoursCount >= 3 && down24.hoursCount >= 3) {
    const upRatio = up24.coinPct / up24.btcPct, downRatio = down24.coinPct / down24.btcPct; // downRatio dưới 1 = giảm ít hơn BTC
    // Bảng 3x3: chiều lên (nhiều hơn / ngang / ít hơn BTC) với chiều xuống (ít hơn / ngang / nhiều hơn BTC); ngưỡng lệch 10%.
    const up = upRatio >= 1.1 ? 1 : upRatio <= 0.9 ? -1 : 0, down = downRatio <= 0.9 ? 1 : downRatio >= 1.1 ? -1 : 0; // 1 = tốt hơn BTC
    if (up === 1 && down === -1) verdict = "biến động mạnh hơn BTC cả hai chiều";
    else if (up === -1 && down === 1) verdict = "ì hơn BTC cả hai chiều";
    else if (up + down > 0) verdict = "mạnh hơn BTC";   // hơn ở một chiều, không kém ở chiều kia
    else if (up + down < 0) verdict = "yếu hơn BTC";    // kém ở một chiều, không hơn ở chiều kia
  }
  return { hours: rc.length, hours24: last, up24, down24, correlation, beta: cov / vb, upCapture, downCapture, rel24hPct, relPeriodPct, verdict };
}
