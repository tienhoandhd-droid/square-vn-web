// Kịch bản theo xu hướng: CHẤM ĐIỂM thay vì đòi mọi điều kiện cùng đạt (chủ dự án chốt 10/11/2026: "đừng quá chặt vì sẽ
// không có bài đăng"). Bài vẫn phân tích cả hai chiều; khối 🧭 lập chủ yếu cho chiều TĂNG, chiều GIẢM chỉ khi tín hiệu thật rõ.
//
// Thứ tự quan trọng của các yếu tố (theo chủ dự án):
//   1. DÒNG TIỀN vào hay ra khỏi coin (quan trọng nhất): mua bán chủ động trên Binance spot, OI so với giá, khối lượng.
//   2. Coin có đi theo BTC không. Có thì phải xét cả BTC; coin đi riêng thì không xét BTC.
//   3. Coin NHỎ LẺ: nhìn theo cá voi (top trader), phân tích kỹ thuật chỉ tính nửa. Coin LỚN: phân tích kỹ thuật là chính.
//   4. Tín hiệu ĐẢO CHIỀU: cùng chiều kịch bản thì cộng điểm, ngược chiều thì trừ điểm và ghi cảnh báo trong bài.
//   5. TỈ LỆ RỦI RO: Entry, SL, TP1, TP2 tính theo ATR và bội số rủi ro R; vùng cản quá sát entry thì không lập.
// Kết quả có ba trạng thái: ĐẠT (giá đang trong vùng entry, viết bài), THEO DÕI (xu hướng tốt nhưng giá chưa về vùng entry:
// n8n lưu lại, 15 phút sau xét tiếp), và KHÔNG ĐẠT.
// Chỉ còn vài chốt cứng: quanh giờ tin vĩ mô, sổ lệnh quá mỏng, rủi ro bơm xả cao, dòng tiền đang RA, đi ngược BTC, sát đợt mở khoá lớn.
// Khối 🧭 nêu Entry, SL, TP1, TP2 cụ thể (chủ dự án yêu cầu 10/11/2026), tính theo luật cố định; vẫn không viết kiểu hô hào
// "mua ngay", "bán ngay", và bài luôn kèm câu quản lý vốn cùng dòng miễn trừ. Hàm thuần, không gọi mạng.
//
// LƯU Ý: các ngưỡng và trọng số là kinh nghiệm chung, CHƯA được kiểm chứng bằng dữ liệu lịch sử. Sổ kết quả (setups.mjs) ghi
// điểm và R:R của từng kịch bản để sau này chỉnh theo số liệu thật.
// Node "Lọc xu hướng" của workflow n8n (n8n/loc-xu-huong.js) lọc sơ bộ theo cùng tinh thần (nới hơn): sửa nơi này thì xem lại nơi kia.

export const MIN_SCORE = 6;        // điểm tối thiểu (thang 10) để lập kịch bản (chủ dự án 02:13 ngày 11/11/2026: chấm chặt hơn, từ 6/10 là đăng)
export const MIN_ROOM = 0.5;       // vùng cản gần nhất cách entry dưới 0,5 lần rủi ro (0,5R): không còn chỗ, không lập
export const HARD_ROOM = 0.2;      // dưới 0,2R: loại hẳn; từ 0,2R tới MIN_ROOM: gần đạt, đưa cho AI thẩm định
export const GOOD_ROOM = 1.5;      // vùng cản gần nhất cách từ 1,5R (hoặc không có vùng cản phía trước): được cộng điểm tỉ lệ rủi ro
export const MIN_RR = MIN_ROOM;    // tên cũ, giữ cho mã ngoài
// ENTRY, SL, TP theo cách làm phổ biến trong tài liệu công khai (Binance Academy "Stop-Loss and Take-Profit Levels",
// các hướng dẫn về ATR và bội số rủi ro R): SL đặt ngay dưới vùng hỗ trợ / đường trung bình, cách entry 1 đến 2 lần ATR;
// TP theo bội số rủi ro (TP1 quanh 1R–1,5R, TP2 quanh 2R–3R) và đặt ngay trước vùng cản nếu vùng cản nằm trong khoảng đó.
export const SL_MIN_ATR = 1;       // SL không gần entry hơn 1 lần ATR (gần hơn dễ bị quét bởi dao động bình thường)
export const SL_MAX_ATR = 2;       // SL không xa entry hơn 2 lần ATR
export const SL_BUFFER_ATR = 0.25; // đệm: SL đặt qua mốc cấu trúc (EMA50 khung 4h) thêm 0,25 lần ATR
export const TP1_R_OLD = [1, 1.5], TP1_R = TP1_R_OLD;     // CHỈ dùng khi không có vùng cản đã biết phía trước: TP1 ước 1R–1,5R
export const TP2_R_OLD = [2, 3], TP2_R = TP2_R_OLD;       // như trên cho TP2: 2R–3R
export const SL_FALLBACK_ATR = 1.5; // không có mốc cấu trúc nào trong tầm 1–2 lần ATR: SL theo 1,5 lần ATR (và ghi rõ trong bài)
export const TP_ZONE_ATR = 0.35;   // khoảng TP bắt đầu trước vùng cản 0,35 lần ATR…
export const TP_GAP_ATR = 0.05;    // …và kết thúc ngay sát vùng cản (cách 0,05 lần ATR)
export const MIN_RR1 = 1;          // R:R tới TP1 dưới 1: KHÔNG lập kịch bản (chủ dự án duyệt 11/11/2026; trước là 0,8 và chỉ đưa cho AI). Dưới 1 thì một lệnh thắng không bù nổi một lệnh thua.
// LỆNH DÀI (chủ dự án 12/11/2026: lệnh lướt sóng ăn quá nhỏ so với phí, "nên xem xu hướng dài và 1 lệnh dài hợp lý hơn"; "theo giáo trình"):
// bộ khung ngày / 4h / 1h cần R:R tới TP1 từ 1,5 (giáo trình thường yêu cầu 1:2; 1,5 để còn có kịch bản). Bộ lướt sóng cũ giữ mức 1.
export const MIN_RR1_SWING = 1.5;
export const minRr1 = (fr) => (fr?.long ? MIN_RR1_SWING : MIN_RR1);
export const TP1_R_LONG = [1.5, 2], TP2_R_LONG = [3, 4]; // lệnh dài, không có vùng cản đã biết phía trước: ước TP1 1,5R–2R, TP2 3R–4R
export const TP3_GAP_ATR = 0.5;    // TP3 phải cách vùng cản của TP2 ít nhất 0,5 lần ATR
export const FLOW_IN = 52;         // mua chủ động từ 52% khối lượng 24 giờ trên Binance spot: tiền đang vào
export const FLOW_STRONG = 55;     // từ 55%: vào mạnh
export const FLOW_OUT = 48;        // từ 48% trở xuống: tiền đang ra
export const FLOW_SELL_CLEAR = 46; // chiều giảm (phải thật rõ): mua chủ động từ 46% trở xuống
export const ENTRY_ATR = 1;        // vùng entry: từ EMA20 khung 4h ra tối đa 1 lần ATR. Giá xa hơn là CHƯA TỚI ENTRY
export const FLOW_UNCLEAR_MIN = 6;  // dòng tiền "cân bằng" cũng cần từ 6/10 (bằng mức đạt chung từ 02:13 ngày 11/11/2026)
export const NEAR_ATR = 0.75;      // giá cách EMA20 khung 4h không quá 0,75 lần ATR: đang hồi về sát EMA20
export const RSI_HOT_4H = 70;      // RSI 4h từ 70 (chiều giảm: từ 30 trở xuống): giá đã chạy, chờ hồi về
export const RSI_HOT_1H = 78;      // RSI 1h từ 78 (chiều giảm: từ 22 trở xuống)
export const SQUEEZE = 0.7;        // dải Bollinger 4h hẹp bằng 70% mức thường trở xuống: biên độ đang nén
export const VOL_SPIKE = 1.5;      // khối lượng nến 4h đã đóng từ 1,5 lần trung bình 20 nến
export const WHALE_LONG = 55;      // top trader giữ từ 55% giá trị vị thế ở phía long
export const WHALE_LONG_HIGH = 65; // chiều giảm: top trader long từ 65% mới coi là ngược chiều (mức 55–65% là bình thường)
export const WHALE_SHORT = 45;     // top trader chỉ giữ từ 45% trở xuống ở phía long
export const OI_UP = 5;            // OI tăng từ 5% trong 24 giờ
export const OI_DROP = -5;         // OI giảm từ 5% trong 24 giờ
export const OI_RANK_UP = 80;      // hoặc mức tăng OI lớn hơn 80% số ngày trong 30 ngày của chính coin
export const FUNDING_HOT = 0.05;   // funding gộp từ 0,05%/8h: phe cùng chiều đã đông
export const FUNDING_RANK_HOT = 90; // hoặc funding cao hơn 90% số kỳ trong 30 ngày của chính coin
export const CROWD_MAX = 75;       // từ 75% tài khoản đã dồn về cùng phía
export const DEPTH_MIN_USD = 50_000;   // lệnh chờ trong ±2% quanh giá dưới mức này: sổ lệnh quá mỏng, không lập
export const DEPTH_THIN_USD = 300_000; // dưới mức này thì xét như coin nhỏ lẻ (nhìn theo cá voi)
export const BTC_MOMENTUM_MIN = 0.00005; // đà MACD của BTC: histogram phải đổi ít nhất 0,005% giá giữa hai nến đã đóng mới coi là "đang tăng dần / giảm dần" (nhỏ hơn là nhiễu)
export const BTC_CORR_FREE = 0.4;  // tương quan 72 giờ với BTC dưới mức này: coin đang đi riêng
export const UNLOCK_DAYS = 3;      // còn từ 3 ngày trở xuống tới đợt mở khoá…
export const UNLOCK_PCT = 1;       // …từ 1% tổng cung: không lập kịch bản tăng
export const TREND_REPEAT_HOURS = 24; // một coin chỉ có một bài xu hướng trong 24 giờ, để không lặp nội dung thành rác

// Tên ba khung của kịch bản. SWING: ngày / 4h / 1h (bộ cũ). SCALP: 4h / 1h / 15 phút, dùng từ 22:20 ngày 10/11/2026 theo yêu cầu chủ dự án:
// "lướt sóng ngắn", "khung ngày quá dài, quét 15 phút thì lấy dữ liệu khung 15 phút cho trùng thời gian".
export const FRAMES_SWING = { hi: { vi: "ngày", en: "daily" }, mid: { vi: "4h", en: "4h" }, lo: { vi: "1h", en: "1h" } };
// LỆNH DÀI (mặc định từ 12/11/2026): cùng ba khung ngày / 4h / 1h, thêm luật của lệnh giữ vài ngày (R:R tới TP1 từ 1,5; xem minRr1).
// FRAMES_SWING không có cờ `long` là bộ cũ, chỉ còn là giá trị mặc định của các hàm và của kiểm thử.
export const FRAMES_LONG = { hi: { vi: "ngày", en: "daily" }, mid: { vi: "4h", en: "4h" }, lo: { vi: "1h", en: "1h" }, long: true };
export const FRAMES_SCALP = { hi: { vi: "4h", en: "4h" }, mid: { vi: "1h", en: "1h" }, lo: { vi: "15 phút", en: "15m" }, scalp: true };
/** Tên thật của các khung cùng chiều trong một kịch bản (trend.frames lưu theo "ô" 1d/4h/1h). */
export const frameNames = (trend, lang = "vi") => { const f = trend?.fr || FRAMES_SWING; const m = { "1d": f.hi, "4h": f.mid, "1h": f.lo }; return (trend?.frames || []).map((k) => m[k]?.[lang === "en" ? "en" : "vi"] || k); };
const frameWords = (fr) => ({ H: fr.hi.vi, M: fr.mid.vi, Lo: fr.lo.vi, He: fr.hi.en, Me: fr.mid.en, Loe: fr.lo.en,
  nm: { vi: { "1d": fr.hi.vi, "4h": fr.mid.vi, "1h": fr.lo.vi }, en: { "1d": fr.hi.en, "4h": fr.mid.en, "1h": fr.lo.en } } });
const has = (v) => typeof v === "number" && Number.isFinite(v);
const vi = (v, d = 1) => Number(v.toFixed(d)).toLocaleString("vi-VN", { maximumFractionDigits: d });
const en = (v, d = 1) => Number(v.toFixed(d)).toLocaleString("en-US", { maximumFractionDigits: d });

/**
 * ĐÀ ngắn hạn theo MACD: histogram nến sau lớn hơn nến trước là "tăng" (lực mua đang mạnh dần / lực bán đang yếu dần), nhỏ hơn là "giảm".
 * Khác với nhãn xu hướng EMA (trạng thái, đổi chậm): đêm 10→11/11/2026 nhãn EMA khung 1h của BTC ghi "giảm" suốt 13 giờ trong khi BTC đã tạo đáy
 * và hồi lên; 13/14 lệnh short chạm SL được lập lúc MACD 1h của BTC đang tăng dần (ghi chú nghien_cuu_lai_diem_vao_sl_tp.md).
 * Nên tính trên nến ĐÃ ĐÓNG. Thay đổi nhỏ hơn BTC_MOMENTUM_MIN lần giá thì coi là không rõ (null).
 * @param {{hist: number, histPrev: number}|null} m  kết quả indicators.macd  @param {number} price  giá, để so độ lớn
 * @returns {"tăng"|"giảm"|null}
 */
/** Coin có đủ khoẻ/yếu so với BTC để vẫn lập kịch bản dù đà BTC đang ngược không: short cần coin "yếu hơn BTC", long cần coin "mạnh hơn BTC" (nhãn của relstrength.mjs, 24 giờ). */
export const strengthAllows = (btcStrength, up) => (up ? btcStrength === "mạnh hơn BTC" : btcStrength === "yếu hơn BTC");

export function macdMomentum(m, price) {
  if (!m || !has(m.hist) || !has(m.histPrev) || !has(price) || !(price > 0)) return null;
  const d = m.hist - m.histPrev;
  if (Math.abs(d) < BTC_MOMENTUM_MIN * price) return null;
  return d > 0 ? "tăng" : "giảm";
}

/**
 * Mức nén biên độ: độ rộng dải Bollinger(20) hiện tại chia cho trung vị độ rộng của `lookback` nến gần nhất.
 * Dưới 1 là đang hẹp hơn thường lệ (biên độ nén thường đi trước một nhịp biến động mạnh, chưa nói được chiều nào).
 * Thiếu nến thì trả null.
 */
export function squeezeRatio(closes, period = 20, lookback = 60) {
  if (!Array.isArray(closes) || closes.length < period + 10) return null;
  const width = (end) => {
    const w = closes.slice(end - period, end);
    const mid = w.reduce((a, b) => a + b, 0) / period;
    const sd = Math.sqrt(w.reduce((a, b) => a + (b - mid) ** 2, 0) / period);
    return mid > 0 ? (4 * sd) / mid : null;
  };
  const widths = [];
  for (let end = Math.max(period, closes.length - lookback + 1); end <= closes.length; end++) { const v = width(end); if (v !== null) widths.push(v); }
  if (widths.length < 10) return null;
  const sorted = [...widths].sort((a, b) => a - b), middle = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  return median > 0 ? widths.at(-1) / median : null;
}

/** RSI(14) kiểu Wilder cho TỪNG nến (phần tử trước nến thứ `period` là null). Dùng để tìm phân kỳ. */
export function rsiSeries(closes, period = 14) {
  const out = new Array(closes.length).fill(null);
  if (closes.length <= period) return out;
  let gain = 0, loss = 0;
  for (let i = 1; i <= period; i++) { const d = closes[i] - closes[i - 1]; gain += Math.max(d, 0); loss += Math.max(-d, 0); }
  gain /= period; loss /= period;
  out[period] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
  for (let i = period + 1; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1];
    gain = (gain * (period - 1) + Math.max(d, 0)) / period; loss = (loss * (period - 1) + Math.max(-d, 0)) / period;
    out[i] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
  }
  return out;
}

/**
 * Tín hiệu ĐẢO CHIỀU trên khung 4h (và khung 1h so với 4h). Mỗi tín hiệu có `dir`: chiều mà nó báo giá có thể quay sang.
 *  - Phân kỳ RSI 4h: giá tạo đáy thấp hơn mà RSI tạo đáy cao hơn (báo tăng), hoặc giá tạo đỉnh cao hơn mà RSI tạo đỉnh thấp hơn (báo giảm).
 *    So nửa trước và nửa sau của `look` nến đã đóng gần nhất; hai đáy/đỉnh phải cách nhau từ 5 nến.
 *  - MACD 4h vừa cắt lên / cắt xuống (trong 3 nến gần nhất).
 *  - Khung 1h đã đổi chiều ngược khung 4h (thường đổi trước khi khung 4h kịp đổi).
 * @param {{k4h: Array, tf: object}} p  @returns {{dir: "tăng"|"giảm", vi: string, en: string}[]}
 */
export function reversalSignals({ k4h = [], tf = {}, fr = FRAMES_SWING }, { look = 40 } = {}) {
  const { M, Me, Lo, Loe } = frameWords(fr);
  const out = [];
  const rows = k4h.slice(-look);
  if (rows.length >= 30) {
    const closes = k4h.map((k) => Number(k[4])), rsiAll = rsiSeries(closes), off = k4h.length - rows.length;
    const half = Math.floor(rows.length / 2);
    const pick = (from, to, col, min) => { let b = from; for (let i = from; i < to; i++) if (min ? Number(rows[i][col]) < Number(rows[b][col]) : Number(rows[i][col]) > Number(rows[b][col])) b = i; return b; };
    const l1 = pick(0, half, 3, true), l2 = pick(half, rows.length, 3, true);
    const h1 = pick(0, half, 2, false), h2 = pick(half, rows.length, 2, false);
    const r = (i) => rsiAll[off + i];
    if (l2 - l1 >= 5 && has(r(l1)) && has(r(l2)) && Number(rows[l2][3]) < Number(rows[l1][3]) && r(l2) > r(l1) + 2) out.push({ dir: "tăng", vi: `RSI khung ${M} phân kỳ tăng (giá tạo đáy thấp hơn nhưng RSI tạo đáy cao hơn)`, en: `bullish RSI divergence on the ${Me} (lower low in price, higher low in RSI)` });
    if (h2 - h1 >= 5 && has(r(h1)) && has(r(h2)) && Number(rows[h2][2]) > Number(rows[h1][2]) && r(h2) < r(h1) - 2) out.push({ dir: "giảm", vi: `RSI khung ${M} phân kỳ giảm (giá tạo đỉnh cao hơn nhưng RSI tạo đỉnh thấp hơn)`, en: `bearish RSI divergence on the ${Me} (higher high in price, lower high in RSI)` });
  }
  const cross = tf?.["4h"]?.macd?.cross;
  if (cross === "tăng") out.push({ dir: "tăng", vi: `MACD khung ${M} vừa cắt lên`, en: `${Me} MACD just crossed up` });
  if (cross === "giảm") out.push({ dir: "giảm", vi: `MACD khung ${M} vừa cắt xuống`, en: `${Me} MACD just crossed down` });
  const t4 = tf?.["4h"]?.trend, t1 = tf?.["1h"]?.trend;
  if (t4 === "giảm" && t1 === "tăng") out.push({ dir: "tăng", vi: `khung ${Lo} đã quay lên trong khi khung ${M} còn giảm`, en: `the ${Loe} has turned up while the ${Me} is still down` });
  if (t4 === "tăng" && t1 === "giảm") out.push({ dir: "giảm", vi: `khung ${Lo} đã quay xuống trong khi khung ${M} còn tăng`, en: `the ${Loe} has turned down while the ${Me} is still up` });
  return out;
}

/**
 * ENTRY, SL, TP1, TP2 CÓ CƠ SỞ (chủ dự án yêu cầu 22:36 ngày 10/11/2026: "SL và TP phải có cơ sở, không phải chỉ là lợi nhuận được").
 * Mỗi mốc gắn với một MỐC CẤU TRÚC có thật trên biểu đồ và khối 🧭 ghi rõ mốc đó là gì:
 *  - ENTRY: từ EMA20 khung chính ra tối đa ENTRY_ATR lần ATR về phía giá. Giá ngoài vùng này thì `inZone` = false (chờ giá hồi về).
 *    `ref` = điểm tham chiếu tính rủi ro: giá hiện tại nếu trong vùng, ngược lại là mép vùng gần giá.
 *  - SL: ngay QUA mốc cấu trúc gần nhất nằm sau lưng entry (vùng hỗ trợ khi tăng, kháng cự khi giảm, hoặc EMA50 khung chính), thêm đệm
 *    SL_BUFFER_ATR lần ATR. Mốc phải cho khoảng cách từ SL_MIN_ATR tới SL_MAX_ATR lần ATR (gần hơn thì dao động thường cũng quét, lấy mốc kế tiếp;
 *    xa hơn thì rủi ro quá lớn). Không có mốc nào trong tầm: lùi về 1,5 lần ATR và ghi rõ là theo ATR (`slBasis.kind` = "atr").
 *  - TP1: ngay TRƯỚC vùng cản gần nhất phía trước (kháng cự khi tăng, hỗ trợ khi giảm, đỉnh/đáy 24 giờ): nơi giá dễ khựng lại nhất.
 *    TP2: ngay trước vùng cản KẾ TIẾP. Không còn vùng cản đã biết phía trước thì ước theo bội số rủi ro (1–1,5R, 2–3R) và ghi rõ là ước tính.
 *  - `rr1`, `rr2`: tỉ lệ lợi nhuận/rủi ro tới TP1 và TP2 (tính tới mép gần của khoảng TP). Đây là KẾT QUẢ của các mốc, không phải thứ định ra các mốc.
 * Vùng cản nhận số hoặc { price, vi, en } (nhãn để ghi vào bài). Mọi khoảng xếp theo giá tăng dần [thấp, cao].
 * @returns {null | {entry, zone, inZone, ref, sl, slFar, slBasis, slAtr, riskPct, tp1, tp2, tp1Basis, tp2Basis, tp1Pct, tp2Pct, rr1, rr2, rr, room, wall, invalid, target}}
 *  invalid = mốc SL xa (giá chạm là sai), target = mép gần của TP1 (giá chạm là đạt): hai mốc sổ kết quả dùng để chấm.
 */
/**
 * TP3 (chủ dự án duyệt 11/11/2026: "chọn TP1, TP2, TP3"): ngay trước vùng cản THỨ BA phía trước (cách vùng cản của TP2 từ TP3_GAP_ATR lần ATR).
 * Không còn vùng cản đã biết thì ước theo bội số rủi ro, nằm xa hơn TP2 ít nhất 1R (hoặc 0,5 lần ATR), và ghi rõ là ước tính.
 * @returns {null | {zone: [number, number], basis: object}}  null khi mức ước tính không hợp lệ (giá âm)
 */
function thirdTarget({ up, R, atr, ahead, w2, tp2, zoneAt }) {
  const sign = up ? 1 : -1, far2 = up ? tp2[1] : tp2[0]; // mép xa của khoảng TP2
  const w3 = w2 ? ahead.find((r) => sign * (r.price - w2.price) >= TP3_GAP_ATR * atr) || null : null;
  if (w3) {
    const zone = zoneAt(w3);
    if (sign * ((up ? zone[0] : zone[1]) - far2) > 0) return { zone, basis: { kind: "level", price: w3.price, vi: `ngay trước ${w3.vi} ${fmtLevel(w3.price, "vi")}`, en: `just before ${w3.en} ${fmtLevel(w3.price, "en")}` } };
  }
  const near = far2 + sign * Math.max(R, TP3_GAP_ATR * atr), zone = up ? [near, near + R] : [near - R, near];
  if (!(zone[0] > 0)) return null;
  return { zone, basis: { kind: "r", price: null, vi: "chỉ khi giá qua TP2; phía sau không còn vùng cản đã biết nên ước theo bội số rủi ro", en: "only once TP2 is cleared; no known level beyond, estimated from risk multiples" } };
}
/** Các trường TP3 của `levels` (rỗng khi không có TP3). */
const tp3Fields = (t3, { up, ref, R }) => {
  if (!t3) return { tp3: null, tp3Basis: null, tp3Pct: null, rr3: null };
  const near = up ? t3.zone[0] : t3.zone[1], sign = up ? 1 : -1;
  return { tp3: t3.zone, tp3Basis: t3.basis, tp3Pct: Number(((near / ref - 1) * 100).toFixed(2)), rr3: Number(((sign * (near - ref)) / R).toFixed(2)) };
};

export function trendLevels({ dir, price, ema20, ema50, atr, supports = [], resistances = [], support = null, resistance = null, fr = FRAMES_SWING }) {
  if ((dir !== "tăng" && dir !== "giảm") || ![price, ema20, ema50, atr].every(has) || !(atr > 0)) return null;
  const up = dir === "tăng", sign = up ? 1 : -1;
  if (up ? !(price > ema20 && ema20 > ema50) : !(price < ema20 && ema20 < ema50)) return null;
  const M = fr.mid.vi, Me = fr.mid.en;
  const edge = ema20 + sign * ENTRY_ATR * atr;
  const inZone = up ? price <= edge : price >= edge;
  const ref = inZone ? price : edge;
  const entry = up ? [ema20, ref] : [ref, ema20];
  const lv = (x, vi, en) => (has(x) ? { price: x, vi, en } : x && has(x.price) ? { price: x.price, vi: x.vi || vi, en: x.en || en } : null);
  const uniq = (rows) => rows.filter(Boolean).filter((r) => r.price > 0).sort((a, b) => a.price - b.price).filter((r, i, a) => i === 0 || Math.abs(r.price - a[i - 1].price) > 0.1 * atr);
  const sups = uniq([...supports, support].map((x) => lv(x, "hỗ trợ", "support")));
  const ress = uniq([...resistances, resistance].map((x) => lv(x, "kháng cự", "resistance")));
  // --- SL: qua mốc cấu trúc gần nhất sau lưng entry, trong tầm 1–2 lần ATR ---
  const behind = [...(up ? sups : ress), { price: ema50, vi: `EMA50 khung ${M}`, en: `the ${Me} EMA50` }]
    .filter((r) => (up ? r.price < ref : r.price > ref)).sort((a, b) => sign * (b.price - a.price)); // gần entry nhất trước
  let slFar = null, slBasis = null;
  for (const r of behind) {
    // Mốc cùng phía nằm sát ngay sau mốc này (trong 0,6 lần ATR) thuộc cùng một cụm: SL phải ra sau CẢ CỤM, không dừng lơ lửng giữa hai mốc
    // (lỗi của bài DASH 11/11/2026; scenarioIssues kiểm lại điều này trước khi đăng).
    const cluster = behind.filter((c) => c !== r && sign * (r.price - c.price) > 0.05 * atr && sign * (r.price - c.price) <= SL_CLUSTER_ATR * atr).sort((x, y) => sign * (x.price - y.price))[0] || null; // mốc xa nhất của cụm
    const edge = cluster || r;
    const far = edge.price - sign * SL_BUFFER_ATR * atr, dist = sign * (ref - far);
    if (dist < SL_MIN_ATR * atr) continue;      // quá sát: dao động bình thường cũng chạm
    if (dist > SL_MAX_ATR * atr) { if (cluster) continue; break; } // cụm quá sâu thì thử mốc khác; mốc đơn quá xa thì các mốc sau còn xa hơn
    const side = up ? ["dưới", "below"] : ["trên", "above"];
    slFar = far;
    slBasis = { levels: cluster ? [r.price, cluster.price] : [r.price], behind: behind.map((x) => x.price), kind: "level", price: edge.price,
      vi: cluster ? `${side[0]} cả ${r.vi} ${fmtLevel(r.price, "vi")} và ${cluster.vi} ${fmtLevel(cluster.price, "vi")}` : `ngay ${side[0]} ${r.vi} ${fmtLevel(r.price, "vi")}`,
      en: cluster ? `${side[1]} both ${r.en} ${fmtLevel(r.price, "en")} and ${cluster.en} ${fmtLevel(cluster.price, "en")}` : `just ${side[1]} ${r.en} ${fmtLevel(r.price, "en")}` };
    break;
  }
  if (slFar === null) {
    slFar = ref - sign * SL_FALLBACK_ATR * atr;
    slBasis = { kind: "atr", price: null, vi: `theo ${String(SL_FALLBACK_ATR).replace(".", ",")} lần ATR khung ${M} (không có ${up ? "hỗ trợ" : "kháng cự"} nào trong tầm 1–2 lần ATR)`, en: `${SL_FALLBACK_ATR}x ${Me} ATR (no ${up ? "support" : "resistance"} within 1–2 ATR)` };
  }
  if (!(slFar > 0)) return null;
  const R = sign * (ref - slFar);
  const slNear = slFar + sign * SL_BUFFER_ATR * atr;
  // --- TP: ngay trước các vùng cản phía trước ---
  // chỉ xét vùng cản trong tầm 12 lần ATR: xa hơn thì không phải mục tiêu của một kịch bản ngắn
  const ahead = (up ? ress : sups).filter((r) => (up ? r.price > ref : r.price < ref) && Math.abs(r.price - ref) <= 12 * atr).sort((a, b) => sign * (a.price - b.price)); // gần nhất trước
  const zoneAt = (w) => { const far = w.price - sign * TP_GAP_ATR * atr, near = w.price - sign * TP_ZONE_ATR * atr; return up ? [Math.max(near, ref + 0.05 * atr), far] : [far, Math.min(near, ref - 0.05 * atr)]; };
  const zoneR = ([a, b]) => { const lo = ref + sign * a * R, hi = ref + sign * b * R; return up ? [lo, hi] : [hi, lo]; };
  const nearEdge = (z) => (up ? z[0] : z[1]);
  const w1 = ahead[0] || null;
  const TP1_R = fr.long ? TP1_R_LONG : TP1_R_OLD, TP2_R = fr.long ? TP2_R_LONG : TP2_R_OLD;
  const tp1 = w1 ? zoneAt(w1) : zoneR(TP1_R);
  const tp1Basis = w1 ? { kind: "level", price: w1.price, vi: `ngay trước ${w1.vi} ${fmtLevel(w1.price, "vi")}`, en: `just before ${w1.en} ${fmtLevel(w1.price, "en")}` }
    : { kind: "r", price: null, vi: `không có vùng cản đã biết phía trước, ước ${String(TP1_R[0])}–${String(TP1_R[1]).replace(".", ",")} lần rủi ro`, en: `no known level ahead, estimated at ${TP1_R[0]}–${TP1_R[1]}x risk` };
  // TP2: vùng cản kế tiếp, cách vùng TP1 ít nhất 0,5 lần ATR; không có thì ước theo rủi ro (và phải xa hơn TP1)
  const w2 = w1 ? ahead.find((r) => sign * (r.price - w1.price) >= 0.5 * atr) || null : null;
  let tp2 = w2 ? zoneAt(w2) : zoneR(TP2_R);
  if (!w2 && sign * (nearEdge(tp2) - (up ? tp1[1] : tp1[0])) <= 0) { const base = w1 ? w1.price : ref + sign * TP1_R[1] * R; tp2 = up ? [base + 1 * R, base + 2 * R] : [base - 2 * R, base - 1 * R]; }
  const tp2Basis = w2 ? { kind: "level", price: w2.price, vi: `ngay trước ${w2.vi} ${fmtLevel(w2.price, "vi")}`, en: `just before ${w2.en} ${fmtLevel(w2.price, "en")}` }
    : w1 ? { kind: "r", price: null, vi: `chỉ khi giá qua ${fmtLevel(w1.price, "vi")}; phía sau không còn vùng cản đã biết nên ước theo bội số rủi ro`, en: `only once ${fmtLevel(w1.price, "en")} is cleared; no known level beyond, estimated from risk multiples` }
    : { kind: "r", price: null, vi: `ước ${TP2_R[0]}–${TP2_R[1]} lần rủi ro`, en: `estimated at ${TP2_R[0]}–${TP2_R[1]}x risk` };
  if (!(nearEdge(tp2) > 0) || !(nearEdge(tp1) > 0)) return null;
  const pct = (v) => Number(((v / ref - 1) * 100).toFixed(2));
  const rrOf = (z) => Number(((sign * (nearEdge(z) - ref)) / R).toFixed(2));
  const rr1 = rrOf(tp1), rr2 = rrOf(tp2);
  return {
    entry, zone: entry, inZone, ref, sl: up ? [slFar, slNear] : [slNear, slFar], slFar, slBasis, slFrom: slBasis.kind, slAtr: Number((R / atr).toFixed(2)), riskPct: Number(((R / ref) * 100).toFixed(2)),
    tp1, tp2, tp1Basis, tp2Basis, tp1Pct: pct(nearEdge(tp1)), tp2Pct: pct(nearEdge(tp2)), rr1, rr2, rr: rr2, ...tp3Fields(thirdTarget({ up, R, atr, ahead, w2, tp2, zoneAt }), { up, ref, R }),
    room: w1 ? Number(((sign * (w1.price - ref)) / R).toFixed(2)) : null, wall: w1 ? w1.price : null, invalid: slFar, target: nearEdge(tp1),
  };
}
// "Binance spot 150 nghìn, Binance Futures 77 nghìn, 2 sàn: mốc cứng, đứng ít nhất 45 phút" — tường nằm ở sàn nào, bao nhiêu, bao lâu
export const wallVenues = (w, lang = "vi") => {
  const k = (v) => Math.round(v / 1000).toLocaleString(lang === "en" ? "en-US" : "vi-VN");
  const vs = (w.venues || []).map((v) => (lang === "en" ? `${v.name} ${k(v.usd)}k` : `${v.name} ${usdVi(v.usd)}`)).join(", ");
  const n = (w.venues || []).length + (w.seenBy || []).length;
  const seen = w.seenBy?.length ? (lang === "en" ? `, also seen on ${w.seenBy.join(", ")}` : `, n8n còn thấy ở ${w.seenBy.join(", ")}`) : "";
  const hard = w.hard ? (lang === "en" ? `${n} venues: a HARD level` : `${n} sàn: mốc CỨNG`) : (lang === "en" ? "one venue only: a weaker level" : "chỉ một sàn: mốc yếu hơn");
  const age = typeof w.minutes === "number" ? (lang === "en" ? `, standing for at least ${w.minutes} min` : `, đã đứng ít nhất ${w.minutes} phút`) : "";
  return `${vs || (lang === "en" ? "one venue" : "một sàn")}${seen}; ${hard}${age}`;
};
// Số tiền viết theo cách đọc tiếng Việt: dưới 1 triệu ghi "nghìn", từ 1 triệu ghi "triệu" (3.817 nghìn USDT -> 3,8 triệu USDT).
export const usdVi = (v) => (v >= 1e6 ? `${(v / 1e6).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} triệu` : `${Math.round(v / 1000).toLocaleString("vi-VN")} nghìn`);
const fmtLevel = (v, lang) => Number(v.toPrecision(4)).toLocaleString(lang === "en" ? "en-US" : "vi-VN", { maximumFractionDigits: 10 });

/**
 * Chấm điểm kịch bản theo xu hướng.
 * @param {object} p
 *  tf {"1h","4h","1d"} từ analyzeTimeframe; buyPct24h: % mua chủ động 24 giờ trên Binance spot; price; squeeze; volumeSpike4h;
 *  topLongPct, crowdLongPct, oiChange24hPct, fundingPct8h: số gộp các sàn phái sinh; fundingRank, oiRank: thứ hạng so với 30 ngày của chính coin;
 *  change24hPct; depthUsd; pumpLevel; small: coin nhỏ lẻ (vốn hoá nhỏ, đang nóng, hoặc sổ lệnh mỏng);
 *  btcTrend4h, btcCorr, independent: bối cảnh BTC; unlockDays, unlockPct; macro: nhãn tin vĩ mô đang chặn;
 *  reversals: kết quả reversalSignals(); supports, resistances: các vùng cản.
 * @returns {{ok, watch, dir, frames, score, rr, levels, flow: {state, vi, en}, signals, cautions, independent, small, btc, distAtr, buyPct24h, why}}
 *  ok: đạt và giá đang trong vùng entry. watch: mọi thứ đạt nhưng giá chưa về vùng entry (n8n lưu lại xét tiếp).
 *  score: thang 10. signals / cautions: [{vi, en}] các điểm cộng và điểm trừ đáng nói trong bài.
 */
export function trendSetup({ tf, buyPct24h, buyPct15m, buyPct1h, buyPct4h, price, squeeze, volumeSpike4h, topLongPct, oiChange24hPct, fundingPct8h, crowdLongPct, depthUsd, pumpLevel,
  small = false, strict = false, change24hPct, btcTrend4h, btcCorr, independent = false, fundingRank, oiRank, unlockDays, unlockPct, macro,
  reversals = [], supports = [], resistances = [], venue = "Binance spot", fr = FRAMES_SWING, btcStrength = null, edgeWalls = [], btcMomentum = null }) {
  // Ba khung của kịch bản nằm ở ba "ô" tf["1d"] (khung lớn), tf["4h"] (khung chính), tf["1h"] (khung nhỏ). `fr` cho biết mỗi ô thật ra là khung nào:
  // mặc định ngày / 4h / 1h; LƯỚT SÓNG NGẮN (FRAMES_SCALP): 4h / 1h / 15 phút. Mọi câu chữ lấy tên khung từ đây.
  const { H, M, Lo, Me, Loe, nm } = frameWords(fr);
  const FRAME_NAME = nm;
  const t = (k) => tf?.[k]?.trend;
  const f4 = tf?.["4h"] || {};
  // DÒNG TIỀN NGẮN HẠN (chủ dự án chốt 22:15 ngày 10/11/2026: "lướt sóng ngắn, 24 giờ là quá lâu"): số chính là mua chủ động
  // 1 GIỜ gần nhất; 4 GIỜ là bối cảnh (không được ngược hẳn); 15 PHÚT cho biết ngay lúc này bên nào đang đánh.
  // Không có nến 15 phút (kiểm thử cũ, nguồn lỗi) thì lùi về số 24 giờ như trước.
  const shortFlow = has(buyPct1h);
  const flowPct = shortFlow ? buyPct1h : has(buyPct24h) ? buyPct24h : null;
  const ctxPct = shortFlow && has(buyPct4h) ? buyPct4h : null;   // bối cảnh 4 giờ
  const nowPct = shortFlow && has(buyPct15m) ? buyPct15m : null; // 15 phút gần nhất
  const dir = t("4h") === "tăng" || t("4h") === "giảm" ? t("4h") : null;
  const isSmall = Boolean(small || strict || independent);
  // COIN CÓ ĐI THEO BTC KHÔNG (chủ dự án 11/11/2026): coin đi riêng (coin nhỏ/đang nóng, tương quan thấp) HOẶC bất kỳ coin nào có tương quan 72 giờ
  // với BTC dưới BTC_CORR_FREE (ví dụ TRX, coin lớn nhưng tương quan 0,27) thì KHÔNG xét BTC; nhóm này xét đà của chính coin (mục 6b).
  // Không biết tương quan thì coi là đi theo BTC (thận trọng).
  const followsBtc = !independent && !(has(btcCorr) && Math.abs(btcCorr) < BTC_CORR_FREE);
  const base = { ok: false, watch: false, near: false, fr, dir, frames: [], score: null, rr: null, levels: null, flow: null, signals: [], cautions: [], independent: Boolean(independent), small: isSmall,
    btc: { trend4h: btcTrend4h ?? null, corr: has(btcCorr) ? btcCorr : null, momentum: btcMomentum ?? null, follows: followsBtc, strength: btcStrength ?? null }, distAtr: null, buyPct24h: flowPct, flowWin: { m15: nowPct, h1: shortFlow ? buyPct1h : null, h4: ctxPct, d1: has(buyPct24h) ? buyPct24h : null } };
  const no = (why, extra = {}) => ({ ...base, ...extra, why });
  if (macro) return no(`đang quanh giờ ra tin vĩ mô (${macro}): giá dễ giật cả hai chiều, chờ tin ra xong`);
  if (!dir) return no(`khung ${M} chưa có xu hướng (giá chưa nằm hẳn trên hoặc dưới EMA20 và EMA50)`);
  const up = dir === "tăng", opposite = up ? "giảm" : "tăng", sign = up ? 1 : -1;
  const frames = ["1d", "4h", "1h"].filter((k) => t(k) === dir);
  const against = ["1d", "1h"].filter((k) => t(k) === opposite);
  const A = { frames };
  // --- Chốt cứng về khung ---
  // Chiều giảm thiếu một khung (khung còn lại không tăng): luật KHÔNG tự lập, nhưng coi là GẦN ĐẠT để AI thẩm định (soft).
  const soft = [];
  if (!up && frames.length < 3) {
    if (frames.length < 2 || against.length) return no(`chiều giảm cần cả ba khung ${H}, ${M}, ${Lo} cùng giảm mới coi là tín hiệu rõ`, A);
    soft.push(`chiều giảm cần cả ba khung ${H}, ${M}, ${Lo} cùng giảm mới coi là tín hiệu rõ (mới có ${frames.map((k) => FRAME_NAME.vi[k]).join(", ")})`);
  }
  if (up && independent && t("1h") !== "tăng") return no(`coin đi riêng cần cả khung ${M} và ${Lo} cùng tăng`, A);
  // XU HƯỚNG CHÍNH LÀM CHỦ (chủ dự án duyệt 11/11/2026, theo giáo trình: lý thuyết Dow, luật 1–2 của Murphy): khung lớn quyết định hướng,
  // khung chính và khung nhỏ chỉ để tìm điểm vào. Khung lớn đang giảm thì KHÔNG lập kịch bản tăng (trước đây chỉ bị trừ 1 điểm), kể cả coin đi riêng.
  // Chiều giảm đã có luật chặt hơn ở trên (cần cả ba khung). Khung lớn đi ngang: vẫn xét, điểm thấp hơn.
  if (up && t("1d") === "giảm") return no(`xu hướng chính (khung ${H}) đang giảm: không lập kịch bản tăng ngược xu hướng chính`, A);
  // --- Chốt cứng về bối cảnh ---
  if (has(depthUsd) && depthUsd < DEPTH_MIN_USD) return no(`sổ lệnh quá mỏng (khoảng ${vi(depthUsd / 1000, 0)} nghìn USDT trong ±2% quanh giá): mức giá kỹ thuật không đáng tin`, A);
  if (pumpLevel === "cao") return no("rủi ro bơm xả đang ở mức cao", A);
  if (followsBtc && (btcTrend4h === "tăng" || btcTrend4h === "giảm") && btcTrend4h === opposite) return no(`BTC khung ${M} đang ${btcTrend4h}: coin này đi theo BTC nên không lập kịch bản ${dir} ngược chiều BTC`, A);
  // ĐÀ CỦA BTC (11/11/2026): coin đi theo BTC thì không lập kịch bản NGƯỢC đà ngắn hạn của BTC, dù nhãn xu hướng EMA của BTC còn cùng chiều.
  // BTC đang hồi lên (MACD tăng dần) thì chưa short; BTC đang yếu dần thì chưa long. Không rõ đà (null) thì không chặn.
  // NGOẠI LỆ THEO SỨC MẠNH CỦA COIN (chủ dự án 11/11/2026: "BTC hồi lên mà nó không hồi nổi, coin rất yếu thì short có thể ưu tiên hơn"):
  // coin đang YẾU hơn BTC trong 24 giờ thì vẫn được xét short dù BTC đang hồi; coin đang MẠNH hơn BTC thì vẫn được xét long dù BTC đang yếu đi.
  if (followsBtc && btcMomentum === opposite && !strengthAllows(btcStrength, up)) return no(`BTC khung ${M} đang ${btcMomentum === "tăng" ? "hồi lên" : "yếu đi"} (MACD khung ${M} của BTC đang ${btcMomentum} dần): coin này đi theo BTC nên chưa lập kịch bản ${dir} lúc này`, A);
  if (up && has(unlockDays) && has(unlockPct) && unlockDays <= UNLOCK_DAYS && unlockPct >= UNLOCK_PCT) return no(`còn ${unlockDays} ngày tới đợt mở khoá ${vi(unlockPct, 2)}% tổng cung: áp lực bán sắp tới`, A);
  // --- DÒNG TIỀN (quan trọng nhất) ---
  if (flowPct === null) return no(`không có số liệu mua bán chủ động trên ${venue}`, A);
  const withMove = has(change24hPct) ? (up ? change24hPct > 0 : change24hPct < 0) : null;
  const oiBig = has(oiChange24hPct) && oiChange24hPct > 0 && (oiChange24hPct >= OI_UP || (oiChange24hPct >= 1 && has(oiRank) && oiRank >= OI_RANK_UP)); // dưới 1% thì không coi là tăng dù xếp hạng cao
  const oiNew = oiBig && withMove !== false;                                        // giá và OI cùng đi: có vị thế mới
  const oiLeaving = withMove === true && has(oiChange24hPct) && oiChange24hPct <= OI_DROP; // giá đi mà OI giảm mạnh: phe ngược chiều đóng lệnh
  // "vào": 1 giờ ủng hộ và 4 giờ không ngược (từ 50% trở lên với chiều tăng). "ra": cả 1 giờ lẫn 4 giờ cùng ngược chiều.
  // 1 giờ ngược mà 4 giờ vẫn ủng hộ (nhịp nghỉ ngắn) thì chỉ là "cân bằng".
  const ctxOk = ctxPct === null || (up ? ctxPct >= 50 : ctxPct <= 50);
  const ctxWith = ctxPct !== null && (up ? ctxPct >= FLOW_IN : ctxPct <= FLOW_OUT);
  const spotIn = (up ? flowPct >= FLOW_IN : flowPct <= FLOW_OUT) && ctxOk;
  const spotOut = (up ? flowPct <= FLOW_OUT : flowPct >= FLOW_IN) && !ctxWith;
  const flowState = spotOut ? "ra" : spotIn || (oiNew && !oiLeaving) ? "vào" : "cân bằng";
  const side = up ? "mua" : "bán";
  const sd = (v) => (up ? v : 100 - v); // % của phía cùng chiều kịch bản
  const flowVi = [shortFlow
    ? `${side} chủ động trên ${venue}: ${nowPct !== null ? `15 phút ${vi(sd(nowPct))}%, ` : ""}1 giờ ${vi(sd(flowPct))}%${ctxPct !== null ? `, 4 giờ ${vi(sd(ctxPct))}%` : ""}`
    : `${side} chủ động trên ${venue} ${vi(sd(flowPct))}% khối lượng 24 giờ`];
  const flowEn = [shortFlow
    ? `taker ${up ? "buys" : "sells"} on ${venue}: ${nowPct !== null ? `15m ${en(sd(nowPct))}%, ` : ""}1h ${en(sd(flowPct))}%${ctxPct !== null ? `, 4h ${en(sd(ctxPct))}%` : ""}`
    : `taker ${up ? "buys" : "sells"} on ${venue} ${en(sd(flowPct))}% of 24h volume`];
  if (oiNew) { flowVi.push(`OI tăng ${vi(oiChange24hPct)}% cùng chiều giá (có vị thế mới)`); flowEn.push(`OI up ${en(oiChange24hPct)}% with price (new positions)`); }
  if (oiLeaving) { flowVi.push(`OI giảm ${vi(Math.abs(oiChange24hPct))}% trong khi giá ${up ? "tăng" : "giảm"} (phe ${up ? "short" : "long"} đóng lệnh, không phải tiền mới)`); flowEn.push(`OI down ${en(Math.abs(oiChange24hPct))}% while price moves (${up ? "shorts" : "longs"} closing, not new money)`); }
  const flow = { state: flowState, vi: flowVi.join("; "), en: flowEn.join("; ") };
  const B = { ...A, flow };
  if (flowState === "ra") return no(`dòng tiền đang RA khỏi coin theo chiều ngược kịch bản (${flow.vi})`, B);
  if (!up && flowPct > FLOW_SELL_CLEAR) {
    const msg = `bán chủ động chưa áp đảo đủ rõ cho chiều giảm (mua chủ động ${flowPct.toFixed(1)}%, cần từ ${FLOW_SELL_CLEAR}% trở xuống${shortFlow ? ", tính trên 1 giờ gần nhất" : ""})`;
    soft.push(msg); // 46–52% (từ 52% là dòng tiền ngược chiều, đã loại ở trên): gần đạt, để AI thẩm định
  }
  // --- Coin nhỏ lẻ: nhìn theo cá voi ---
  const whaleWith = has(topLongPct) && (up ? topLongPct >= WHALE_LONG : topLongPct <= WHALE_SHORT);
  // Top trader trên các sàn thường giữ trên 50% ở phía long ngay cả khi giá giảm (số liệu thật tối 10/11/2026: APT 61,7%, AAVE 58,4%, CAKE 69,2%
  // đều đang giảm cả ba khung). Vì vậy với chiều GIẢM, chỉ coi là "ngược chiều" khi từ WHALE_LONG_HIGH; và ngược chiều không còn là chốt cứng:
  // coin nhỏ lẻ bị trừ điểm gấp đôi và kịch bản thành GẦN ĐẠT (để AI thẩm định), không tự đăng.
  const whaleAgainst = has(topLongPct) && (up ? topLongPct <= WHALE_SHORT : topLongPct >= WHALE_LONG_HIGH);
  if (isSmall && whaleAgainst) soft.push(`coin nhỏ lẻ nhìn theo cá voi: top trader ${up ? "chỉ " : ""}giữ ${vi(topLongPct)}% giá trị vị thế ở phía long, ngược chiều kịch bản ${dir}`);
  // --- Mốc và tỉ lệ rủi ro ---
  const p = has(price) ? price : f4.last;
  const levels = trendLevels({ dir, price: p, ema20: f4.ema20, ema50: f4.ema50, atr: f4.atr, supports, resistances, fr });
  if (!levels) return no(`thiếu EMA20, EMA50 hoặc ATR khung ${M} nên không dựng được vùng entry và các mốc`, B);
  const distAtr = (sign * (p - f4.ema20)) / f4.atr;
  const C = { ...B, levels, rr: levels.rr, distAtr };
  // TP1 nằm ngay trước vùng cản gần nhất, nên R:R tới TP1 chính là "còn bao nhiêu chỗ cho giá chạy" so với rủi ro.
  if (levels.rr1 < minRr1(fr)) {
    const msg = `tỉ lệ rủi ro thấp: TP1 (${levels.tp1Basis.vi}) chỉ cách entry ${vi(levels.rr1, 2)} lần rủi ro (cần từ ${vi(minRr1(fr), 1)}R)`;
    return no(msg, C); // dưới 1R: loại hẳn (trước 11/11/2026: 0,2R–0,8R chỉ là "gần đạt", đưa cho AI)
  }

  // --- CHẤM ĐIỂM ---
  let pts = 0, max = 0;
  const signals = [], cautions = [];
  const plus = (n, s) => { pts += n; if (s) signals.push(s); };
  const minus = (n, s) => { pts -= n; if (s) cautions.push(s); };
  const wT = isSmall ? 0.5 : 1;   // phân tích kỹ thuật: coin lớn là chính, coin nhỏ lẻ chỉ tính nửa
  const wW = 1;                   // top trader: KHÔNG còn nhân đôi ở coin nhỏ lẻ (11/11/2026). Theo định nghĩa của Binance đây là 20% tài khoản có số dư ký quỹ lớn nhất, và tỉ lệ long/short chỉ là chỉ báo tâm lý
  // Thiếu số liệu nào (OI, top trader, funding) thì mục đó không tính vào thang điểm: không phạt coin vì thiếu dữ liệu.
  // 1. Dòng tiền (tối đa 4)
  max += has(oiChange24hPct) ? 4 : 3;
  if (spotIn && (up ? flowPct >= FLOW_STRONG : flowPct <= 100 - FLOW_STRONG)) pts += 2; else if (spotIn) pts += 1;
  // 15 phút gần nhất: bên cùng chiều đang đánh mạnh thì cộng điểm (đúng lúc); bên ngược chiều đang đánh mạnh thì trừ điểm và ghi cảnh báo
  if (nowPct !== null) {
    max += 1;
    if (up ? nowPct >= FLOW_STRONG : nowPct <= 100 - FLOW_STRONG) plus(1, { hard: true, vi: `15 phút gần nhất bên ${side} chủ động chiếm ${vi(sd(nowPct))}% trên ${venue}`, en: `in the last 15 minutes taker ${up ? "buys" : "sells"} were ${en(sd(nowPct))}% on ${venue}` });
    else if (up ? nowPct <= 100 - FLOW_STRONG : nowPct >= FLOW_STRONG) minus(1, { vi: `15 phút gần nhất bên ${up ? "bán" : "mua"} chủ động đang áp đảo (${vi(100 - sd(nowPct))}%) trên ${venue}`, en: `in the last 15 minutes taker ${up ? "sells" : "buys"} dominated (${en(100 - sd(nowPct))}%) on ${venue}` });
  }
  if (oiNew) plus(1, { hard: true, vi: `giá và OI cùng ${up ? "tăng" : "đi theo chiều giảm"}: OI tăng ${vi(oiChange24hPct)}% trong 24 giờ${oiChange24hPct < OI_UP ? `, lớn hơn ${vi(oiRank, 0)}% số ngày trong 30 ngày của chính coin này` : ""}`, en: `price and OI moving together: OI up ${en(oiChange24hPct)}% in 24h` });
  if (oiLeaving) minus(2, { vi: `OI giảm ${vi(Math.abs(oiChange24hPct))}% trong khi giá ${up ? "tăng" : "giảm"}: chủ yếu là phe ${up ? "short" : "long"} đóng lệnh`, en: `OI down ${en(Math.abs(oiChange24hPct))}% while price moves: mostly ${up ? "shorts" : "longs"} closing` });
  if (has(volumeSpike4h) && volumeSpike4h >= VOL_SPIKE) plus(1, { hard: true, vi: `khối lượng nến ${M} đã đóng gấp ${vi(volumeSpike4h)} lần trung bình 20 nến trên ${venue}`, en: `last closed ${Me} candle traded ${en(volumeSpike4h)}x its 20-candle average on ${venue}` });
  // 2. Khung xu hướng (tối đa 3)
  max += 3; pts += frames.length - against.length;
  if (against.length) cautions.push({ vi: `khung ${against.map((k) => FRAME_NAME.vi[k]).join(", ")} đang ${opposite}`, en: `the ${against.map((k) => FRAME_NAME.en[k]).join(", ")} frame is ${up ? "down" : "up"}` });
  // 3. Cá voi (top trader)
  if (has(topLongPct)) max += wW;
  if (whaleWith) plus(wW, { hard: true, vi: `top trader ${up ? "" : "chỉ "}giữ ${vi(topLongPct)}% giá trị vị thế ở phía long (số gộp các sàn phái sinh)`, en: `top traders hold ${up ? "" : "only "}${en(topLongPct)}% of position value long (aggregated derivatives venues)` });
  else if (whaleAgainst) minus(wW, { vi: `top trader ${up ? "chỉ " : ""}giữ ${vi(topLongPct)}% giá trị vị thế ở phía long, ngược chiều kịch bản`, en: `top traders hold ${en(topLongPct)}% long, against the scenario` });
  // 4. Phân tích kỹ thuật (tối đa 3 x trọng số; tín hiệu đảo chiều cùng chiều ở mục 5 là điểm thưởng thêm)
  // 11/11/2026: bỏ điểm cộng "biên độ đang nén" (dải Bollinger hẹp báo sắp biến động mạnh nhưng KHÔNG cho biết chiều nào).
  // Thang điểm giữ nguyên (vẫn 3 x trọng số) để điểm của các kịch bản khác không đổi theo.
  max += 3 * wT;
  if (distAtr <= NEAR_ATR) plus(wT, up ? { vi: `giá đang hồi về sát EMA20 khung ${M}`, en: `price has pulled back to the ${Me} EMA20` } : { vi: `giá đang hồi lên sát EMA20 khung ${M}`, en: `price has bounced back up to the ${Me} EMA20` });
  const m = f4.macd;
  if (m && has(m.hist) && (up ? m.hist > 0 : m.hist < 0) && has(m.histPrev) && Math.abs(m.hist) > Math.abs(m.histPrev)) pts += wT;
  // 5. Tín hiệu đảo chiều: cùng chiều kịch bản là điểm cộng, ngược chiều là điểm trừ kèm cảnh báo
  const revWith = reversals.filter((r) => r.dir === dir), revAgainst = reversals.filter((r) => r.dir === opposite);
  if (revWith.length) plus(wT, revWith[0]);
  for (const r of revAgainst.slice(0, 2)) minus(1.5, { vi: `tín hiệu đảo chiều: ${r.vi}`, en: `reversal sign: ${r.en}` });
  // 5b. SỨC MẠNH SO VỚI BTC (chủ dự án chốt 22:38 ngày 10/11/2026, chỉ với coin đi theo BTC): BTC giảm mạnh mà coin giảm ít, BTC tăng nhẹ mà
  // coin tăng mạnh = coin MẠNH, ưu tiên long; ngược lại là coin YẾU, short tốt hơn. Nhãn lấy từ relstrength.mjs (24 giờ gần nhất, nến 1h).
  if (!independent && (btcStrength === "mạnh hơn BTC" || btcStrength === "yếu hơn BTC")) {
    const strong = btcStrength === "mạnh hơn BTC";
    max += 1;
    if (strong === up) plus(1, strong
      ? { vi: "coin đang MẠNH hơn BTC trong 24 giờ (BTC tăng thì coin tăng nhiều hơn, BTC giảm thì coin giảm ít hơn): ưu tiên chiều tăng", en: "the coin has been STRONGER than BTC over 24h: longs are favoured" }
      : { vi: "coin đang YẾU hơn BTC trong 24 giờ (BTC giảm thì coin giảm nhiều hơn, BTC tăng thì coin tăng ít hơn): hợp chiều giảm", en: "the coin has been WEAKER than BTC over 24h: shorts are favoured" });
    else minus(1.5, strong
      ? { vi: "coin đang MẠNH hơn BTC trong 24 giờ: short coin mạnh là kém ưu tiên", en: "the coin has been stronger than BTC over 24h: shorting strength is a lower-quality setup" }
      : { vi: "coin đang YẾU hơn BTC trong 24 giờ: long coin yếu là kém ưu tiên", en: "the coin has been weaker than BTC over 24h: buying weakness is a lower-quality setup" });
  }
  // 5c. TƯỜNG LỆNH Ở VÙNG BIÊN (flows.edgeWalls): tường cùng phía ở PHÍA TRƯỚC (tường bán ở kháng cự khi long) là nơi giá dễ rút râu rồi quay đầu,
  // bị trừ điểm; tường ở SAU LƯNG entry (tường mua ở hỗ trợ khi long) là lực đỡ, được cộng điểm. Lệnh chờ có thể bị rút nên chỉ tính 1 điểm.
  const wallAhead = edgeWalls.find((w) => w.side === (up ? "kháng cự" : "hỗ trợ")), wallBehind = edgeWalls.find((w) => w.side === (up ? "hỗ trợ" : "kháng cự"));
  const wallTxt = (w) => `khoảng ${usdVi(w.usd)} USDT ngay ${w.label} ${fmtLevel(w.level, "vi")} (${w.venues ? `${wallVenues(w)}; ` : ""}${vi(w.sharePct, 0)}% lệnh chờ ${w.side === "kháng cự" ? "bán" : "mua"} trong ±5%)`;
  // SL không được nằm TRƯỚC tường cùng phía (luật 4 của stopBeyond, bài XLM 11/11): tường mua ngay dưới SL của lệnh long (tường bán ngay trên SL
  // của lệnh short) là nơi giá dễ chạm tới rồi mới quay đầu, tức quét SL trước khi đi đúng hướng. trendLevels không biết tường nên chặn ở đây.
  if (wallBehind) {
    const wallEdge = has(wallBehind.far) ? wallBehind.far : wallBehind.level; // tường là một dải: xét tới MÉP XA của tường (bài TRX 12/11/2026)
    const beyond = sign * (levels.slFar - wallEdge); // > 0: mép xa của tường nằm xa entry hơn SL
    if (beyond > 0 && beyond <= SL_REACH_ATR * f4.atr) return no(`SL ${fmtLevel(levels.slFar, "vi")} nằm trước tường ${up ? "mua" : "bán"} ${fmtLevel(wallBehind.level, "vi")}${wallEdge !== wallBehind.level ? ` (lệnh của tường rải tới ${fmtLevel(wallEdge, "vi")})` : ""} (tường còn cách SL ${vi(beyond / f4.atr, 1)} lần ATR khung ${M}): giá dễ chạm tường, quét SL rồi mới quay đầu`, A);
  }
  if (wallAhead || wallBehind) max += 1;
  if (wallBehind) plus(1, { hard: true, vi: `tường ${up ? "mua" : "bán"} ${wallTxt(wallBehind)}: có lực ${up ? "đỡ" : "chặn"} sau lưng entry`, en: `a ${up ? "bid" : "ask"} wall of about ${en(wallBehind.usd / 1000, 0)}k USDT sits at ${fmtLevel(wallBehind.level, "en")}, behind the entry` });
  if (wallAhead) minus(1, { vi: `tường ${up ? "bán" : "mua"} ${wallTxt(wallAhead)}: giá chạm vùng này dễ rút râu rồi quay đầu`, en: `an ${up ? "ask" : "bid"} wall of about ${en(wallAhead.usd / 1000, 0)}k USDT sits at ${fmtLevel(wallAhead.level, "en")}: price may wick and reverse there` });
  if (followsBtc && btcMomentum === opposite) cautions.push(up
    ? { vi: `BTC khung ${M} đang yếu đi; kịch bản tăng vẫn được xét vì coin đang mạnh hơn BTC`, en: `BTC is fading on the ${Me}; the long stands only because the coin is stronger than BTC` }
    : { vi: `BTC khung ${M} đang hồi lên; kịch bản giảm vẫn được xét vì coin đang yếu hơn BTC (BTC hồi mà coin không hồi theo)`, en: `BTC is bouncing on the ${Me}; the short stands only because the coin is weaker than BTC` });
  // 6b. COIN KHÔNG ĐI THEO BTC: thay cho BTC, xét đà của CHÍNH coin trên khung chính (MACD). Chỉ là điểm trừ kèm cảnh báo, không chặn cứng:
  // kịch bản xu hướng vào ở nhịp hồi về EMA20 nên đà ngắn hạn tạm ngược là chuyện thường, và chưa có số liệu nào về nhóm này.
  if (!followsBtc && macdMomentum(m, p) === opposite) minus(1, { vi: `coin không đi theo BTC: đà khung ${M} của chính coin đang ${up ? "yếu đi" : "hồi lên"} (MACD ${opposite} dần)`, en: `not tracking BTC: the coin's own ${Me} momentum is ${up ? "fading" : "recovering"}` });
  // 6. BTC (chỉ với coin đi theo BTC)
  if (!independent && btcTrend4h) { max += 1; if (btcTrend4h === dir) pts += 1; }
  // 7. Funding và đám đông: vị thế cùng chiều quá đông thì trừ điểm
  if (has(fundingPct8h)) max += 1;
  const fundingHot = has(fundingPct8h) && (up ? fundingPct8h >= FUNDING_HOT || (has(fundingRank) && fundingRank >= FUNDING_RANK_HOT && fundingPct8h > 0)
    : fundingPct8h <= -FUNDING_HOT || (has(fundingRank) && fundingRank <= 100 - FUNDING_RANK_HOT && fundingPct8h < 0));
  if (fundingHot) minus(2, { vi: `funding ${vi(fundingPct8h, 4)}%/8h${has(fundingRank) && Math.abs(fundingPct8h) < FUNDING_HOT ? `, ${up ? "cao" : "thấp"} hơn ${vi(up ? fundingRank : 100 - fundingRank, 0)}% số kỳ trong 30 ngày của chính coin này` : ""}: phe ${up ? "long" : "short"} đang đông, dễ bị quét ngược`, en: `funding at ${en(fundingPct8h, 4)}%/8h: ${up ? "longs" : "shorts"} are crowded` });
  else if (has(fundingPct8h) && (up ? fundingPct8h <= 0 : fundingPct8h >= 0.03)) plus(1, { hard: true, vi: `funding ${vi(fundingPct8h, 4)}%/8h trong khi giá giữ xu hướng ${dir}: phe ${up ? "short" : "long"} đang trả phí`, en: `funding at ${en(fundingPct8h, 4)}%/8h while the trend holds: ${up ? "shorts" : "longs"} are paying` });
  if (has(crowdLongPct) && (up ? crowdLongPct >= CROWD_MAX : crowdLongPct <= 100 - CROWD_MAX)) minus(1, { vi: `đám đông đã dồn về phía ${up ? "long" : "short"} (${vi(crowdLongPct)}% tài khoản long)`, en: `the crowd is already ${up ? "long" : "short"} (${en(crowdLongPct)}% of accounts long)` });
  // 8. Tỉ lệ rủi ro: đường tới TP2 (2R) không bị vùng cản chặn
  max += 1; if (levels.rr2 >= 2 || levels.rr1 >= GOOD_ROOM) pts += 1;
  if (levels.slBasis.kind === "atr") cautions.push({ vi: `SL đặt theo ATR vì không có mốc cấu trúc trong tầm`, en: `stop is ATR-based: no structural level within range` });

  const score = Math.max(0, Math.min(10, Math.round((pts / max) * 10)));
  const D = { ...C, score, signals, cautions };
  // Coin nhỏ lẻ nhìn theo cá voi: phải có ít nhất một dấu hiệu từ top trader, OI, funding hoặc khối lượng (đường giá thôi là chưa đủ).
  // near: true = GẦN ĐẠT. Không tự đăng, nhưng đáng để AI thẩm định (review.mjs) vì chỉ trượt ở điều kiện mềm.
  // Chiều GIẢM cũng có gần đạt (điểm từ 4) nhưng AI phải tin cậy từ 70 mới đăng: short phải thật rõ.
  if (isSmall && !signals.some((x) => x.hard)) return no("coin nhỏ lẻ nhìn theo cá voi: chưa có dấu hiệu nào từ top trader, OI, funding hoặc khối lượng", { ...D, near: score >= MIN_SCORE && levels.inZone && (up || frames.length >= 2) });
  // Dòng tiền là quan trọng nhất: dòng tiền chưa rõ (cân bằng) thì cần điểm cao hơn một bậc.
  if (flowState === "cân bằng" && score < FLOW_UNCLEAR_MIN) return no(`dòng tiền chưa rõ (${flow.vi}) nên cần từ ${FLOW_UNCLEAR_MIN}/10, kịch bản mới đạt ${score}/10`, { ...D, near: score >= MIN_SCORE - 1 && levels.inZone && (up || frames.length >= 2) });
  if (score < MIN_SCORE) return no(`điểm kịch bản ${score}/10, dưới mức ${MIN_SCORE}/10${cautions.length ? ` (điểm trừ: ${cautions.map((c) => c.vi).join("; ")})` : ""}`, { ...D, near: score >= (up ? MIN_SCORE - 2 : MIN_SCORE - 1) && levels.inZone && (up || frames.length >= 2) });
  // --- Đạt về chất lượng. Còn lại: giá đã ở vùng entry chưa? ---
  const r4 = f4.rsi, r1 = tf?.["1h"]?.rsi;
  const hot = (has(r4) && (up ? r4 >= RSI_HOT_4H : r4 <= 100 - RSI_HOT_4H)) || (has(r1) && (up ? r1 >= RSI_HOT_1H : r1 <= 100 - RSI_HOT_1H));
  // Kịch bản giảm chưa "thật rõ" theo luật (thiếu một khung hoặc bán chưa áp đảo): không tự đăng; gần đạt nếu giá đang ở vùng entry.
  if (soft.length) return no(soft.join("; "), { ...D, near: levels.inZone && !hot && (up || frames.length >= 2) });
  if (!levels.inZone || hot) {
    return { ...base, ...D, watch: true, why: !levels.inZone
      ? `xu hướng tốt (${score}/10) nhưng giá chưa về vùng entry: đang cách EMA20 khung ${M} ${distAtr.toFixed(1)} lần ATR, chờ giá hồi về`
      : `xu hướng tốt (${score}/10) nhưng RSI đang ${up ? "quá mua" : "quá bán"}: chờ giá nghỉ rồi xét lại` };
  }
  return { ...base, ...D, ok: true, why: "" };
}

/**
 * Kịch bản có được dùng với nhận định chung của bài không: chiều tăng thì nhận định không được là "nghiêng giảm";
 * chiều giảm thì nhận định PHẢI là "nghiêng giảm" (thêm một lớp xác nhận cho tín hiệu short). Trả về lý do khi không được, "" khi được.
 */
// --- KỊCH BẢN TƯỜNG LỆNH (đảo chiều tại biên) ---
// Chủ dự án duyệt 23:02 ngày 10/11/2026: "tường lệnh là kịch bản ok vì khó thủng tường dày". Giá về sát một mốc hỗ trợ/kháng cự
// mà ngay đó có lượng lệnh chờ lớn (flows.edgeWalls): lập kịch bản bật lại từ tường. Entry sát tường, SL ngay QUA tường
// (tường bị ăn hết là sai), TP ngay trước các vùng cản phía đối diện. Lệnh chờ có thể bị rút nên kịch bản này KHÔNG tự đăng:
// luôn là "gần đạt" và chỉ ra bài khi AI thẩm định duyệt. Ngưỡng CHƯA kiểm chứng; sổ kịch bản ghi kind = "wall" để chấm riêng.
export const WALL_SETUP_SHARE = 20;    // tường chiếm từ 20% lệnh chờ cùng phía trong ±5%
export const WALL_SETUP_USD = 50_000;  // và từ 50 nghìn USDT
export const WALL_NEAR_ATR = 1;        // giá cách tường không quá 1 lần ATR khung chính
export const WALL_SL_ATR = 0.6;        // SL xa = qua tường 0,6 lần ATR; SL gần = qua tường 0,3 lần ATR
export const WALL_EATEN_BUY = 40;      // tường mua mà mua chủ động 15 phút từ 40% trở xuống: tường đang bị ăn, không lập (tường bán: từ 60%)
export function wallSetup({ walls = [], price, atr, supports = [], resistances = [], fr = FRAMES_SWING, base = null, depthUsd, pumpLevel, macro, buyPct15m, buyPct1h } = {}) {
  if (!has(price) || !has(atr) || !(atr > 0) || !walls.length) return null;
  if (macro || pumpLevel === "cao" || (has(depthUsd) && depthUsd < 50_000)) return null;
  const M = fr.mid.vi, Me = fr.mid.en;
  const cand = walls.filter((w) => w.usd >= WALL_SETUP_USD && w.sharePct >= WALL_SETUP_SHARE && Math.abs(w.level - price) <= WALL_NEAR_ATR * atr).sort((a, b) => b.sharePct - a.sharePct);
  for (const w of cand) {
    const up = w.side === "hỗ trợ", sign = up ? 1 : -1; // tường mua ở hỗ trợ -> kịch bản bật lên; tường bán ở kháng cự -> kịch bản quay đầu giảm
    if (has(buyPct15m) && (up ? buyPct15m <= WALL_EATEN_BUY : buyPct15m >= 100 - WALL_EATEN_BUY)) continue;
    if (base?.btc?.follows && base.btc.momentum === (up ? "giảm" : "tăng") && !strengthAllows(base.btc.strength, up)) continue; // coin đi theo BTC: không lập ngược đà ngắn hạn của BTC, trừ khi coin đủ mạnh/yếu hơn BTC (11/11/2026)
    const ref = price, entry = up ? [w.level, ref] : [ref, w.level];
    const lv = (x, vi, en) => (has(x) ? { price: x, vi, en } : x && has(x.price) ? { price: x.price, vi: x.vi || vi, en: x.en || en } : null);
    const ahead = (up ? resistances.map((x) => lv(x, "kháng cự", "resistance")) : supports.map((x) => lv(x, "hỗ trợ", "support"))).filter(Boolean)
      .filter((r) => sign * (r.price - ref) > 0.3 * atr && Math.abs(r.price - ref) <= 12 * atr).sort((a, b) => sign * (a.price - b.price));
    const w1 = ahead[0];
    if (!w1) continue; // không có vùng cản phía đối diện thì không có cơ sở đặt TP: bỏ
    const zoneAt = (t) => { const far = t.price - sign * TP_GAP_ATR * atr, near = t.price - sign * TP_ZONE_ATR * atr; return up ? [Math.max(near, ref + 0.05 * atr), far] : [far, Math.min(near, ref - 0.05 * atr)]; };
    const nearEdge = (z) => (up ? z[0] : z[1]);
    const tp1 = zoneAt(w1);
    const w2 = ahead.find((r) => sign * (r.price - w1.price) >= 0.5 * atr) || null;
    // SL: ngay sau tường, hoặc sau cả cụm tường/mốc sát nhau; không đặt lơ lửng giữa hai mốc (stopBeyond)
    const own = (up ? supports : resistances).map((x) => lv(x, up ? "hỗ trợ" : "kháng cự", up ? "support" : "resistance")).filter(Boolean);
    const barriers = mergeBarriers(own, walls, up, atr);
    const stop = stopBeyond({ up, anchor: barriers.find((b) => b.wall && Math.abs(b.price - w.level) <= 1e-9) || wallLevel(w, up), ref, atr, behind: barriers, reward: sign * ((up ? tp1[0] : tp1[1]) - ref), fr });
    if (!stop) continue;
    const slFar = stop.sl, slNear = slFar, R = sign * (ref - slFar);
    const tp2 = w2 ? zoneAt(w2) : (up ? [w1.price + 1 * R, w1.price + 2 * R] : [w1.price - 2 * R, w1.price - 1 * R]);
    if (!(nearEdge(tp1) > 0) || !(nearEdge(tp2) > 0)) continue;
    const basis = (t) => ({ kind: "level", price: t.price, vi: `ngay trước ${t.vi} ${fmtLevel(t.price, "vi")}`, en: `just before ${t.en} ${fmtLevel(t.price, "en")}` });
    const rrOf = (z) => Number(((sign * (nearEdge(z) - ref)) / R).toFixed(2));
    const pct = (v) => Number(((v / ref - 1) * 100).toFixed(2));
    const rr1 = rrOf(tp1), rr2 = rrOf(tp2);
    if (rr1 < MIN_RR1) continue; // vùng cản đối diện quá gần so với khoảng cách tới SL
    const k = (v) => Math.round(v / 1000);
    const levels = {
      entry, zone: entry, inZone: true, ref, sl: up ? [slFar, slNear] : [slNear, slFar], slFar,
      slBasis: { kind: "wall", price: stop.levels.at(-1).price, vi: stop.vi, en: stop.en, levels: stop.levels.map((l) => l.price), behind: stop.behind, widened: Boolean(stop.widened) },
      slFrom: "wall", slAtr: Number((R / atr).toFixed(2)), riskPct: Number(((R / ref) * 100).toFixed(2)),
      tp1, tp2, tp1Basis: basis(w1), tp2Basis: w2 ? basis(w2) : { kind: "r", price: null, vi: `chỉ khi giá qua ${fmtLevel(w1.price, "vi")}; phía sau không còn vùng cản đã biết nên ước theo bội số rủi ro`, en: `only once ${fmtLevel(w1.price, "en")} is cleared; estimated from risk multiples` },
      tp1Pct: pct(nearEdge(tp1)), tp2Pct: pct(nearEdge(tp2)), rr1, rr2, rr: rr2, ...tp3Fields(thirdTarget({ up, R, atr, ahead, w2, tp2, zoneAt }), { up, ref, R }), room: Number(((sign * (w1.price - ref)) / R).toFixed(2)), wall: w1.price, invalid: slFar, target: nearEdge(tp1),
    };
    // điểm: bắt đầu từ 5, cộng theo độ dày của tường và việc bên chủ động có đang đỡ tường không; ngược xu hướng khung chính bị trừ
    // Điểm bắt đầu từ 4. Tường ở từ hai sàn (mốc CỨNG) và tường đã đứng lâu được cộng; tường chỉ ở một sàn hoặc vừa xuất hiện bị trừ.
    let score = 3; // chấm chặt hơn từ 02:13 ngày 11/11/2026 (trước là 4)
    const signals = [{ vi: `tường lệnh ${up ? "mua" : "bán"} khoảng ${usdVi(w.usd)} USDT ngay ${w.label} ${fmtLevel(w.level, "vi")} (${wallVenues(w, "vi")})`, en: `${up ? "bid" : "ask"} wall of about ${k(w.usd)}k USDT at ${fmtLevel(w.level, "en")} (${wallVenues(w, "en")})` }];
    const cautions = [];
    if (w.hard) score += 1; else { score -= 1; cautions.push({ vi: "tường chỉ thấy ở một sàn, các sàn khác không có tường ở mốc này", en: "the wall shows on one venue only" }); }
    if (typeof w.minutes === "number") { if (w.minutes >= 30) score += 1; else if (w.minutes < 15) { score -= 1; cautions.push({ vi: "tường lệnh vừa xuất hiện, có thể là lệnh ảo", en: "the wall has just appeared and may be a spoof" }); } }
    else cautions.push({ vi: "chưa biết tường đã đứng bao lâu", en: "unknown how long the wall has been standing" });
    cautions.push({ vi: "lệnh chờ có thể bị rút bất cứ lúc nào; đây là sổ lệnh lúc soạn bài", en: "resting orders can be pulled at any time; this is the book at writing time" });
    if (w.sharePct >= 30) score += 1;
    if (w.usd >= 100_000) score += 1;
    if (has(buyPct15m) && (up ? buyPct15m >= FLOW_IN : buyPct15m <= 100 - FLOW_IN)) { score += 1; signals.push({ vi: `15 phút gần nhất bên ${up ? "mua" : "bán"} chủ động đang chiếm ưu thế (mua chủ động ${String(buyPct15m.toFixed(1)).replace(".", ",")}%)`, en: `${up ? "buyers" : "sellers"} lead the last 15 minutes (taker buy ${buyPct15m.toFixed(1)}%)` }); }
    const main = base?.dir;
    if (main === (up ? "tăng" : "giảm")) { score += 1; signals.push({ vi: `cùng chiều xu hướng khung ${M}`, en: `with the ${Me} trend` }); }
    else if (main === (up ? "giảm" : "tăng")) { score -= 1; cautions.push({ vi: `NGƯỢC xu hướng khung ${M} (đang ${main}): chỉ là nhịp bật ngắn`, en: `AGAINST the ${Me} trend: a short bounce only` }); }
    score = Math.max(0, Math.min(10, score));
    const pctTxt = (v) => String(v.toFixed(1)).replace(".", ",");
    const flowVi = [has(buyPct15m) ? `15 phút ${pctTxt(buyPct15m)}%` : null, has(buyPct1h) ? `1 giờ ${pctTxt(buyPct1h)}%` : null].filter(Boolean).join(", ");
    return {
      ok: false, near: true, watch: false, kind: "wall", viaWall: true, fr, dir: up ? "tăng" : "giảm", frames: base?.dir === (up ? "tăng" : "giảm") ? base.frames || [] : [],
      score, rr: rr2, levels, wallInfo: w,
      flow: { state: "cân bằng", vi: flowVi ? `mua chủ động ${flowVi}` : "không có số ngắn hạn", en: flowVi ? `taker buy ${flowVi.replace("phút", "min").replace("giờ", "h").replace(/,(\d)/g, ".$1")}` : "no short-window data" },
      flowWin: base?.flowWin || null, signals, cautions, independent: Boolean(base?.independent), small: Boolean(base?.small), btc: base?.btc || {},
      why: "kịch bản tường lệnh (đảo chiều tại biên): chỉ đăng khi AI thẩm định duyệt",
    };
  }
  return null;
}

// --- KỊCH BẢN HỒI (lệnh hồi) ---
// Chủ dự án duyệt 00:38 ngày 11/11/2026: "lệnh hồi được không?" … "chủ yếu là dòng tiền, làm cả 2". Lý do: 3 giờ liền không có bài vì thị trường
// giảm rồi bật ở đáy: short thì đã muộn (sát đáy, dòng tiền 15 phút nghiêng mua), long thì ngược xu hướng. Hai kiểu, DÒNG TIỀN là điều kiện chính:
//   "bounce"   (hồi NGƯỢC xu hướng): khung chính đang giảm, giá sát hỗ trợ/đáy, bên MUA chủ động vừa chiếm ưu thế -> long nhịp hồi lên EMA20 khung chính.
//              (đối xứng: khung chính tăng, giá sát kháng cự/đỉnh, bên bán chiếm ưu thế -> short nhịp điều chỉnh về EMA20.)
//   "pullback" (hồi rồi đi tiếp THEO xu hướng): khung chính đang giảm, giá đã hồi lên sát EMA20 khung chính hoặc kháng cự, bên BÁN chủ động quay lại
//              -> short tại vùng cản. (đối xứng cho xu hướng tăng: giá lùi về EMA20/hỗ trợ, bên mua quay lại -> long.)
// SL ngay qua mốc làm cơ sở (đáy/hỗ trợ, hoặc vùng cản), TP ngay trước các mốc phía trước. Không tự đăng: luôn là "gần đạt", AI thẩm định quyết định.
// Sổ kịch bản ghi kind = "bounce" / "pullback" để chấm riêng. Mọi ngưỡng CHƯA kiểm chứng.
// ĐẶT SL QUANH CÁC MỐC, KHÔNG ĐẶT LƠ LỬNG GIỮA HAI MỐC (chủ dự án 01:41 ngày 11/11/2026, bài DASH: SL 44,1 nằm giữa tường bán 43,72 và 44,37:
// "sao lấy SL ở giữa 2 tường mà không là sau 2 tường hoặc chọn 1 trong 2?"). Luật:
//   1. SL ngay SAU mốc cơ sở (đệm 0,15 lần ATR) khi khoảng dừng từ 0,5 lần ATR và R:R tới TP1 đạt;
//   2. nếu ngay sau mốc cơ sở còn một mốc/tường nữa nằm sát (trong 0,6 lần ATR) thì coi là một cụm: SL ra SAU CẢ HAI, miễn là khoảng dừng không quá 2 lần ATR và R:R còn đạt;
//      không đạt thì quay về ngay sau mốc thứ nhất;
//   3. giá đang đứng quá sát mốc cơ sở (khoảng dừng dưới 0,5 lần ATR): nới SL ra đúng 0,5 lần ATR tính từ entry, nhưng chỉ khi trong khoảng nới đó KHÔNG có mốc nào khác;
//      có mốc khác thì ra sau mốc đó (nếu đạt), không thì không lập kịch bản.
//   4. SL KHÔNG ĐƯỢC NẰM TRƯỚC TƯỜNG CÙNG PHÍA (chủ dự án 11/11/2026, bài XLM 04:16: short 0,1447, SL 0,14549 nằm TRƯỚC tường bán 0,1464:
//      "tại sao lại xét SL trước tường bán khi là lệnh short?"). Mốc cơ sở không phải tường (EMA20, đỉnh/đáy cũ) mà sau nó, trong tầm SL_REACH_ATR,
//      có tường lệnh cùng phía: tường mới là rào thật, giá dễ hồi tới đó rồi mới quay đầu, nên SL phải ra SAU tường. Ra sau tường mà R:R hỏng
//      hoặc khoảng dừng quá xa thì KHÔNG lập kịch bản. Tương tự, SL nới theo ATR ở luật 3 không được dừng trước bất kỳ mốc cùng phía nào còn trong tầm.
//   5. TƯỜNG LÀ MỘT DẢI LỆNH, KHÔNG PHẢI MỘT ĐIỂM (bài TRX 06:01 ngày 12/11/2026: SL 0,3176 "sau tường bán 0,3175" trong khi lệnh của tường rải tới 0,3181).
//      Mốc là tường thì có thêm `edge` = mép xa của tường (flows.edgeWalls, `far`); mọi phép tính "sau mốc" ở các luật trên dùng mép xa này.
// behind: các mốc cùng phía nằm sau mốc cơ sở (kháng cự và tường bán khi short; hỗ trợ và tường mua khi long), dạng {price, vi, en}.
export const SL_BUF_ATR = 0.15, SL_MIN_RISK_ATR = 0.5, SL_CLUSTER_ATR = 0.6;
export const SL_REACH_ATR = 1.5; // mốc hoặc tường cùng phía nằm sau mốc cơ sở không quá 1,5 lần ATR: còn "trong tầm" của nhịp hồi
export function stopBeyond({ up, anchor, ref, atr, behind = [], reward, fr = FRAMES_SWING }) {
  const sign = up ? 1 : -1, buf = SL_BUF_ATR * atr, minR = SL_MIN_RISK_ATR * atr;
  // Luật 5 (bài TRX 12/11/2026): tường lệnh là một DẢI, không phải một điểm. Mốc là tường thì SL tính từ MÉP XA của tường (edge), không tính từ mốc.
  const edgeOf = (l) => (has(l.edge) ? l.edge : l.price);
  const beyond = (from, p) => sign * (from - p); // > 0: p nằm xa entry hơn `from`
  // Tường nào có mốc nằm trong dải của mốc cơ sở (hoặc trước nó) mà mép xa lại vươn ra xa hơn: gộp chung một cụm với mốc cơ sở
  let baseEdge = edgeOf(anchor);
  const core = [anchor];
  for (let grown = true; grown;) {
    grown = false;
    for (const b of behind) {
      if (!b.wall || core.includes(b) || Math.abs(b.price - anchor.price) <= 1e-9) continue;
      if (beyond(baseEdge, b.price) <= 0.1 * atr && beyond(baseEdge, edgeOf(b)) > 0) { core.push(b); baseEdge = edgeOf(b); grown = true; }
    }
  }
  const risk = (sl) => sign * (ref - sl);
  const fits = (sl) => sl > 0 && risk(sl) >= minR - 1e-12 && risk(sl) <= SL_MAX_ATR * atr && reward / risk(sl) >= MIN_RR1;
  const gap = (b) => beyond(baseEdge, b.price); // mốc nằm sau (mép xa của) mốc cơ sở bao xa
  const inReach = behind.filter((b) => !core.includes(b) && gap(b) > 0.1 * atr && gap(b) <= SL_REACH_ATR * atr).sort((a, b) => gap(a) - gap(b));
  const next = inReach[0] || null;
  const side = up ? ["dưới", "below"] : ["trên", "above"];
  // tường được ghi cả dải "0,3175 – 0,3181" (từ mốc tới mép xa) để người đọc thấy SL nằm ngoài dải đó
  const span = (l, L) => { const a = fmtLevel(l.price, L), z = fmtLevel(edgeOf(l), L); return a === z ? a : `${a} – ${z}`; };
  const lab = (l, L) => `${l[L]} ${span(l, L)}${l.suffix?.[L] || ""}`;
  const wrong = { vi: "giá chạm mức này thì kịch bản bị vô hiệu", en: "price touching this level invalidates the scenario" };
  const behindPrices = behind.map((b) => b.price);
  // levels: các mốc SL nằm sau, giá ghi là MÉP XA, mốc xa nhất đứng cuối (scenarioIssues kiểm SL theo đúng các số này)
  const made = (sl, list) => {
    const names = (L) => list.map((l) => lab(l, L));
    const vi = list.length === 1 ? `ngay ${side[0]} ${names("vi")[0]}` : `${side[0]} cả ${names("vi").slice(0, -1).join(", ")} và ${names("vi").at(-1)}`;
    const en = list.length === 1 ? `just ${side[1]} ${names("en")[0]}` : `${side[1]} ${names("en").slice(0, -1).join(", ")} and ${names("en").at(-1)}`;
    const levels = list.map((l) => ({ ...l, price: edgeOf(l) })).sort((a, b) => sign * (b.price - a.price));
    return { sl, behind: behindPrices, levels, vi: `${vi}; ${wrong.vi}`, en: `${en}; ${wrong.en}` };
  };
  const past = (edge) => edge - sign * buf;
  // Luật 4: mốc cơ sở không phải tường mà sau nó có tường cùng phía trong tầm -> SL ra SAU tường gần nhất, không đạt thì không lập
  const wallBeyond = core.some((l) => l.wall) ? null : inReach.find((b) => b.wall) || null;
  if (wallBeyond) { const sl = past(edgeOf(wallBeyond)); return fits(sl) ? made(sl, [...core, wallBeyond]) : null; }
  const tight = past(baseEdge), wide = next ? past(edgeOf(next)) : null;
  const cluster = next && gap(next) <= SL_CLUSTER_ATR * atr;
  if (!cluster && fits(tight)) return made(tight, core);
  if (next && fits(wide)) return made(wide, [...core, next]);
  if (fits(tight)) return made(tight, core);
  if (risk(tight) < minR) { // giá quá sát mốc cơ sở
    const widened = ref - sign * minR;
    // SL nới theo ATR không tựa vào mốc nào: chỉ dùng khi sau mốc cơ sở KHÔNG còn mốc cùng phía nào trong tầm (không dừng giữa chừng, không dừng trước mốc)
    if (!next && fits(widened)) return { ...made(widened, core), widened: true, vi: `${side[0]} ${lab(anchor, "vi")}, cách entry ${String(SL_MIN_RISK_ATR).replace(".", ",")} lần ATR khung ${fr.mid.vi} để tránh nhiễu; ${wrong.vi}`, en: `${side[1]} ${lab(anchor, "en")}, ${SL_MIN_RISK_ATR}x ${fr.mid.en} ATR from entry to avoid noise; ${wrong.en}` };
  }
  return null;
}
// mốc cùng phía phía sau mốc cơ sở, gồm cả tường lệnh (tường được gọi tên là tường, kèm số sàn)
const wallLevel = (w, up) => { const nv = w.venues ? w.venues.length + (w.seenBy || []).length : 0; return { price: w.level, edge: has(w.far) ? w.far : w.level, wall: true, vi: `tường lệnh ${up ? "mua" : "bán"}`, en: `the ${up ? "bid" : "ask"} wall`, suffix: nv ? { vi: ` (có ở ${nv} sàn)`, en: ` (${nv} venue${nv > 1 ? "s" : ""})` } : null }; };
const mergeBarriers = (levels, walls, up, atr) => {
  const ws = walls.filter((w) => w.side === (up ? "hỗ trợ" : "kháng cự")).map((w) => wallLevel(w, up));
  return [...ws, ...levels.filter((l) => !ws.some((w) => Math.abs(w.price - l.price) <= 0.15 * atr))]; // mốc trùng với tường thì gọi là tường
};

export const REB_FLOW_15M = 55;   // 15 phút gần nhất: bên của kịch bản chiếm từ 55% khối lượng chủ động (điều kiện bắt buộc)
export const REB_FLOW_STRONG = 60;
export const REB_OK_SCORE = 6; // chủ dự án 01:07 ngày 11/11/2026: "nới thêm" (7 -> 6)
export const REB_NEAR_ATR = 1;    // bounce: giá cách đáy/hỗ trợ không quá 1 lần ATR khung chính
export const REB_PULL_ATR = 0.5;  // pullback: giá cách EMA20 khung chính hoặc vùng cản không quá 0,5 lần ATR
export const REB_WAIT_ATR = 2.5;       // lệnh chờ: vùng cản cách giá hiện tại từ 0,5 tới 2,5 lần ATR khung chính
export const REB_WAIT_ZONE_ATR = 0.3;  // lệnh chờ: vùng vào lệnh rộng 0,3 lần ATR ngay TRƯỚC mốc (về phía giá hiện tại)
export const REB_SL_ATR = 0.4;    // SL xa = qua mốc cơ sở 0,4 lần ATR; SL gần = qua mốc 0,15 lần ATR
export function reboundSetup({ tf, price, supports = [], resistances = [], walls = [], fr = FRAMES_SWING, base = null, depthUsd, pumpLevel, macro, buyPct15m, buyPct1h, buyPct4h } = {}) {
  const mid = tf?.["4h"], hi = tf?.["1d"];
  if (!mid || !has(price) || !has(mid.atr) || !(mid.atr > 0) || !has(mid.ema20) || !has(buyPct15m)) return null;
  if (macro || pumpLevel === "cao" || (has(depthUsd) && depthUsd < 50_000)) return null;
  if (mid.trend !== "tăng" && mid.trend !== "giảm") return null;
  const atr = mid.atr, M = fr.mid.vi, Me = fr.mid.en, down = mid.trend === "giảm";
  const lv = (x, vi, en) => (has(x) ? { price: x, vi, en } : x && has(x.price) ? { price: x.price, vi: x.vi || vi, en: x.en || en } : null);
  const sups = supports.map((x) => lv(x, "hỗ trợ", "support")).filter(Boolean), ress = resistances.map((x) => lv(x, "kháng cự", "resistance")).filter(Boolean);
  const ema = { price: mid.ema20, vi: `EMA20 khung ${M}`, en: `the ${Me} EMA20` };
  const pc = (v) => String(v.toFixed(1)).replace(".", ",");
  const aligned = hi?.trend === mid.trend; // khung lớn và khung chính cùng chiều
  const build = (kind, up, pending = false) => {
    const sign = up ? 1 : -1;
    // coin đi theo BTC: không lập lệnh hồi (cả thuận lẫn ngược xu hướng) NGƯỢC đà ngắn hạn của BTC (11/11/2026); đà không rõ thì không chặn
    // ngoại lệ: coin yếu hơn BTC vẫn được short khi BTC hồi, coin mạnh hơn BTC vẫn được long khi BTC yếu đi (strengthAllows)
    if (base?.btc?.follows && base.btc.momentum === (up ? "giảm" : "tăng") && !strengthAllows(base.btc.strength, up)) return null;
    // dòng tiền: bên của kịch bản phải đang chủ động trong 15 phút gần nhất
    const side15 = up ? buyPct15m : 100 - buyPct15m, side1h = has(buyPct1h) ? (up ? buyPct1h : 100 - buyPct1h) : null, side4h = has(buyPct4h) ? (up ? buyPct4h : 100 - buyPct4h) : null;
    if (pending) { if (!aligned || (side4h !== null && side4h < 50) || (side1h !== null && side1h < 40)) return null; } // lệnh chờ: bối cảnh 4 giờ phải còn nghiêng về phía kịch bản; 15 phút đang ngược là bình thường (đó chính là nhịp hồi)
    else if (side15 < REB_FLOW_15M) return null;
    // "Hồi rồi đi tiếp THEO xu hướng" thì không được ngược XU HƯỚNG CHÍNH (khung lớn): khung lớn đang đi chiều ngược lại thì không lập (11/11/2026)
    if (kind === "pullback" && (hi?.trend === "tăng" || hi?.trend === "giảm") && hi.trend !== mid.trend) return null;
    if (!pending && side1h !== null && side1h < 45) return null; // 1 giờ vẫn nghiêng hẳn về bên kia: 15 phút mới chỉ là một nhịp giật
    // mốc cơ sở sau lưng entry
    let anchor;
    if (pending) anchor = [ema, ...(up ? sups : ress)].filter((r) => { const dd = sign * (price - r.price); return dd > REB_PULL_ATR * atr && dd <= REB_WAIT_ATR * atr; }).sort((a, b) => Math.abs(a.price - price) - Math.abs(b.price - price))[0];
    else if (kind === "bounce") anchor = (up ? sups.filter((r) => r.price < price) : ress.filter((r) => r.price > price)).sort((a, b) => sign * (b.price - a.price))[0];
    else anchor = [ema, ...(up ? sups : ress)].filter((r) => (up ? r.price <= price + 0.3 * atr : r.price >= price - 0.3 * atr)).sort((a, b) => Math.abs(a.price - price) - Math.abs(b.price - price))[0];
    if (!anchor || (!pending && Math.abs(price - anchor.price) > (kind === "bounce" ? REB_NEAR_ATR : REB_PULL_ATR) * atr)) return null;
    // lệnh chờ: vùng vào lệnh rộng 0,3 lần ATR ngay trước mốc; R tính từ mép mà giá chạm tới trước
    const ref = pending ? anchor.price + sign * REB_WAIT_ZONE_ATR * atr : price; // short: sign = -1 nên ref nằm DƯỚI mốc kháng cự
    const entry = up ? [Math.min(anchor.price, ref), ref] : [ref, Math.max(anchor.price, ref)];
    // mốc phía trước: bounce thì EMA20 khung chính là mốc đầu tiên; pullback thì là đáy/đỉnh cũ
    const ahead = [...(kind === "bounce" ? [ema] : []), ...(up ? ress : sups)].filter((r) => sign * (r.price - ref) > 0.3 * atr && Math.abs(r.price - ref) <= 12 * atr).sort((a, b) => sign * (a.price - b.price));
    const w1 = ahead[0];
    if (!w1) return null;
    const zoneAt = (t) => { const far = t.price - sign * TP_GAP_ATR * atr, near = t.price - sign * TP_ZONE_ATR * atr; return up ? [Math.max(near, ref + 0.05 * atr), far] : [far, Math.min(near, ref - 0.05 * atr)]; };
    const nearEdge = (z) => (up ? z[0] : z[1]);
    const tp1 = zoneAt(w1), w2 = ahead.find((r) => sign * (r.price - w1.price) >= 0.5 * atr) || null;
    // SL: sau mốc cơ sở (hoặc sau cả cụm mốc), không đặt lơ lửng giữa hai mốc. Mốc cơ sở trùng tường lệnh thì gọi tên là tường.
    const barriers = mergeBarriers(up ? sups : ress, walls, up, atr);
    const anchorL = barriers.find((b) => b.wall && Math.abs(b.price - anchor.price) <= 0.3 * atr) || anchor;
    const baseL = pending ? anchorL : up ? (anchorL.price <= price ? anchorL : { ...anchorL, price: Math.min(anchorL.price, price) }) : (anchorL.price >= price ? anchorL : { ...anchorL, price: Math.max(anchorL.price, price) });
    const stop = stopBeyond({ up, anchor: baseL, ref, atr, behind: barriers, reward: sign * (nearEdge(tp1) - ref), fr });
    if (!stop) return null;
    const slFar = stop.sl, slNear = slFar, R = sign * (ref - slFar);
    // Vùng vào lệnh quá hẹp (bài RUNE 03:16 ngày 11/11/2026: 0,5988 – 0,599, rộng 0,03%) thì không dùng được: nới về phía mốc cho đủ 0,15 lần ATR,
    // nhưng luôn cách SL ít nhất 0,2 lần ATR.
    if (!pending && Math.abs(entry[1] - entry[0]) < 0.15 * atr) {
      if (up) entry[0] = Math.min(entry[0], Math.max(ref - 0.15 * atr, slFar + 0.2 * atr));
      else entry[1] = Math.max(entry[1], Math.min(ref + 0.15 * atr, slFar - 0.2 * atr));
    }
    const tp2 = w2 ? zoneAt(w2) : (up ? [w1.price + 1 * R, w1.price + 2 * R] : [w1.price - 2 * R, w1.price - 1 * R]);
    if (!(nearEdge(tp1) > 0) || !(nearEdge(tp2) > 0)) return null;
    const rrOf = (z) => Number(((sign * (nearEdge(z) - ref)) / R).toFixed(2)), pct = (v) => Number(((v / ref - 1) * 100).toFixed(2));
    const rr1 = rrOf(tp1), rr2 = rrOf(tp2);
    if (rr1 < MIN_RR1) return null;
    const bs = (t) => ({ kind: "level", price: t.price, vi: `ngay trước ${t.vi} ${fmtLevel(t.price, "vi")}`, en: `just before ${t.en} ${fmtLevel(t.price, "en")}` });
    const levels = {
      entry, zone: entry, inZone: true, pending, now: price, ref, sl: up ? [slFar, slNear] : [slNear, slFar], slFar,
      slBasis: { kind: "level", price: stop.levels.at(-1).price, vi: stop.vi, en: stop.en, levels: stop.levels.map((l) => l.price), behind: stop.behind, widened: Boolean(stop.widened) },
      slFrom: "level", slAtr: Number((R / atr).toFixed(2)), riskPct: Number(((R / ref) * 100).toFixed(2)),
      tp1, tp2, tp1Basis: bs(w1), tp2Basis: w2 ? bs(w2) : { kind: "r", price: null, vi: `chỉ khi giá qua ${fmtLevel(w1.price, "vi")}; phía sau ước theo bội số rủi ro`, en: `only once ${fmtLevel(w1.price, "en")} is cleared; estimated from risk multiples` },
      tp1Pct: pct(nearEdge(tp1)), tp2Pct: pct(nearEdge(tp2)), rr1, rr2, rr: rr2, ...tp3Fields(thirdTarget({ up, R, atr, ahead, w2, tp2, zoneAt }), { up, ref, R }), room: Number(((sign * (w1.price - ref)) / R).toFixed(2)), wall: w1.price, invalid: slFar, target: nearEdge(tp1),
    };
    // ĐIỂM: dòng tiền là chính (tối đa 5/10), phần còn lại là vị trí, RSI, tường lệnh, khung lớn
    let score = 2;
    const who = up ? ["mua", "buyers"] : ["bán", "sellers"];
    const signals = pending ? [] : [{ vi: `15 phút gần nhất bên ${who[0]} chủ động chiếm ${pc(side15)}%`, en: `${who[1]} took ${side15.toFixed(1)}% of taker volume in the last 15 min` }], cautions = [];
    if (pending) {
      score += 1; // hai khung lớn cùng chiều là điều kiện của lệnh chờ
      if (side4h !== null && side4h >= 55) { score += 1; signals.push({ vi: `4 giờ gần nhất bên ${who[0]} chủ động chiếm ${pc(side4h)}%`, en: `${who[1]} took ${side4h.toFixed(1)}% over the last 4h` }); }
      const gapPct = Math.abs(ref / price - 1) * 100;
      cautions.push({ vi: `đây là LỆNH CHỜ: giá hiện tại ${fmtLevel(price, "vi")}, cần ${up ? "điều chỉnh xuống" : "hồi lên"} khoảng ${pc(gapPct)}% mới tới vùng vào lệnh; giá không tới thì không vào`, en: `this is a PENDING order: price is ${fmtLevel(price, "en")} and must ${up ? "dip" : "rally"} about ${gapPct.toFixed(1)}% to reach the entry zone; no fill, no trade` });
    } else score += side15 >= REB_FLOW_STRONG ? 2 : 1;
    if (side1h !== null) { if (side1h >= 52) { score += 2; signals.push({ vi: `1 giờ gần nhất bên ${who[0]} cũng chiếm ${pc(side1h)}%`, en: `${who[1]} also lead the last hour (${side1h.toFixed(1)}%)` }); } else if (side1h >= 48) score += 0; else { score -= 1.5; cautions.push({ vi: `1 giờ gần nhất bên ${who[0]} mới chiếm ${pc(side1h)}%: dòng tiền mới đổi chiều trên 15 phút`, en: `over the last hour ${who[1]} only took ${side1h.toFixed(1)}%: the turn is 15-minute only` }); } }
    if (side4h !== null) { if (side4h >= 50) score += 1; else if (side4h < 45) score -= 0.5; }
    const rsi = mid.rsi;
    if (kind === "bounce" && !pending && has(rsi) && (up ? rsi <= 35 : rsi >= 65)) { score += 1; signals.push({ vi: `RSI khung ${M} ${pc(rsi)} (${up ? "quá bán" : "quá mua"})`, en: `${Me} RSI ${rsi.toFixed(1)} (${up ? "oversold" : "overbought"})` }); }
    const wall = walls.find((w) => w.side === (up ? "hỗ trợ" : "kháng cự") && Math.abs(w.level - anchor.price) <= 0.6 * atr);
    if (wall) { score += wall.hard ? 1 : 0.5; signals.push({ vi: `có tường lệnh ${up ? "mua" : "bán"} khoảng ${usdVi(wall.usd)} USDT tại ${fmtLevel(wall.level, "vi")}${wall.venues ? ` (${wallVenues(wall, "vi")})` : ""}`, en: `${up ? "bid" : "ask"} wall of about ${Math.round(wall.usd / 1000)}k USDT at ${fmtLevel(wall.level, "en")}` }); }
    if (kind === "pullback") { score += 1; if (hi?.trend === mid.trend) { score += 1; signals.push({ vi: `thuận xu hướng khung ${M} và ${fr.hi.vi} (đang ${mid.trend})`, en: `with the ${Me} and ${fr.hi.en} trend` }); } }
    else cautions.push({ vi: `NGƯỢC xu hướng khung ${M} (đang ${mid.trend}): chỉ là nhịp hồi ngắn, mục tiêu đầu là ${ema.vi}`, en: `AGAINST the ${Me} trend: a short rebound only, first target ${ema.en}` });
    // coin KHÔNG đi theo BTC: xét đà của chính coin thay cho BTC (điểm trừ mềm, như trendSetup mục 6b)
    if (base?.btc && base.btc.follows === false && macdMomentum(mid.macd, price) === (up ? "giảm" : "tăng")) { score -= 1; cautions.push({ vi: `coin không đi theo BTC: đà khung ${M} của chính coin đang ${up ? "yếu đi" : "hồi lên"}`, en: `not tracking BTC: the coin's own ${Me} momentum is ${up ? "fading" : "recovering"}` }); }
    if ((base?.btc?.follows ?? !base?.independent) && base?.btc?.trend4h && base.btc.trend4h === (up ? "giảm" : "tăng")) { score -= 1; cautions.push({ vi: `BTC khung ${M} đang ${base.btc.trend4h}`, en: `BTC is ${up ? "down" : "up"} on the ${Me}` }); }
    score = Math.max(0, Math.min(10, Math.round(score)));
    const flowVi = [`15 phút ${pc(buyPct15m)}%`, has(buyPct1h) ? `1 giờ ${pc(buyPct1h)}%` : null, has(buyPct4h) ? `4 giờ ${pc(buyPct4h)}%` : null].filter(Boolean).join(", ");
    return {
      // LỆNH CHỜ KHÔNG ĐĂNG (chủ dự án 08:34 ngày 11/11/2026: "người ta chưa vào lệnh ngay… chỉ đăng khi mà tới entry thôi"): giá chưa tới vùng vào lệnh
      // thì người đọc không vào được, bài không sinh giao dịch. Kịch bản vẫn được tính (watch: true) để nhật ký ghi rõ đang chờ; khi giá tới vùng,
      // lượt quét sau sẽ ra kịch bản vào ngay tại vùng cản.
      ok: !pending && score >= REB_OK_SCORE && !(kind === "bounce" && aligned), near: !pending, watch: pending, kind, pending, price, fr, dir: up ? "tăng" : "giảm", frames: kind === "pullback" ? ["4h", ...(hi?.trend === mid.trend ? ["1d"] : [])] : [],
      score, rr: rr2, levels, anchor,
      flow: { state: side1h !== null && side1h >= 52 ? "vào" : "cân bằng", vi: `mua chủ động ${flowVi}`, en: `taker buy ${flowVi.replace("phút", "min").replace(/giờ/g, "h").replace(/,(\d)/g, ".$1")}` },
      flowWin: base?.flowWin || null, signals, cautions, independent: Boolean(base?.independent), small: Boolean(base?.small), btc: base?.btc || {},
      why: pending ? `giá chưa tới vùng vào lệnh ${fmtLevel(entry[0], "vi")} – ${fmtLevel(entry[1], "vi")} (giá hiện tại ${fmtLevel(price, "vi")}): chỉ đăng khi tới entry` : kind === "bounce" && aligned && score >= REB_OK_SCORE ? `khung ${fr.hi.vi} và ${M} cùng ${mid.trend}: nhịp hồi ngược xu hướng chỉ đăng khi AI thẩm định duyệt` : score >= REB_OK_SCORE ? "" : `kịch bản hồi (${kind === "bounce" ? "ngược xu hướng" : "hồi rồi đi tiếp theo xu hướng"}) mới ${score}/10, dưới ${REB_OK_SCORE}/10: chỉ đăng khi AI thẩm định duyệt`,
    };
  };
  // thuận xu hướng (pullback) được xét trước; không có thì mới xét nhịp hồi ngược xu hướng
  // rồi tới LỆNH CHỜ thuận xu hướng (chủ dự án 02:28 ngày 11/11/2026: "các khung toàn giảm, sao không có nhịp hồi lên rồi short?"): khung lớn và khung chính
  // cùng chiều mà giá còn xa vùng cản thì đặt vùng chờ tại vùng cản; nhịp hồi NGƯỢC xu hướng lúc đó chỉ còn là "gần đạt" (AI phải duyệt).
  return build("pullback", !down) || build("pullback", !down, true) || build("bounce", down) || null;
}

// --- KỊCH BẢN ĐẢO CHIỀU (chủ dự án duyệt 12/11/2026: "theo giáo trình và chỉ tập trung vào 2 loại này": thuận xu hướng và đảo chiều) ---
// Theo giáo trình (lý thuyết Dow, cách đọc cấu trúc đỉnh đáy): xu hướng giảm là chuỗi đỉnh sau thấp hơn đỉnh trước. Xu hướng chỉ được coi là ĐẢO CHIỀU
// khi giá ĐÓNG NẾN vượt đỉnh thấp gần nhất (phá cấu trúc); RSI phân kỳ hay MACD cắt chỉ là dấu hiệu phụ. Đối xứng cho đảo chiều giảm.
//   1. Tìm đáy thấp nhất trong REV_LOOK nến 4h đã đóng (đáy đảo chiều) và hai đỉnh xoay gần nhất TRƯỚC đáy đó; đỉnh sau phải thấp hơn đỉnh trước.
//   2. Sau đáy, có nến 4h ĐÓNG trên đỉnh thấp gần nhất (hơn 0,1 lần ATR), trong REV_FRESH nến gần đây; sau đó không nến nào đóng lại dưới mốc quá 0,5 lần ATR.
//   3. ENTRY: vùng giá KIỂM TRA LẠI mốc vừa phá (mốc cũ là kháng cự nay thành hỗ trợ): từ dưới mốc 0,3 tới trên mốc REV_ENTRY_ATR lần ATR.
//      Giá đã chạy xa hơn thì CHỜ (watch), không đuổi.
//   4. SL: SAU MỐC VỪA PHÁ, cách mốc REV_SL_ATR lần ATR: giá quay lại sâu qua mốc đó thì cú phá là phá giả.
//      (Bản đầu ngày 12/11/2026 đặt SL tận đáy đảo chiều. Thử trên lịch sử 60 coin, 110 ngày: 432 lần phá cấu trúc mà KHÔNG lần nào ra kịch bản,
//      vì đáy đảo chiều cách entry 3–5 lần ATR trong khi đỉnh cũ gần nhất rất gần, R:R trung vị chỉ 0,14. Cách đặt đó sai với lệnh vào lúc kiểm tra lại mốc.)
//   5. TP: ngay trước các đỉnh cũ của xu hướng giảm (đỉnh trước đó, rồi các vùng cản khung 4h và ngày). R:R tới TP1 dưới REV_MIN_RR1 thì không lập.
// KHÔNG tự đăng: luôn là "gần đạt", chỉ ra bài khi AI thẩm định duyệt. Sổ ghi kind = "reversal". Mọi ngưỡng CHƯA kiểm chứng.
export const REV_LOOK = 60, REV_FRESH = 12, REV_PIVOT = 3, REV_FAIL_ATR = 0.5, REV_MIN_RR1 = 2;
export const REV_ENTRY_ATR = 0.5, REV_ENTRY_BELOW_ATR = 0.3, REV_SL_ATR = 1; // vùng vào lệnh quanh mốc vừa phá; SL sau mốc 1 lần ATR
// Bản phá cấu trúc đơn giản (giá đóng qua đỉnh thấp gần nhất) của kịch bản đảo chiều cũ. Bộ phân nhóm mới (groups.mjs) dùng swingReversal chặt hơn.
/**
 * Cú PHÁ CẤU TRÚC (Dow) trên nến đã đóng. up = true: đảo chiều TĂNG (giá đóng trên đỉnh thấp gần nhất sau khi tạo đáy).
 * @returns {null | {ext: {price, i}, broken: {price, i}, olds: number[], breakIdx, age, volRatio}}
 *  ext = đáy/đỉnh đảo chiều; broken = mốc vừa bị phá; olds = các đỉnh/đáy xoay cũ hơn (gần nhất trước); age = số nến đã đóng kể từ nến phá mốc
 */
export function structureBreak(klines, { up, atr, look = REV_LOOK, fresh = REV_FRESH, n = REV_PIVOT } = {}) {
  if (!Array.isArray(klines) || klines.length < look || !(atr > 0)) return null;
  const H = (k) => Number(k[2]), L = (k) => Number(k[3]), C = (k) => Number(k[4]), V = (k) => Number(k[7]);
  const sign = up ? 1 : -1, N = klines.length, start = N - look;
  const extOf = (i) => (up ? L(klines[i]) : H(klines[i])), oppOf = (i) => (up ? H(klines[i]) : L(klines[i])), cl = (i) => C(klines[i]);
  let iExt = start;
  for (let i = start; i < N; i++) if (up ? extOf(i) < extOf(iExt) : extOf(i) > extOf(iExt)) iExt = i;
  if (iExt >= N - 1) return null; // cực trị nằm ở nến cuối: chưa có gì xác nhận
  const piv = [];
  for (let i = Math.max(n, start - look); i < iExt; i++) {
    if (i + n >= N) break;
    let ok = true;
    for (let j = i - n; j <= i + n; j++) if (up ? oppOf(j) > oppOf(i) : oppOf(j) < oppOf(i)) { ok = false; break; }
    if (!ok) continue;
    const last = piv[piv.length - 1];
    if (last && i - last.i <= n) { if (up ? oppOf(i) > last.price : oppOf(i) < last.price) piv[piv.length - 1] = { price: oppOf(i), i }; }
    else piv.push({ price: oppOf(i), i });
  }
  const broken = piv[piv.length - 1], prev = piv[piv.length - 2];
  if (!broken || !prev || !(sign * (prev.price - broken.price) > 0)) return null; // chưa có chuỗi đỉnh sau thấp hơn đỉnh trước
  let breakIdx = -1;
  for (let j = iExt + 1; j < N; j++) if (sign * (cl(j) - broken.price) > 0.1 * atr) { breakIdx = j; break; }
  if (breakIdx < 0 || N - 1 - breakIdx > fresh) return null; // chưa phá, hoặc đã phá từ lâu
  for (let m = breakIdx + 1; m < N; m++) if (sign * (cl(m) - broken.price) < -REV_FAIL_ATR * atr) return null; // phá giả: giá đã đóng lại qua mốc
  const before = []; for (let j = Math.max(0, breakIdx - 20); j < breakIdx; j++) before.push(V(klines[j]));
  const avg = before.length ? before.reduce((a, b) => a + b, 0) / before.length : 0;
  return { ext: { price: extOf(iExt), i: iExt }, broken, olds: piv.slice(0, -1).reverse().map((p) => p.price), breakIdx, age: N - 1 - breakIdx, volRatio: avg > 0 ? V(klines[breakIdx]) / avg : null };
}

export function reversalSetup({ k4h = [], tf, price, supports = [], resistances = [], fr = FRAMES_LONG, base = null, depthUsd, pumpLevel, macro, buyPct4h, buyPct24h, reversals = [], unlockDays, unlockPct, minRr = REV_MIN_RR1 } = {}) {
  const mid = tf?.["4h"];
  if (!mid || !has(price) || !has(mid.atr) || !(mid.atr > 0)) return null;
  if (macro || pumpLevel === "cao" || (has(depthUsd) && depthUsd < DEPTH_MIN_USD)) return null;
  const atr = mid.atr, M = fr.mid.vi, Me = fr.mid.en;
  const pc = (v) => String(v.toFixed(1)).replace(".", ",");
  const lv = (x, vi, en) => (has(x) ? { price: x, vi, en } : x && has(x.price) ? { price: x.price, vi: x.vi || vi, en: x.en || en } : null);
  const build = (up) => {
    const sb = structureBreak(k4h, { up, atr });
    if (!sb) return null;
    const sign = up ? 1 : -1, dir = up ? "tăng" : "giảm";
    if (up && has(unlockDays) && has(unlockPct) && unlockDays <= UNLOCK_DAYS && unlockPct >= UNLOCK_PCT) return null;
    // dòng tiền phải đã đổi chiều: bên của kịch bản chiếm từ 50% khối lượng chủ động 4 giờ gần nhất (không có số 4 giờ thì dùng 24 giờ)
    const raw = has(buyPct4h) ? buyPct4h : has(buyPct24h) ? buyPct24h : null;
    if (raw === null) return null;
    const side = up ? raw : 100 - raw;
    if (side < 50) return null;
    const anchor = { price: sb.broken.price, vi: up ? `đỉnh gần nhất khung ${M}` : `đáy gần nhất khung ${M}`, en: up ? `the last ${Me} swing high` : `the last ${Me} swing low` };
    const d = (sign * (price - anchor.price)) / atr; // giá đang cách mốc vừa phá bao nhiêu lần ATR (dương = đã qua mốc)
    if (d < -REV_ENTRY_BELOW_ATR) return null; // giá đã quay lại qua mốc: chờ xem cú phá có giữ được không
    const inZone = d <= REV_ENTRY_ATR;
    const ref = inZone ? price : anchor.price + sign * REV_ENTRY_ATR * atr;
    let entry = [Math.min(anchor.price, ref), Math.max(anchor.price, ref)];
    if (entry[1] - entry[0] < 0.15 * atr) entry = up ? [ref - 0.15 * atr, ref] : [ref, ref + 0.15 * atr]; // vùng vào lệnh quá hẹp thì không dùng được
    // SL: sau mốc vừa phá REV_SL_ATR lần ATR (giá quay lại sâu qua mốc thì cú phá là phá giả)
    const slFar = anchor.price - sign * REV_SL_ATR * atr, R = sign * (ref - slFar);
    if (!(slFar > 0) || !(R > 0)) return null;
    const slBasis = { kind: "level", price: anchor.price, levels: [anchor.price], behind: [anchor.price],
      vi: `${up ? "dưới" : "trên"} ${anchor.vi} ${fmtLevel(anchor.price, "vi")} vừa bị phá, cách mốc ${String(REV_SL_ATR).replace(".", ",")} lần ATR khung ${M}; giá chạm mức này thì cú phá mốc là phá giả, kịch bản bị vô hiệu`,
      en: `${up ? "below" : "above"} ${anchor.en} ${fmtLevel(anchor.price, "en")} just broken, ${REV_SL_ATR}x ${Me} ATR beyond it; price touching this level means the break was false` };
    // TP: các đỉnh cũ của xu hướng giảm (đáy cũ của xu hướng tăng), rồi vùng cản khung 4h và ngày. Đỉnh/đáy 24 giờ là chính cú phá mốc nên không tính.
    const olds = sb.olds.map((p) => ({ price: p, vi: up ? `đỉnh cũ khung ${M}` : `đáy cũ khung ${M}`, en: up ? `a prior ${Me} high` : `a prior ${Me} low` }));
    const given = (up ? resistances.map((x) => lv(x, "kháng cự", "resistance")) : supports.map((x) => lv(x, "hỗ trợ", "support"))).filter(Boolean).filter((r) => !/24 giờ/.test(r.vi));
    const ahead = [...olds, ...given].filter((r) => sign * (r.price - ref) > 0.3 * atr && Math.abs(r.price - ref) <= 20 * atr)
      .sort((a, b) => sign * (a.price - b.price)).filter((r, i, a) => i === 0 || Math.abs(r.price - a[i - 1].price) > 0.3 * atr);
    const w1 = ahead[0];
    if (!w1) return null;
    const zoneAt = (t) => { const far = t.price - sign * TP_GAP_ATR * atr, near = t.price - sign * TP_ZONE_ATR * atr; return up ? [Math.max(near, ref + 0.05 * atr), far] : [far, Math.min(near, ref - 0.05 * atr)]; };
    const nearEdge = (z) => (up ? z[0] : z[1]);
    const tp1 = zoneAt(w1), w2 = ahead.find((r) => sign * (r.price - w1.price) >= 0.5 * atr) || null;
    const tp2 = w2 ? zoneAt(w2) : (up ? [w1.price + 1 * R, w1.price + 2 * R] : [w1.price - 2 * R, w1.price - 1 * R]);
    if (!(nearEdge(tp1) > 0) || !(nearEdge(tp2) > 0)) return null;
    const basis = (t) => ({ kind: "level", price: t.price, vi: `ngay trước ${t.vi} ${fmtLevel(t.price, "vi")}`, en: `just before ${t.en} ${fmtLevel(t.price, "en")}` });
    const rrOf = (z) => Number(((sign * (nearEdge(z) - ref)) / R).toFixed(2)), pct = (v) => Number(((v / ref - 1) * 100).toFixed(2));
    const rr1 = rrOf(tp1), rr2 = rrOf(tp2);
    if (rr1 < minRr) return null;
    const levels = {
      entry, zone: entry, inZone, ref, sl: [slFar, slFar], slFar, slBasis, slFrom: "level", slAtr: Number((R / atr).toFixed(2)), riskPct: Number(((R / ref) * 100).toFixed(2)),
      tp1, tp2, tp1Basis: basis(w1), tp2Basis: w2 ? basis(w2) : { kind: "r", price: null, vi: `chỉ khi giá qua ${fmtLevel(w1.price, "vi")}; phía sau không còn vùng cản đã biết nên ước theo bội số rủi ro`, en: `only once ${fmtLevel(w1.price, "en")} is cleared; estimated from risk multiples` },
      tp1Pct: pct(nearEdge(tp1)), tp2Pct: pct(nearEdge(tp2)), rr1, rr2, rr: rr2, ...tp3Fields(thirdTarget({ up, R, atr, ahead, w2, tp2, zoneAt }), { up, ref, R }),
      room: Number(((sign * (w1.price - ref)) / R).toFixed(2)), wall: w1.price, invalid: slFar, target: nearEdge(tp1),
    };
    // Điểm (thang 10): bắt đầu 3 vì cấu trúc đã bị phá; cộng theo các xác nhận mà giáo trình nêu (khối lượng ở nến phá mốc, dòng tiền, phân kỳ, MACD, mốc khung lớn)
    let score = 3;
    const signals = [{ vi: `giá đã đóng nến ${M} ${up ? "trên" : "dưới"} ${anchor.vi} ${fmtLevel(anchor.price, "vi")} cách đây ${sb.age} nến: cấu trúc ${up ? "giảm" : "tăng"} đã bị phá`, en: `a ${Me} candle closed ${up ? "above" : "below"} ${anchor.en} ${fmtLevel(anchor.price, "en")} ${sb.age} candles ago: the ${up ? "down" : "up"} structure is broken` }];
    const cautions = [];
    if (has(sb.volRatio) && sb.volRatio >= VOL_SPIKE) { score += 1; signals.push({ vi: `nến phá mốc có khối lượng gấp ${pc(sb.volRatio)} lần trung bình 20 nến`, en: `the breakout candle traded ${sb.volRatio.toFixed(1)}x its 20-candle average` }); }
    else if (has(sb.volRatio) && sb.volRatio < 1) cautions.push({ vi: `nến phá mốc có khối lượng thấp (${pc(sb.volRatio)} lần trung bình): dễ là phá giả`, en: `the breakout candle had low volume (${sb.volRatio.toFixed(1)}x average): may be a false break` });
    if (side >= FLOW_STRONG) score += 2; else if (side >= FLOW_IN) score += 1;
    const win = has(buyPct4h) ? ["4 giờ", "4h"] : ["24 giờ", "24h"];
    if (side >= FLOW_IN) signals.push({ vi: `${win[0]} gần nhất bên ${up ? "mua" : "bán"} chủ động chiếm ${pc(side)}%`, en: `taker ${up ? "buys" : "sells"} were ${side.toFixed(1)}% over the last ${win[1]}` });
    const div = reversals.find((r) => r.dir === dir && /phân kỳ/.test(r.vi)), cross = reversals.find((r) => r.dir === dir && /MACD/.test(r.vi));
    if (div) { score += 1; signals.push(div); }
    if (cross) { score += 1; signals.push(cross); }
    const big = (up ? supports : resistances).map((x) => lv(x, "", "")).filter(Boolean).find((r) => /khung ngày/.test(r.vi) && Math.abs(r.price - sb.ext.price) <= 1.5 * atr);
    if (big) { score += 1; signals.push({ vi: `${up ? "đáy" : "đỉnh"} đảo chiều nằm ngay ${big.vi} ${fmtLevel(big.price, "vi")}`, en: `the reversal ${up ? "low" : "high"} sits at ${big.en} ${fmtLevel(big.price, "en")}` }); }
    const btc = base?.btc || {};
    if (btc.follows && btc.momentum === dir) { score += 1; signals.push({ vi: `BTC khung ${M} cũng đang ${up ? "hồi lên" : "yếu đi"}`, en: `BTC is also ${up ? "recovering" : "fading"} on the ${Me}` }); }
    if (btc.follows && btc.trend4h === (up ? "giảm" : "tăng")) { score -= 1.5; cautions.push({ vi: `BTC khung ${M} vẫn đang ${btc.trend4h}: coin này đi theo BTC nên cú đảo chiều dễ thất bại`, en: `BTC is still ${up ? "down" : "up"} on the ${Me}: this coin follows BTC, so the reversal may fail` }); }
    cautions.push({ vi: "kịch bản đảo chiều có tỉ lệ thành công thấp hơn kịch bản thuận xu hướng; cú phá mốc có thể là phá giả", en: "reversal setups succeed less often than trend setups; the break may be false" });
    score = Math.max(0, Math.min(10, score));
    const flowVi = [has(buyPct4h) ? `4 giờ ${pc(buyPct4h)}%` : null, has(buyPct24h) ? `24 giờ ${pc(buyPct24h)}%` : null].filter(Boolean).join(", ");
    const enough = score >= MIN_SCORE;
    return {
      ok: false, near: enough && inZone, watch: enough && !inZone, kind: "reversal", fr, dir, frames: [], score, rr: rr2, levels, anchor, age: sb.age,
      flow: { state: side >= FLOW_IN ? "vào" : "cân bằng", vi: `mua chủ động ${flowVi}`, en: `taker buy ${flowVi.replace(/giờ/g, "h").replace(/,(\d)/g, ".$1")}` },
      flowWin: base?.flowWin || null, signals, cautions, independent: Boolean(base?.independent), small: Boolean(base?.small), btc,
      why: !enough ? `kịch bản đảo chiều mới đạt ${score}/10, dưới mức ${MIN_SCORE}/10`
        : !inZone ? `đã phá cấu trúc nhưng giá chạy xa mốc vừa phá ${pc(d)} lần ATR khung ${M}: chờ giá kiểm tra lại vùng ${fmtLevel(entry[0], "vi")} – ${fmtLevel(entry[1], "vi")}, không đuổi`
        : "kịch bản đảo chiều: chỉ đăng khi AI thẩm định duyệt",
    };
  };
  const a = build(true), b = build(false);
  return a && b ? (a.age <= b.age ? a : b) : a || b || null;
}

/**
 * KIỂM TRA KỊCH BẢN TRƯỚC KHI IN (chủ dự án 01:55 ngày 11/11/2026: "thiết lập để không lấy dữ liệu sai, không giải thích sai như vừa rồi"; bài DASH ghi
 * "ngay trên kháng cự 43,72" cho một SL nằm cách đó 0,4 lần ATR, giữa hai tường). Hàm này so CÁC CON SỐ với CHÍNH CÂU CHỮ sẽ in ra:
 * thứ tự SL < Entry < TP (long) hoặc ngược lại (short); giá đang trong vùng Entry; % và R:R tính lại từ các mức phải khớp; SL nằm đúng phía và
 * đúng khoảng cách với mốc mà câu giải thích nêu ("ngay trên/dưới" = cách mốc không quá 0,3 lần ATR); không có mốc cùng phía nào nằm giữa mốc đó và SL;
 * TP nằm TRƯỚC vùng cản mà câu giải thích nêu. Có lỗi nào thì kịch bản KHÔNG được đăng (trendAllowed trả lý do), không sửa chữ cho khớp.
 * @returns {string[]} danh sách điểm không khớp (rỗng = đạt)
 */
export function scenarioIssues(trend) {
  const lv = trend?.levels, out = [];
  if (!lv) return ["thiếu các mức giá"];
  const up = trend.dir === "tăng", sign = up ? 1 : -1;
  const nums = [lv.ref, lv.slFar, ...(lv.entry || []), ...(lv.tp1 || []), ...(lv.tp2 || []), ...(lv.tp3 || [])];
  if (nums.length < 8 || !nums.every((v) => has(v) && v > 0)) return ["có mức giá không hợp lệ"];
  const [e0, e1] = lv.entry, t1 = up ? lv.tp1[0] : lv.tp1[1], t2 = up ? lv.tp2[0] : lv.tp2[1], R = sign * (lv.ref - lv.slFar);
  const atr = has(lv.slAtr) && lv.slAtr > 0 ? R / lv.slAtr : null, eps = Math.abs(lv.ref) * 1e-9;
  if (!(e0 <= e1 + eps)) out.push("vùng Entry viết ngược");
  if (!(lv.ref >= e0 - eps && lv.ref <= e1 + eps)) out.push("giá tham chiếu nằm ngoài vùng Entry");
  if (!(R > 0)) out.push(`SL nằm sai phía so với Entry (${up ? "long thì SL phải thấp hơn" : "short thì SL phải cao hơn"})`);
  if (up ? lv.slFar >= e0 : lv.slFar <= e1) out.push("SL nằm trong vùng Entry");
  if (!(sign * (t1 - lv.ref) > 0)) out.push("TP1 nằm sai phía so với Entry");
  if (!(sign * (t2 - t1) > 0)) out.push("TP2 không xa hơn TP1");
  const t3 = lv.tp3 ? (up ? lv.tp3[0] : lv.tp3[1]) : null;
  if (t3 !== null) {
    if (!(sign * (t3 - t2) > 0)) out.push("TP3 không xa hơn TP2");
    if (Math.abs(lv.tp3Pct - (t3 / lv.ref - 1) * 100) > 0.06) out.push("% của TP3 không khớp với mức TP3");
    if (R > 0 && Math.abs(lv.rr3 - (sign * (t3 - lv.ref)) / R) > 0.06) out.push("R:R của TP3 không khớp với mức TP3");
  }
  if (R > 0) {
    if (Math.abs(lv.riskPct - (R / lv.ref) * 100) > 0.06) out.push("% của SL không khớp với mức SL");
    if (Math.abs(lv.rr1 - (sign * (t1 - lv.ref)) / R) > 0.06 || Math.abs(lv.rr2 - (sign * (t2 - lv.ref)) / R) > 0.06) out.push("R:R không khớp với các mức");
  }
  if (Math.abs(lv.tp1Pct - (t1 / lv.ref - 1) * 100) > 0.06 || Math.abs(lv.tp2Pct - (t2 / lv.ref - 1) * 100) > 0.06) out.push("% của TP không khớp với mức TP");
  const b = lv.slBasis;
  if (b?.levels?.length && atr) {
    const last = b.levels.at(-1); // mốc xa nhất mà câu giải thích nói SL nằm sau nó
    if (b.levels.some((p) => sign * (p - lv.slFar) <= 0)) out.push("SL không nằm sau mốc mà câu giải thích nêu");
    if (/^ngay /.test(b.vi || "") && Math.abs(lv.slFar - last) > 0.3 * atr) out.push(`câu giải thích ghi "ngay ${up ? "dưới" : "trên"}" nhưng SL cách mốc ${(Math.abs(lv.slFar - last) / atr).toFixed(2).replace(".", ",")} lần ATR`);
    const mid = (b.behind || []).filter((p) => sign * (last - p) > 0.05 * atr && sign * (p - lv.slFar) > 0.02 * atr);
    if (mid.length) out.push(`SL nằm lơ lửng: còn mốc ${fmtLevel(mid[0], "vi")} giữa mốc cơ sở và SL`);
  }
  for (const [tb, t, name] of [[lv.tp1Basis, t1, "TP1"], [lv.tp2Basis, t2, "TP2"], ...(t3 !== null ? [[lv.tp3Basis, t3, "TP3"]] : [])]) {
    if (tb?.kind === "level" && has(tb.price) && !(sign * (tb.price - t) > 0)) out.push(`${name} nằm sau vùng cản mà câu giải thích ghi là "ngay trước"`);
    if (tb?.kind === "level" && has(tb.price) && atr && Math.abs(tb.price - t) > 0.6 * atr) out.push(`${name} ghi "ngay trước" vùng cản nhưng cách vùng cản hơn 0,6 lần ATR`);
  }
  return out;
}

export function trendAllowed(trend, biasLabel) {
  if (!trend?.ok) return `kịch bản chưa đạt (${trend?.why || "thiếu dữ liệu"})`;
  if (!trend.levels) return "không dựng được Entry, SL, TP của kịch bản";
  { const bad = scenarioIssues(trend); if (bad.length) return `số liệu và câu giải thích của kịch bản không khớp nhau (${bad.join("; ")}): không đăng`; }
  if (trend.kind === "bounce" || trend.kind === "pullback") return ""; // lệnh hồi: dòng tiền ngắn hạn quyết định, AI thẩm định; không xét nhận định chung
  if (trend.kind === "reversal") return ""; // đảo chiều thì đương nhiên ngược nhận định chung (xu hướng cũ); AI thẩm định quyết định
  if (trend.kind === "wall") return ""; // bật từ tường lệnh là kịch bản ngắn tại một mức giá, có thể ngược nhận định chung; AI thẩm định quyết định
  if (trend.dir === "tăng" && biasLabel === "nghiêng giảm") return "các khung đang tăng nhưng nhận định chung nghiêng giảm";
  if (trend.dir === "giảm" && biasLabel !== "nghiêng giảm") return `các khung đang giảm nhưng nhận định chung ${biasLabel}: chưa đủ rõ để lập kịch bản giảm`;
  return "";
}

/**
 * Khối chữ do CODE viết, chèn vào bài ngay sau dòng 🎯. Luôn ghi rõ dữ liệu của khung nào và của sàn nào.
 * Gồm: điểm và R:R; xu hướng theo khung kèm bối cảnh BTC; dòng tiền; tín hiệu (và cảnh báo nếu có); khoảng Entry; khoảng SL; khoảng TP1 và TP2.
 * Chủ dự án yêu cầu 10/11/2026: phải có điểm vào, khoảng SL và khoảng TP cụ thể, không nói chung chung.
 * @param {{trend: object}} p  trend = trendSetup() đã ok  @returns {string[]|null}
 */
export function trendBlock({ trend, levels = trend?.levels }, lang = "vi") {
  if (!trend?.ok || !levels) return null;
  const { M, Me, nm: FRAME_NAME } = frameWords(trend.fr || FRAMES_SWING);
  const L = lang === "en" ? "en" : "vi";
  const loc = L === "en" ? "en-US" : "vi-VN";
  const n = (v) => Number(v.toPrecision(4)).toLocaleString(loc, { maximumFractionDigits: 10 });
  const d = (v, k = 1) => Number(v.toFixed(k)).toLocaleString(loc, { maximumFractionDigits: k });
  const frames = trend.frames.map((k) => FRAME_NAME[L][k]).join(", ");
  const up = trend.dir === "tăng";
  // Chủ dự án 01:32 ngày 11/11/2026: SL và TP in MỘT con số cho dễ đặt lệnh, chỉ Entry là khoảng. TP lấy mép GẦN của vùng (ngay trước vùng cản), đúng mốc sổ kịch bản dùng để chấm "đạt".
  const tpv = (z) => (up ? z[0] : z[1]);
  const b = trend.btc || {};
  const sg = (v) => `${v > 0 ? "+" : ""}${d(v)}`; // % theo chiều giá: SL của kịch bản tăng mang dấu âm
  const sideWord = up ? ["dưới", "below"] : ["trên", "above"];
  const r1 = `R:R 1:${d(levels.rr1)}`, r2 = `R:R 1:${d(levels.rr2)}`;
  // TP3 (nếu có): cùng dạng với dòng TP1, TP2
  const tp3Line = (lang) => (levels.tp3 ? [`• TP3: ${n(tpv(levels.tp3))} (${sg(levels.tp3Pct)}%, R:R 1:${d(levels.rr3)}; ${levels.tp3Basis[lang]})`] : []);
  const signs = trend.signals.slice(0, 3).map((s) => s[L]).join("; ");
  const warn = trend.cautions.slice(0, 2).map((s) => s[L]).join("; ");
  if (trend.kind === "bounce" || trend.kind === "pullback" || trend.kind === "reversal") {
    const b0 = trend.kind === "bounce", rev = trend.kind === "reversal";
    const sig = trend.signals.slice(0, 4).map((x) => x[L]).join("; "), wr = trend.cautions.slice(0, 2).map((x) => x[L]).join("; ");
    const pend = Boolean(levels.pending);
    const revVi = up ? "KỊCH BẢN ĐẢO CHIỀU: long sau khi giá phá đỉnh gần nhất" : "KỊCH BẢN ĐẢO CHIỀU: short sau khi giá thủng đáy gần nhất";
    const revEn = up ? "REVERSAL SCENARIO: long after the break above the last swing high" : "REVERSAL SCENARIO: short after the break below the last swing low";
    const nameVi = rev ? revVi : pend ? (up ? "KỊCH BẢN CHỜ: chờ giá điều chỉnh về vùng hỗ trợ rồi long, thuận xu hướng tăng" : "KỊCH BẢN CHỜ: chờ giá hồi lên vùng kháng cự rồi short, thuận xu hướng giảm") : b0 ? (up ? "KỊCH BẢN HỒI: long nhịp hồi, ngược xu hướng" : "KỊCH BẢN HỒI: short nhịp điều chỉnh, ngược xu hướng") : (up ? "KỊCH BẢN HỒI: long tại vùng hỗ trợ, thuận xu hướng tăng" : "KỊCH BẢN HỒI: short tại vùng cản, thuận xu hướng giảm");
    const nameEn = rev ? revEn : pend ? (up ? "PENDING SCENARIO: wait for a dip to support, then long with the uptrend" : "PENDING SCENARIO: wait for a rally into resistance, then short with the downtrend") : b0 ? (up ? "REBOUND SCENARIO: counter-trend bounce (long)" : "REBOUND SCENARIO: counter-trend dip (short)") : (up ? "PULLBACK SCENARIO: dip to support, trend up" : "PULLBACK SCENARIO: rally into resistance, trend down");
    return L === "en" ? [
      `🧭 ${nameEn} (reviewed) · score ${trend.score}/10 · R:R 1:${d(levels.rr1)} to TP1, 1:${d(levels.rr2)} to TP2`,
      `• Money flow: ${trend.flow.en}`,
      ...(sig ? [`• Signals: ${sig}`] : []),
      ...(wr ? [`• Watch out: ${wr}`] : []),
      `• Entry: ${n(levels.entry[0])} – ${n(levels.entry[1])} (${pend ? `pending order just ${up ? "above" : "below"} ${trend.anchor.en} ${n(trend.anchor.price)}; price is ${n(levels.now)}, not there yet` : rev ? `retest zone of ${trend.anchor.en} ${n(trend.anchor.price)}, just broken; no chasing outside it` : `between current price and ${trend.anchor.en} ${n(trend.anchor.price)}; no chasing outside it`})`,
      `• SL: ${n(levels.slFar)} (${sg(up ? -levels.riskPct : levels.riskPct)}%; ${levels.slBasis.en})`,
      `• TP1: ${n(tpv(levels.tp1))} (${sg(levels.tp1Pct)}%, ${r1}; ${levels.tp1Basis.en})`,
      `• TP2: ${n(tpv(levels.tp2))} (${sg(levels.tp2Pct)}%, ${r2}; ${levels.tp2Basis.en})`,
      ...tp3Line("en"),
    ] : [
      `🧭 ${nameVi} (đã qua thẩm định) · điểm ${trend.score}/10 · R:R 1:${d(levels.rr1)} tới TP1, 1:${d(levels.rr2)} tới TP2`,
      `• Dòng tiền: ${trend.flow.vi}`,
      ...(sig ? [`• Tín hiệu: ${sig}`] : []),
      ...(wr ? [`• Cần chú ý: ${wr}`] : []),
      `• Entry: ${n(levels.entry[0])} – ${n(levels.entry[1])} (${pend ? `lệnh chờ ngay ${up ? "trên" : "dưới"} ${trend.anchor.vi} ${n(trend.anchor.price)}; giá hiện tại ${n(levels.now)}, chưa tới vùng này` : rev ? `vùng giá kiểm tra lại ${trend.anchor.vi} ${n(trend.anchor.price)} vừa bị phá; giá rời khỏi vùng này thì không đuổi` : `giữa giá hiện tại và ${trend.anchor.vi} ${n(trend.anchor.price)}; giá rời khỏi vùng này thì không đuổi`})`,
      `• SL: ${n(levels.slFar)} (${sg(up ? -levels.riskPct : levels.riskPct)}%; ${levels.slBasis.vi})`,
      `• TP1: ${n(tpv(levels.tp1))} (${sg(levels.tp1Pct)}%, ${r1}; ${levels.tp1Basis.vi})`,
      `• TP2: ${n(tpv(levels.tp2))} (${sg(levels.tp2Pct)}%, ${r2}; ${levels.tp2Basis.vi})`,
      ...tp3Line("vi"),
    ];
  }
  if (trend.kind === "wall") {
    const more = trend.signals.slice(1, 3).map((x) => x[L]).join("; "), warnW = trend.cautions.slice(0, 3).map((x) => x[L]).join("; ");
    return L === "en" ? [
      `🧭 ORDER-WALL SCENARIO (${up ? "bounce off the bid wall" : "rejection at the ask wall"}, reviewed) · score ${trend.score}/10 · R:R 1:${d(levels.rr1)} to TP1, 1:${d(levels.rr2)} to TP2`,
      `• Wall: ${trend.signals[0].en}`,
      `• Money flow: ${trend.flow.en}${more ? `; ${more}` : ""}`,
      ...(warnW ? [`• Watch out: ${warnW}`] : []),
      `• Entry: ${n(levels.entry[0])} – ${n(levels.entry[1])} (from the wall to current price; no chasing beyond)`,
      `• SL: ${n(levels.slFar)} (${sg(up ? -levels.riskPct : levels.riskPct)}%; ${levels.slBasis.en})`,
      `• TP1: ${n(tpv(levels.tp1))} (${sg(levels.tp1Pct)}%, ${r1}; ${levels.tp1Basis.en})`,
      `• TP2: ${n(tpv(levels.tp2))} (${sg(levels.tp2Pct)}%, ${r2}; ${levels.tp2Basis.en})`,
      ...tp3Line("en"),
    ] : [
      `🧭 KỊCH BẢN TƯỜNG LỆNH (${up ? "bật lên từ tường mua" : "quay đầu ở tường bán"}, đã qua thẩm định) · điểm ${trend.score}/10 · R:R 1:${d(levels.rr1)} tới TP1, 1:${d(levels.rr2)} tới TP2`,
      `• Tường lệnh: ${trend.signals[0].vi}`,
      `• Dòng tiền: ${trend.flow.vi}${more ? `; ${more}` : ""}`,
      ...(warnW ? [`• Cần chú ý: ${warnW}`] : []),
      `• Entry: ${n(levels.entry[0])} – ${n(levels.entry[1])} (từ tường tới giá hiện tại; giá rời xa hơn thì không đuổi)`,
      `• SL: ${n(levels.slFar)} (${sg(up ? -levels.riskPct : levels.riskPct)}%; ${levels.slBasis.vi})`,
      `• TP1: ${n(tpv(levels.tp1))} (${sg(levels.tp1Pct)}%, ${r1}; ${levels.tp1Basis.vi})`,
      `• TP2: ${n(tpv(levels.tp2))} (${sg(levels.tp2Pct)}%, ${r2}; ${levels.tp2Basis.vi})`,
      ...tp3Line("vi"),
    ];
  }
  if (L === "en") {
    const ctx = trend.independent ? "moving on its own, low link to BTC over 72h" : b.trend4h ? `BTC ${Me}: ${{ "tăng": "up", "giảm": "down", "đi ngang": "sideways" }[b.trend4h] || "unclear"}` : "";
    return [
      `🧭 ${up ? "UPTREND SCENARIO" : trend.viaAi ? "DOWNTREND SCENARIO (reviewed)" : "DOWNTREND SCENARIO (clear signal)"} · score ${trend.score}/10 · R:R 1:${d(levels.rr1)} to TP1, 1:${d(levels.rr2)} to TP2`,
      `• Trend: ${frames} ${trend.frames.length > 1 ? "frames" : "frame"} ${up ? "up" : "down"} (price ${up ? "above" : "below"} EMA20 and EMA50)${ctx ? `; ${ctx}` : ""}`,
      `• Money flow: ${trend.flow.state === "vào" ? "IN" : "balanced"}, ${trend.flow.en}`,
      ...(signs ? [`• Signals: ${signs}`] : []),
      ...(warn ? [`• Watch out: ${warn}`] : []),
      `• Entry: ${n(levels.entry[0])} – ${n(levels.entry[1])} (${Me} EMA20 to current price; no chasing beyond)`,
      `• SL: ${n(levels.slFar)} (${sg(up ? -levels.riskPct : levels.riskPct)}%; ${levels.slBasis.en}; ${d(levels.slAtr)}x ${Me} ATR from entry)`,
      `• TP1: ${n(tpv(levels.tp1))} (${sg(levels.tp1Pct)}%, ${r1}; ${levels.tp1Basis.en})`,
      `• TP2: ${n(tpv(levels.tp2))} (${sg(levels.tp2Pct)}%, ${r2}; ${levels.tp2Basis.en})`,
      ...tp3Line("en"),
    ];
  }
  const ctx = trend.independent ? "coin đang đi riêng, ít phụ thuộc BTC trong 72 giờ qua" : b.trend4h ? `BTC khung ${M}: ${b.trend4h}` : "";
  return [
    `🧭 ${up ? "KỊCH BẢN TĂNG" : trend.viaAi ? "KỊCH BẢN GIẢM (đã qua thẩm định)" : "KỊCH BẢN GIẢM (tín hiệu rõ)"} · điểm ${trend.score}/10 · R:R 1:${d(levels.rr1)} tới TP1, 1:${d(levels.rr2)} tới TP2`,
    `• Xu hướng: khung ${frames} ${trend.frames.length > 1 ? "cùng " : ""}${trend.dir} (giá ${up ? "trên" : "dưới"} EMA20 và EMA50)${ctx ? `; ${ctx}` : ""}`,
    `• Dòng tiền: ${trend.flow.state === "vào" ? (up ? "đang VÀO" : "đang RA khỏi coin") : "cân bằng"}, ${trend.flow.vi}`,
    ...(signs ? [`• Tín hiệu: ${signs}`] : []),
    ...(warn ? [`• Cần chú ý: ${warn}`] : []),
    `• Entry: ${n(levels.entry[0])} – ${n(levels.entry[1])} (EMA20 khung ${M} tới giá hiện tại; xa hơn thì không đuổi)`,
    `• SL: ${n(levels.slFar)} (${sg(up ? -levels.riskPct : levels.riskPct)}%; ${levels.slBasis.vi}; cách entry ${d(levels.slAtr)} lần ATR khung ${M})`,
    `• TP1: ${n(tpv(levels.tp1))} (${sg(levels.tp1Pct)}%, ${r1}; ${levels.tp1Basis.vi})`,
    `• TP2: ${n(tpv(levels.tp2))} (${sg(levels.tp2Pct)}%, ${r2}; ${levels.tp2Basis.vi})`,
    ...tp3Line("vi"),
  ];
}

/** Chèn khối kịch bản vào bài: ngay sau dòng 🎯; bài không có dòng 🎯 thì trước dòng trống cuối cùng. Đã có khối 🧭 thì thay. */
export function setTrendBlock(body, lines) {
  const out = String(body || "").split("\n");
  // gỡ khối cũ (dòng 🧭 và các dòng • liền sau)
  const old = out.findIndex((l) => l.startsWith("🧭"));
  if (old >= 0) { let end = old + 1; while (end < out.length && out[end].startsWith("•")) end++; out.splice(old, end - old); }
  if (!lines?.length) return out.join("\n");
  let at = out.findIndex((l) => l.startsWith("🎯"));
  if (at < 0) at = out.lastIndexOf("") - 1;
  if (at < 0) return [...out, ...lines].join("\n");
  const c = out.findIndex((l) => l.startsWith("🔎")); // dòng kết luận (dữ liệu -> kịch bản) đứng ngay trên khối: đọc xong kết luận là tới phần đặt lệnh
  if (c > at) at = c;
  out.splice(at + 1, 0, ...lines);
  return out.join("\n");
}

/** Danh sách coin từ ô nhập / n8n: "one, ARIA;sol" -> ["ONE","ARIA","SOL"]. Bỏ mã sai dạng và mã trùng, tối đa `max` coin. */
export function parseCoins(text, max = 8) {
  return [...new Set(String(text || "").toUpperCase().split(/[\s,;]+/).filter((c) => /^[A-Z0-9]{2,15}$/.test(c)))].slice(0, max);
}
