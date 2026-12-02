// PHÂN NHÓM COIN THEO GIÁO TRÌNH PHÂN TÍCH KỸ THUẬT (chủ dự án yêu cầu 12/11/2026: "tạo luật mới, dựa theo giáo trình tìm thiết lập các đặc điểm
// của các nhóm. Coin nào có đặc điểm rõ của nhóm nào?… giá vào, vào khi nào, SL khi nào, TP thế nào, như thế nào nhận biết nhóm, khi nào vào nhóm
// và khi nào bị phá vỡ"; và: "quan trọng nhất: n8n quét phải lựa được nhóm nào theo giáo trình: đây là bước 1, cần test kỹ và chuẩn xác.
// Bước 2: từ nhóm đã xác định, xác lập SL, TP, vùng vào").
//
// FILE NÀY KHÔNG IMPORT GÌ: node "Lọc xu hướng" trên n8n chạy CHÍNH mã này (scripts/build-n8n.mjs chép nguyên văn vào n8n/loc-xu-huong.js),
// nên n8n và bot luôn xếp một coin vào cùng một nhóm. Sửa luật ở đây rồi chạy `node scripts/build-n8n.mjs`; kiểm thử sẽ báo nếu quên.
//
// BƯỚC 1, NHẬN BIẾT NHÓM. Mỗi coin, tại mỗi thời điểm, thuộc ĐÚNG MỘT nhóm. Chỉ dùng nến 4h ĐÃ ĐÓNG (250 nến gần nhất) và nến ngày đã đóng.
// Bản luật này đã qua một lượt RÀ SOÁT ĐỘC LẬP và một lượt TRA CỨU SÁCH ngày 12/11/2026 (chủ dự án: "rà soát độc lập, nghiên cứu chuyên sâu thêm
// lại so với giáo trình và luật"). Nguồn đã đối chiếu: StockCharts ChartSchool (Dow, ADX, rectangle), Bulkowski (thepatternsite.com), bản tóm tắt
// Edwards & Magee, Sperandeo 1-2-3 qua Bulkowski. Sách gốc của Wilder, Murphy, Elder KHÔNG mở được, chỉ dùng qua các nguồn trên.
//
// 1. PHÁ VỠ (vùng chữ nhật: Edwards & Magee, StockCharts "hai đỉnh gần bằng nhau và hai đáy gần bằng nhau")
//    Nhận biết : 20 nến liền trước là một VÙNG CHỮ NHẬT NẰM NGANG: cao không quá BOX_MAX_ATR lần ATR; mỗi biên có từ 2 đỉnh/đáy xoay ĐÃ XÁC NHẬN
//                nằm sát biên (BOX_TOL_ATR lần ATR); các lần chạm XEN KẼ đỉnh và đáy; hộp không trôi (đầu và cuối hộp lệch không quá BOX_DRIFT chiều cao).
//                Rồi một nến ĐÓNG ngoài vùng từ BREAK_CLOSE_ATR lần ATR. Phá LÊN bắt buộc khối lượng từ BREAK_VOL lần mức thường (so với trung bình
//                20 nến và với cùng khung giờ 10 ngày trước); phá XUỐNG không bắt buộc (Edwards & Magee). Khung ngày không ngược chiều.
//    Vào nhóm  : tại nến phá vỡ. Còn hiệu lực BREAK_FRESH nến sau đó.
//    Rời nhóm  : có nến 4h ĐÓNG lại trong vùng cũ quá FAIL_ATR lần ATR (phá vỡ giả), hoặc hết BREAK_FRESH nến.
//    Vùng bị phá NGƯỢC khung ngày: không xếp nhóm nào ("không rõ", kèm lời cảnh báo), không rơi về nhóm xu hướng cũ.
// 2. ĐẢO CHIỀU (Dow: xu hướng giảm chỉ kết thúc khi có đáy cao hơn VÀ giá vượt đỉnh hồi trước đó; Sperandeo 1-2-3) — xem swingReversal
//    Nhận biết : (a) có xu hướng giảm trước đó: đỉnh sau thấp hơn đỉnh trước, đáy L1 thấp hơn đáy trước, đã đi từ REV_PRIOR_ATR lần ATR, EMA20 dưới EMA50;
//                (b) từ L1 giá bật lên đỉnh H rồi lùi lại, tạo ĐÁY CAO HƠN L2; (c) một nến ĐÓNG trên H. Đối xứng cho đảo chiều giảm.
//    Vào nhóm  : tại nến phá H. Còn hiệu lực REV_FRESH nến.
//    Rời nhóm  : có nến 4h đóng lại dưới H quá FAIL_ATR lần ATR, hoặc hết REV_FRESH nến.
// 3. XU HƯỚNG (Wilder: ADX và +DI/−DI; Murphy: đường trung bình; Elder, Murphy: khung lớn quyết định)
//    Nhận biết : ADX(14) khung 4h từ ADX_TREND và KHÔNG đang đi xuống; +DI trên −DI (chiều tăng); giá trên EMA20 trên EMA50; EMA20 dốc lên;
//                khung ngày CÙNG chiều. Đỉnh đáy xoay cao dần (Dow) là điểm cộng cho độ rõ.
//    Rời nhóm  : nến 4h đóng qua EMA50 quá FAIL_ATR lần ATR, hoặc EMA20 cắt qua EMA50, hoặc ADX xuống dưới ADX_RANGE, hoặc khung ngày quay ngược,
//                hoặc xuất hiện phá vỡ / đảo chiều (hai nhóm đó được xét trước).
// 4. VÙNG GIÁ, chỉ coin lớn (vùng giao dịch giữa một hỗ trợ và một kháng cự nằm ngang) — xem findRange
//    Nhận biết : trong 60 nến, mỗi biên có từ 2 đỉnh/đáy xoay ĐÃ XÁC NHẬN cách mốc biên không quá 1 lần ATR (mốc biên = đỉnh cao thứ nhì, để một
//                râu đơn lẻ không làm lệch); các lần chạm XEN KẼ; mỗi biên được chạm trong RANGE_RECENT nến gần đây; vùng cao từ RANGE_MIN_ATR lần ATR
//                và từ RANGE_MIN_PCT % giá; EMA50 gần như nằm ngang; giá hiện tại và giá đóng nến cuối nằm trong vùng (cho phép lệch FAIL_ATR lần ATR);
//                ADX dưới RANGE_ADX_IN.
//    Rời nhóm  : nến 4h đóng ngoài vùng quá FAIL_ATR lần ATR, hoặc ADX lên từ RANGE_ADX_OUT. Khi đang ở trong nhóm, hai biên được GIỮ NGUYÊN.
//    Coin nhỏ đang đi ngang trong một vùng như vậy: nhãn là "không rõ" (không lập kịch bản), nhưng vẫn được ghi nhận là đang trong vùng.
// Thứ tự xét: phá vỡ, đảo chiều, xu hướng, vùng giá. Không khớp nhóm nào: "không rõ". Coin kém thanh khoản (nến gần như phẳng): "không rõ".
// Mốc bị phá nằm TRONG một vùng giá thì không tính là đảo chiều. Coin đang ở vùng giá không bị kéo sang nhóm xu hướng.
//
// BỐI CẢNH (context): xu hướng khung 4h của BTC cùng mức đi theo BTC (tương quan 7 ngày từ BTC_FOLLOW), và mua bán chủ động 24 giờ. Bối cảnh KHÔNG đổi
// nhóm (nhóm do biểu đồ của chính coin quyết định, như trong sách); nó chỉ cộng trừ độ rõ và được ghi vào đặc điểm.
//
// GIỚI HẠN ĐÃ BIẾT: (a) quy đổi các con số của sách (viết cho biểu đồ NGÀY của cổ phiếu: "từ 3 tuần", "3%", "2–3 phiên") sang nến 4h là giả định của
// người viết mã, sách không nói; vùng chữ nhật ở đây chỉ dài 20 nến 4h (hơn 3 ngày), sách gọi mẫu ngắn như vậy là "cờ" hơn là "chữ nhật";
// (b) chỉ có 4 hình: tam giác, vai đầu vai, hai đỉnh hai đáy, đáy tròn, chữ V chưa có; (c) một chuỗi giá ngẫu nhiên vẫn có lúc trông y như xu hướng
// (đo: khoảng một phần ba), không luật nào chỉ nhìn biểu đồ phân biệt được; (d) nhận đúng HÌNH không có nghĩa là hình đó sinh lãi.
//
// GIỮ NHÓM. Điều kiện VÀO nhóm chặt hơn điều kiện Ở LẠI (xem từng nhóm ở trên): coin đã vào nhóm xu hướng hoặc vùng giá thì ở lại cho tới khi điều
// kiện RỜI nhóm xảy ra. Có hai cách tính, cho CÙNG kết quả (kiểm thử so hai cách trên dữ liệu thật):
//   - classifySticky: không cần nhớ gì, xét lại HYST nến gần nhất theo thứ tự thời gian. Bot dùng cách này. Cần WINDOW + HYST nến 4h đã đóng.
//   - classifyStep  : nhớ trạng thái giữ nhóm của lượt trước (mem), mỗi lượt chỉ xét một hai lần. n8n dùng cách này vì nó quét mỗi 15 phút và mã trên
//                     n8n chạy chậm hơn trên máy khoảng 15 lần. Coin chưa có trí nhớ thì n8n xét lại như classifySticky.
//
// BƯỚC 2, KỊCH BẢN CỦA NHÓM (vùng vào, SL, TP): xem chú thích ở từng nhóm trong classify(). Thuộc nhóm KHÔNG có nghĩa là vào lệnh ngay:
// state = "vao" khi đủ điều kiện vào lệnh, "cho" khi thuộc nhóm nhưng chưa tới lúc (wait nói rõ chờ gì).
// MỌI NGƯỠNG LÀ GIÁ TRỊ THƯỜNG DÙNG TRONG SÁCH, CHƯA được tối ưu. Kết quả thử ghi trong CLAUDE.md.

export const WINDOW = 250;       // số nến 4h (và nến ngày) dùng để xếp nhóm: n8n và bot phải dùng cùng số này
export const HYST = 120;         // classifySticky xét lại 120 nến 4h gần nhất (20 ngày) để biết coin đang được GIỮ ở nhóm nào.
// Đo ngày 12/11/2026 trên 12 coin: xét lại 30 nến thì 2,2% số lần ra nhóm khác với cách có trí nhớ nối liên tục (classifyStep), 60 nến 1,2%, 120 nến 0%.
export const ADX_TREND = 25, ADX_RANGE = 20;
export const BOX_BARS = 20, BOX_MAX_ATR = 6, BOX_TOUCHES = 2, BREAK_FRESH = 3, BREAK_VOL = 1.5;
export const BOX_TOL_ATR = 0.75, BOX_DRIFT = 0.4, BREAK_CLOSE_ATR = 0.25; // chạm biên: cách biên không quá 0,75 lần ATR; hộp không được trôi quá 40% chiều cao; nến phá phải ĐÓNG ngoài biên từ 0,25 lần ATR
export const REV_LOOK = 60, REV_FRESH = 12, REV_PIVOT = 3, REV_MIN_LEG_ATR = 1.5, REV_PULL_ATR = 1;
export const REV_PRIOR_ATR = 5; // xu hướng cũ phải đã đi ít nhất 5 lần ATR (từ đỉnh cao nhất trước đó tới đáy L1): trong vùng đi ngang không có gì để "đảo"
export const BTC_FOLLOW = 0.5, ILLIQUID_ATR_PCT = 0.05, ILLIQUID_FLAT_BARS = 12, RANGE_RECENT = 40;
export const ENTRY_BELOW_ATR = 0.3, ENTRY_ABOVE_ATR = 0.5, SL_ATR = 1, FAIL_ATR = 0.5;
export const PULL_BARS = 3, PULL_TOUCH_ATR = 0.25, PULL_LOW_BARS = 6, TREND_HIGH_BARS = 30, TREND_SL_MIN_ATR = 1, TREND_SL_MAX_ATR = 3, RSI_MAX_LONG = 70, FIB_EXT = 1.618;
export const RANGE_BARS = 60, RANGE_TOUCHES = 2, RANGE_MIN_ATR = 4, RANGE_MIN_PCT = 3, RANGE_EDGE = 0.25, TP_GAP_ATR = 0.35;
export const RANGE_ADX_IN = 25, RANGE_ADX_OUT = 30, RANGE_FLAT = 0.25, RANGE_FLAT_BARS = 20;
export const RANGE_HOLD_MAX = 60; // biên vùng giá chỉ được GIỮ tối đa 60 nến kể từ lần cuối tìm lại được; quá thì phải tìm lại, không tìm được là rời nhóm
export const SL_CAP_ATR = 3;      // cắt lỗ cách điểm vào quá 3 lần ATR: rủi ro quá lớn, không cho "vào" (đảo chiều, xu hướng)
export const MIN_RR = { pha_vo: 1.5, dao_chieu: 1.5, xu_huong: 1, vung_gia: 1 }; // R:R tối thiểu tới TP1 của từng nhóm
export const LABEL = { pha_vo: "PHÁ VỠ", dao_chieu: "ĐẢO CHIỀU", xu_huong: "XU HƯỚNG", vung_gia: "VÙNG GIÁ", khong_ro: "KHÔNG RÕ" };

const H = (k) => Number(k[2]), L = (k) => Number(k[3]), O = (k) => Number(k[1]), C = (k) => Number(k[4]), V = (k) => Number(k[7]);
const has = (v) => typeof v === "number" && Number.isFinite(v);
const vn = (v, d = 1) => Number(v.toFixed(d)).toLocaleString("vi-VN", { maximumFractionDigits: d });
const px = (v) => Number(v.toPrecision(5)).toLocaleString("vi-VN", { maximumFractionDigits: 10 });

/** EMA cuối chuỗi, khởi đầu bằng SMA (cùng cách với indicators.emaSeries). */
export function ema(values, p) {
  if (values.length < p) return null;
  const k = 2 / (p + 1);
  let e = values.slice(0, p).reduce((a, b) => a + b, 0) / p;
  for (let i = p; i < values.length; i++) e = values[i] * k + e * (1 - k);
  return e;
}
/** ATR(14) kiểu Wilder (cùng cách với indicators.atr). */
export function atrOf(kl, p = 14) {
  if (kl.length <= p) return null;
  const tr = kl.map((k, i) => (i === 0 ? H(k) - L(k) : Math.max(H(k) - L(k), Math.abs(H(k) - C(kl[i - 1])), Math.abs(L(k) - C(kl[i - 1])))));
  let a = tr.slice(0, p).reduce((x, y) => x + y, 0) / p;
  for (let i = p; i < tr.length; i++) a = (a * (p - 1) + tr[i]) / p;
  return a;
}
/** RSI(14) kiểu Wilder. */
export function rsiOf(c, p = 14) {
  if (c.length <= p) return null;
  let g = 0, l = 0;
  for (let i = 1; i <= p; i++) { const d = c[i] - c[i - 1]; g += Math.max(d, 0); l += Math.max(-d, 0); }
  g /= p; l /= p;
  for (let i = p + 1; i < c.length; i++) { const d = c[i] - c[i - 1]; g = (g * (p - 1) + Math.max(d, 0)) / p; l = (l * (p - 1) + Math.max(-d, 0)) / p; }
  return l === 0 ? 100 : 100 - 100 / (1 + g / l);
}
/** Xu hướng theo đường trung bình: "tăng" khi giá > EMA20 > EMA50, "giảm" khi ngược lại. */
export function maTrend(kl) {
  const c = kl.map(C), last = c[c.length - 1], e20 = ema(c, 20), e50 = ema(c, 50);
  return { last, ema20: e20, ema50: e50, ema200: ema(c, 200), trend: e20 === null || e50 === null ? "không rõ" : last > e20 && e20 > e50 ? "tăng" : last < e20 && e20 < e50 ? "giảm" : "đi ngang" };
}
/** ADX(14) của Wilder: đo ĐỘ MẠNH của xu hướng (không cho biết chiều). Từ 25: có xu hướng; dưới 20: đi ngang. @returns {number|null} */
export function adx(klines, p = 14) {
  if (!Array.isArray(klines) || klines.length < 2 * p + 1) return null;
  const tr = [], plus = [], minus = [];
  for (let i = 1; i < klines.length; i++) {
    const up = H(klines[i]) - H(klines[i - 1]), down = L(klines[i - 1]) - L(klines[i]), pc = C(klines[i - 1]);
    tr.push(Math.max(H(klines[i]) - L(klines[i]), Math.abs(H(klines[i]) - pc), Math.abs(L(klines[i]) - pc)));
    plus.push(up > down && up > 0 ? up : 0); minus.push(down > up && down > 0 ? down : 0);
  }
  const sum = (a, n) => a.slice(0, n).reduce((x, y) => x + y, 0);
  let sTr = sum(tr, p), sP = sum(plus, p), sM = sum(minus, p);
  const dxOf = () => { if (!(sTr > 0)) return 0; const dp = (100 * sP) / sTr, dm = (100 * sM) / sTr; return dp + dm > 0 ? (100 * Math.abs(dp - dm)) / (dp + dm) : 0; };
  const dx = [dxOf()];
  for (let i = p; i < tr.length; i++) { sTr = sTr - sTr / p + tr[i]; sP = sP - sP / p + plus[i]; sM = sM - sM / p + minus[i]; dx.push(dxOf()); }
  if (dx.length < p) return null;
  let a = sum(dx, p) / p;
  for (let i = p; i < dx.length; i++) a = (a * (p - 1) + dx[i]) / p;
  return a;
}
/** Đỉnh xoay (top = true) hoặc đáy xoay: nến có giá cao nhất (thấp nhất) trong n nến mỗi bên. Hai nến liền nhau cùng mức chỉ tính một. @returns {{i, p}[]} */
export function pivots(rows, top, n = 2, strict = false) {
  const val = top ? H : L, out = [];
  for (let i = 0; i < rows.length; i++) {
    if (strict && (i < n || i + n > rows.length - 1)) continue; // strict: chỉ tính đỉnh/đáy ĐÃ XÁC NHẬN (đủ n nến mỗi bên); nến ở mép chuỗi không tính
    let ok = true;
    for (let j = Math.max(0, i - n); j <= Math.min(rows.length - 1, i + n); j++) if (top ? val(rows[j]) > val(rows[i]) : val(rows[j]) < val(rows[i])) { ok = false; break; }
    if (!ok) continue;
    const last = out[out.length - 1];
    if (last && i - last.i <= n) { if (top ? val(rows[i]) > last.p : val(rows[i]) < last.p) out[out.length - 1] = { i, p: val(rows[i]) }; }
    else out.push({ i, p: val(rows[i]) });
  }
  return out;
}
/** Các lần CHẠM RIÊNG BIỆT vào biên trên (top) hoặc biên dưới của một vùng: đỉnh/đáy xoay nằm cách biên không quá tol. */
export function touches(rows, top, level, tol, n = 2, strict = false) { return pivots(rows, top, n, strict).filter((x) => Math.abs(x.p - level) <= tol); }
/** Số lần giá ĐỔI BIÊN khi xếp các lần chạm theo thời gian: đỉnh-đáy-đỉnh-đáy = 3; đỉnh-đỉnh-đáy-đáy = 1 (chỉ là một nhịp trượt, không phải đi qua lại). */
export function alternations(T, B) {
  const seq = [...T.map((x) => [x.i, 1]), ...B.map((x) => [x.i, -1])].sort((x, y) => x[0] - y[0]);
  let n = 0;
  for (let i = 1; i < seq.length; i++) if (seq[i][1] !== seq[i - 1][1]) n++;
  return n;
}
/** DMI của Wilder: ADX (độ mạnh), +DI và −DI (CHIỀU của xu hướng), và ADX của `back` nến trước (ADX đang lên hay đang xuống). */
export function dmi(klines, p = 14, back = 5) {
  const a = adx(klines, p);
  if (a === null) return null;
  let sTr = 0, sP = 0, sM = 0;
  for (let i = 1; i < klines.length; i++) {
    const up = H(klines[i]) - H(klines[i - 1]), down = L(klines[i - 1]) - L(klines[i]), pc = C(klines[i - 1]);
    const tr = Math.max(H(klines[i]) - L(klines[i]), Math.abs(H(klines[i]) - pc), Math.abs(L(klines[i]) - pc)), pl = up > down && up > 0 ? up : 0, mi = down > up && down > 0 ? down : 0;
    if (i <= p) { sTr += tr; sP += pl; sM += mi; } else { sTr = sTr - sTr / p + tr; sP = sP - sP / p + pl; sM = sM - sM / p + mi; }
  }
  return { adx: a, pdi: sTr > 0 ? (100 * sP) / sTr : 0, mdi: sTr > 0 ? (100 * sM) / sTr : 0, adxPrev: adx(klines.slice(0, -back), p) };
}

/**
 * ĐẢO CHIỀU THEO DOW / SPERANDEO 1-2-3 trên nến đã đóng. up = true: đảo chiều TĂNG. Sách (Dow theo Hamilton/Rhea; Sperandeo) đòi đủ ba việc:
 *   1. có xu hướng giảm trước đó: đỉnh sau thấp hơn đỉnh trước, và đáy L1 thấp hơn đáy xoay trước nó;
 *   2. từ L1 giá bật lên đỉnh H (ít nhất REV_MIN_LEG_ATR lần ATR), rồi lùi lại THỬ ĐÁY (lùi ít nhất REV_PULL_ATR lần ATR) và tạo ĐÁY CAO HƠN L2;
 *   3. một nến ĐÓNG trên H (hơn 0,1 lần ATR): lúc đó xu hướng giảm mới được coi là đã kết thúc.
 * (Bản đầu chỉ đòi giá đóng trên "đỉnh thấp gần nhất" ngay sau khi tạo đáy, không cần đáy cao hơn: rà soát độc lập 12/11/2026 cho thấy cách đó gọi cả
 *  nhịp điều chỉnh sâu trong một xu hướng mạnh là "đảo chiều", và sách không coi đó là đủ.)
 * @returns {null | {ext: {price, i}, broken: {price, i}, low2, olds: number[], breakIdx, age, volRatio}}
 *  ext = đáy L1; broken = đỉnh H vừa bị phá; low2 = đáy cao hơn L2; olds = các đỉnh thấp dần của xu hướng cũ (gần nhất trước); age = số nến kể từ nến phá
 */
export function swingReversal(klines, { up, atr, look = REV_LOOK, fresh = REV_FRESH, n = REV_PIVOT } = {}) {
  if (!Array.isArray(klines) || klines.length < look + 2 * n || !(atr > 0)) return null;
  const sign = up ? 1 : -1, N = klines.length, start = N - look;
  const ext = (i) => (up ? L(klines[i]) : H(klines[i])), opp = (i) => (up ? H(klines[i]) : L(klines[i])), cl = (i) => C(klines[i]);
  let i1 = start;
  for (let i = start; i < N; i++) if (sign * (ext(i) - ext(i1)) < 0) i1 = i;
  if (i1 > N - 4) return null; // sau đáy phải còn chỗ cho nhịp bật, nhịp thử lại và nến phá
  // 1. xu hướng trước đó (xét tối đa `look` nến trước cửa sổ): hai đỉnh xoay gần nhất thấp dần, và L1 thấp hơn đáy xoay gần nhất
  const seg = klines.slice(Math.max(0, start - look), i1), ph = pivots(seg, up, n, true), pl = pivots(seg, !up, n, true);
  if (ph.length < 2 || !(sign * (ph[ph.length - 2].p - ph[ph.length - 1].p) > 0)) return null;
  if (!pl.length || !(sign * (pl[pl.length - 1].p - ext(i1)) > 0)) return null;
  // "Phải có xu hướng trước đó thì mới có gì để đảo" (StockCharts, Edwards & Magee): xu hướng cũ đã đi đủ xa, và tại đáy L1 đường EMA20 nằm dưới EMA50.
  // (Thử bằng hình mẫu 12/11/2026: thiếu điều kiện này thì các nhịp lên xuống trong một vùng đi ngang cũng bị gọi là đảo chiều.)
  const priorTop = up ? Math.max(...seg.map(H)) : Math.min(...seg.map(L));
  if (!(sign * (priorTop - ext(i1)) >= REV_PRIOR_ATR * atr)) return null;
  const upTo = klines.slice(0, i1 + 1).map(C), e20 = ema(upTo, 20), e50 = ema(upTo, 50);
  if (e20 === null || e50 === null || !(sign * (e50 - e20) > 0)) return null;
  // 2 và 3. đi từng nến sau L1: giữ đỉnh H cao nhất và đáy thấp nhất SAU H; nến nào đóng trên H sau khi đã có nhịp lùi đủ sâu là nến phá
  let hv = opp(i1), ih = i1, low2 = null, breakIdx = -1, broken = null, l2 = null;
  for (let j = i1 + 1; j < N; j++) {
    const legOk = sign * (hv - ext(i1)) >= REV_MIN_LEG_ATR * atr, pulled = low2 !== null && sign * (hv - low2) >= REV_PULL_ATR * atr;
    if (ih > i1 && legOk && pulled && sign * (cl(j) - hv) > 0.1 * atr) { breakIdx = j; broken = { price: hv, i: ih }; l2 = low2; break; }
    if (sign * (opp(j) - hv) > 0) { hv = opp(j); ih = j; low2 = null; } // đỉnh mới cao hơn mà chưa đủ điều kiện: nhịp bật còn đang kéo dài
    else if (low2 === null || sign * (ext(j) - low2) < 0) low2 = ext(j);
  }
  if (breakIdx < 0 || N - 1 - breakIdx > fresh) return null;
  for (let m = breakIdx + 1; m < N; m++) if (sign * (cl(m) - broken.price) < -FAIL_ATR * atr) return null; // phá giả
  const before = []; for (let j = Math.max(0, breakIdx - 20); j < breakIdx; j++) before.push(V(klines[j]));
  const avg = before.length ? before.reduce((x, y) => x + y, 0) / before.length : 0;
  return { ext: { price: ext(i1), i: i1 }, broken, low2: l2, olds: ph.map((x) => x.p).reverse(), breakIdx, age: N - 1 - breakIdx, volRatio: avg > 0 ? V(klines[breakIdx]) / avg : null };
}
/** Bối cảnh ngoài biểu đồ của chính coin: BTC (xu hướng khung 4h và mức đi cùng nhịp trong 7 ngày) và mua bán chủ động 24 giờ. Không quyết định nhóm. */
export function context(k4h, btcAll) {
  const day = k4h.slice(-6), q = day.reduce((x, k) => x + V(k), 0), b = day.reduce((x, k) => x + Number(k[10]), 0);
  const out = { buyPct: q > 0 && b > 0 ? (b / q) * 100 : null, btcTrend: null, corr: null, follows: false };
  if (!Array.isArray(btcAll) || btcAll.length < 60) return out;
  const t = Number(k4h[k4h.length - 1][6]), bt = btcAll.filter((k) => Number(k[6]) <= t).slice(-WINDOW);
  if (bt.length < 60) return out;
  out.btcTrend = maTrend(bt).trend;
  const m = new Map(bt.map((k) => [Number(k[0]), C(k)])), r = k4h.slice(-43), xs = [], ys = [];
  for (let i = 1; i < r.length; i++) { const p0 = m.get(Number(r[i - 1][0])), p1 = m.get(Number(r[i][0])); if (p0 > 0 && p1 > 0) { xs.push(C(r[i]) / C(r[i - 1]) - 1); ys.push(p1 / p0 - 1); } }
  if (xs.length >= 20) {
    const mean = (v) => v.reduce((x, y) => x + y, 0) / v.length, mx = mean(xs), my = mean(ys);
    const cov = mean(xs.map((v, i) => (v - mx) * (ys[i] - my))), vx = mean(xs.map((v) => (v - mx) ** 2)), vy = mean(ys.map((v) => (v - my) ** 2));
    out.corr = vx > 0 && vy > 0 ? cov / Math.sqrt(vx * vy) : null;
    out.follows = out.corr !== null && out.corr >= BTC_FOLLOW;
  }
  return out;
}
/** Tìm VÙNG GIÁ đi ngang trong RANGE_BARS nến: biên lấy từ CỤM đỉnh/đáy xoay đã xác nhận (không lấy một râu đơn lẻ), chạm phải XEN KẼ và còn MỚI. */
export function findRange(k4h, atr, ema50) {
  const rows = k4h.slice(-RANGE_BARS), PH = pivots(rows, true, 2, true), PL = pivots(rows, false, 2, true);
  if (PH.length < RANGE_TOUCHES || PL.length < RANGE_TOUCHES) return null;
  const hs = PH.map((x) => x.p).sort((x, y) => y - x), ls = PL.map((x) => x.p).sort((x, y) => x - y);
  const refTop = hs.length >= 3 ? hs[1] : (hs[0] + hs[1]) / 2, refBot = ls.length >= 3 ? ls[1] : (ls[0] + ls[1]) / 2; // mốc = đỉnh cao thứ nhì trong ba đỉnh cao nhất
  const T = PH.filter((x) => Math.abs(x.p - refTop) <= atr), B = PL.filter((x) => Math.abs(x.p - refBot) <= atr);
  if (T.length < RANGE_TOUCHES || B.length < RANGE_TOUCHES) return null;
  if (alternations(T, B) < 2) return null; // hai đỉnh rồi trượt xuống hai đáy chỉ là MỘT nhịp giảm rồi đi ngang ở đáy, không phải vùng giá
  const recent = rows.length - RANGE_RECENT;
  if (T[T.length - 1].i < recent || B[B.length - 1].i < recent) return null; // mỗi biên phải được chạm trong RANGE_RECENT nến gần đây
  const top = T.reduce((x, y) => x + y.p, 0) / T.length, bot = B.reduce((x, y) => x + y.p, 0) / B.length, height = top - bot;
  const ema50Prev = ema(k4h.slice(0, -RANGE_FLAT_BARS).map(C), 50);
  if (!(height > 0) || !has(ema50Prev) || Math.abs(ema50 - ema50Prev) > RANGE_FLAT * height) return null; // EMA50 phải gần như nằm ngang
  return { top, bot, height, nT: T.length, nB: B.length };
}

const none = (why, feat = {}) => ({ group: "khong_ro", label: LABEL.khong_ro, dir: null, clarity: 0, traits: [], state: "khong", wait: why, setup: null, break: null, features: feat });
// kết quả chung của một nhóm
const pack = ({ group, dir, clarity: clarity0, traits: traits0, state, wait, price, atr, entry, sl, slBasis, slRef = null, tp1, tp1Basis, tp2, tp2Basis, brk, feat, ctx = null, slCapAtr = null, noSetup = null }) => {
  const up = dir === "tăng", sign = up ? 1 : -1;
  // BỐI CẢNH (BTC, mua bán chủ động) KHÔNG đổi nhóm: nhóm do biểu đồ của chính coin quyết định, như trong sách. Bối cảnh chỉ cộng trừ độ rõ và được ghi ra.
  let clarity = clarity0;
  const traits = [...traits0];
  if (ctx) {
    if (ctx.follows && (ctx.btcTrend === "tăng" || ctx.btcTrend === "giảm")) {
      if (ctx.btcTrend === dir) { clarity += 5; traits.push(`BTC khung 4h cũng đang ${dir} (coin đi theo BTC, tương quan 7 ngày ${vn(ctx.corr, 2)})`); }
      else { clarity -= 15; traits.push(`NGƯỢC BỐI CẢNH: BTC khung 4h đang ${ctx.btcTrend} mà coin này đi theo BTC (tương quan 7 ngày ${vn(ctx.corr, 2)})`); }
    }
    if (has(ctx.buyPct)) {
      const side = up ? ctx.buyPct : 100 - ctx.buyPct;
      if (side >= 55) { clarity += 5; traits.push(`24 giờ qua bên ${up ? "mua" : "bán"} chủ động chiếm ${vn(side)}%`); }
      else if (side <= 45) { clarity -= 10; traits.push(`24 giờ qua bên ${up ? "mua" : "bán"} chủ động chỉ chiếm ${vn(side)}%: dòng tiền chưa ủng hộ`); }
    }
  }
  const head = { group, label: LABEL[group], dir, clarity: Math.max(0, Math.min(100, Math.round(clarity))), traits, price, atr, break: brk, features: feat };
  // BƯỚC 1 KHÔNG PHỤ THUỘC BƯỚC 2: coin đã thuộc nhóm thì vẫn thuộc nhóm dù KHÔNG có kịch bản (state = "cho", setup = null, wait nói rõ vì sao).
  // Rà soát độc lập bước 2 (12/11/2026) thấy bản trước vẫn in đủ vùng vào, SL, TP cả khi giá đã đi qua SL hoặc đã vượt TP: nay các trường hợp đó
  // KHÔNG in mức giá nào nữa.
  const drop = (why) => ({ ...head, state: "cho", wait: why, setup: null });
  if (noSetup) return drop(noSetup);
  if (!(entry[0] < entry[1]) || ![entry[0], entry[1], sl, tp1, tp2].every((v) => has(v) && v > 0)) return drop("chưa dựng được kịch bản: các mức giá tính ra không hợp lệ (giá đã biến động quá mạnh so với vùng cũ)");
  if (sign * (price - sl) <= 0) return drop(`giá ${px(price)} đã ${up ? "xuống dưới" : "lên trên"} mức cắt lỗ ${px(sl)} của kịch bản: không còn kịch bản để chờ, chờ nến 4h đóng để biết coin còn ở nhóm này không`);
  if (sign * (price - tp1) >= 0) return drop(`giá ${px(price)} đã tới mục tiêu thứ nhất ${px(tp1)}: kịch bản đã chạy xong, không vào đuổi`);
  const inEntry = price >= entry[0] - 1e-12 && price <= entry[1] + 1e-12;
  const ref = inEntry ? price : Math.min(Math.max(price, entry[0]), entry[1]); // chưa tới vùng vào: tính từ mép vùng mà giá sẽ chạm TRƯỚC (mép gần giá)
  const R = sign * (ref - sl), rrRaw = (t) => (sign * (t - ref)) / R, rr = (t) => Number(rrRaw(t).toFixed(2));
  if (!(R > 0) || !(sign * (tp1 - ref) > 0.05 * atr) || !(sign * (tp2 - tp1) > 0)) return drop(`các mức của kịch bản không còn hợp lệ: mục tiêu ${px(tp1)} nằm sát hoặc sau vùng vào ${px(entry[0])} – ${px(entry[1])}`);
  // exit: mức mà nến 4h ĐÓNG qua thì coin rời nhóm. Lệnh thoát khi giá CHẠM sl hoặc khi nến 4h ĐÓNG qua exit, tuỳ cái nào tới trước.
  const setup = { entry, ref, sl, slBasis, slRef, tp1, tp1Basis, tp2, tp2Basis, rr1: rr(tp1), rr2: rr(tp2), riskPct: Number(((R / ref) * 100).toFixed(2)), tp1Pct: Number((Math.abs(tp1 / ref - 1) * 100).toFixed(2)), tp2Pct: Number((Math.abs(tp2 / ref - 1) * 100).toFixed(2)), slAtr: Number((R / atr).toFixed(2)), exit: brk && has(brk.price) ? brk.price : null };
  let st = state, w = wait || "";
  if (st === "vao" && !inEntry) { st = "cho"; w = `giá ${px(price)} chưa nằm trong vùng vào lệnh ${px(entry[0])} – ${px(entry[1])}`; }
  if (st === "vao" && slCapAtr && R > slCapAtr * atr) { st = "cho"; w = `mức cắt lỗ cách điểm vào ${vn(R / atr)} lần ATR, quá ${slCapAtr} lần ATR: rủi ro quá lớn`; }
  if (st === "vao" && !(rrRaw(tp1) >= MIN_RR[group])) { st = "cho"; w = `R:R tới TP1 mới ${vn(rrRaw(tp1), 2)}, cần từ ${vn(MIN_RR[group], 1)}`; }
  return { ...head, state: st, wait: st === "cho" ? w : "", setup };
};

/**
 * CÁC CHỖ KỸ THUẬT NGƯỢC NHAU và nguyên tắc của sách cho từng chỗ (chủ dự án 12/11/2026: "các kỹ thuật chống đối hoặc đối ngược nhau thì sao? giáo trình
 * có viết là nên thế nào không?"). KHÔNG có sách nào đưa ra bảng thứ tự ưu tiên cứng; dưới đây là các nguyên tắc đọc được trực tiếp trên nguồn
 * (StockCharts ChartSchool về Dow, ADX, rectangle; John Murphy "10 Laws"; Elder qua StockCharts; bản tóm tắt Edwards & Magee; Bulkowski). Mỗi mục gồm:
 *   vi = hai thứ ngược nhau là gì; rule = nguyên tắc và nguồn; verdict = hệ quả theo nguyên tắc đó; level = "nang" (ảnh hưởng tới việc có nên vào không)
 *   hoặc "nhe" (chỉ cần lưu ý). Mục nào KHÔNG phải nguyên tắc của sách (bối cảnh BTC, dòng tiền) thì ghi rõ.
 * @returns {{id, level, vi, rule, verdict}[]}
 */
export function conflictsOf({ real = [], primary = null, dTrend = "không rõ", rsi = null, ctx = null, dm = null, large = true } = {}) {
  const out = [], opp = (d) => (d === "tăng" ? "giảm" : d === "giảm" ? "tăng" : null);
  const by = (g) => real.find((m) => m.group === g) || null;
  const br = by("pha_vo"), rv = by("dao_chieu"), tr = by("xu_huong"), rg = by("vung_gia");
  // 1. Khung lớn quyết định
  for (const m of real) {
    if (m.group === "vung_gia" || !(dTrend === "tăng" || dTrend === "giảm") || m.dir !== opp(dTrend)) continue;
    out.push({ id: "khung_lon", level: "nang", vi: `nhóm ${m.label} cho chiều ${m.dir} trên khung 4h, trong khi khung ngày đang ${dTrend}`,
      rule: "Khung lớn quyết định: tín hiệu khung nhỏ chỉ đáng tin khi cùng chiều khung lớn (Elder, hệ ba màn hình; Murphy: tín hiệu tuần lọc tín hiệu ngày, tín hiệu ngày lọc tín hiệu trong ngày)",
      verdict: m.group === "dao_chieu" ? `đây mới là đảo chiều ở khung 4h; với khung ngày nó có thể chỉ là một nhịp ${m.dir === "tăng" ? "hồi" : "điều chỉnh"} trong xu hướng ${dTrend} (Edwards & Magee: phá hỗ trợ/kháng cự nhỏ mới là bước đầu của một đảo chiều lớn hơn). Chỉ coi là đảo chiều thật khi khung ngày cũng đổi chiều.` : `kịch bản ${m.dir} đi ngược khung ngày: độ tin cậy thấp.` });
  }
  // 2. Xu hướng cũ còn được giữ, nhưng đã có tín hiệu đảo chiều ngược lại
  if (rv && tr && tr.dir === opp(rv.dir)) out.push({ id: "xu_huong_va_dao_chieu", level: "nang", vi: `coin vẫn đang được giữ ở nhóm XU HƯỚNG ${tr.dir} (giá chưa đóng qua EMA50), nhưng cấu trúc đỉnh đáy đã cho tín hiệu ĐẢO CHIỀU ${rv.dir}`,
    rule: "Dow: xu hướng được coi là còn hiệu lực cho tới khi có tín hiệu đảo chiều rõ; tín hiệu đó là đáy cao hơn rồi giá vượt đỉnh hồi trước (StockCharts ChartSchool, Dow Theory)",
    verdict: `tín hiệu đảo chiều theo đúng định nghĩa đã xuất hiện, nên KHÔNG vào thêm theo xu hướng ${tr.dir} cũ. Đảo chiều ${rv.dir} chỉ thành xu hướng mới khi đường trung bình và khung ngày xác nhận.` });
  // 3. Phá vỡ một vùng nhỏ nằm trong một vùng giá lớn hơn
  if (br && rg) out.push({ id: "pha_vo_trong_vung", level: "nhe", vi: `vừa phá ${br.dir === "tăng" ? "lên" : "xuống"} một vùng chữ nhật nhỏ (20 nến), nhưng giá vẫn nằm trong vùng giá lớn hơn ${px(rg.features.bottom)} – ${px(rg.features.top)} (60 nến)`,
    rule: "Biên của vùng lớn là hỗ trợ/kháng cự mạnh hơn biên của mẫu nhỏ nằm trong nó (StockCharts: mẫu càng dài thì mức của nó càng đáng kể)",
    verdict: "mục tiêu của cú phá vỡ nhỏ có thể bị chặn ở biên vùng lớn; coi biên vùng lớn là mốc cần vượt trước." });
  // 4. RSI trong xu hướng mạnh
  const hot = tr && has(rsi) && (tr.dir === "tăng" ? rsi >= 70 : rsi <= 30);
  if (hot) out.push({ id: "rsi_trong_xu_huong", level: "nhe", vi: `RSI khung 4h ${vn(rsi)} đang ${tr.dir === "tăng" ? "quá mua" : "quá bán"} trong khi coin ở nhóm XU HƯỚNG ${tr.dir}`,
    rule: "Chọn công cụ theo trạng thái thị trường (Murphy, 10 Laws): ADX đang lên thì tin đường trung bình, ADX đang xuống thì mới tin RSI. Constance Brown: trong thị trường tăng RSI thường chạy 40–90",
    verdict: `RSI ${tr.dir === "tăng" ? "quá mua" : "quá bán"} KHÔNG phải tín hiệu ${tr.dir === "tăng" ? "bán" : "mua"} khi xu hướng còn mạnh; nó chỉ cho biết chưa phải lúc vào theo xu hướng (chờ giá điều chỉnh).` });
  // 5. ADX đang giảm trong khi còn giữ nhóm xu hướng
  if (tr && dm && has(dm.adxPrev) && dm.adx < dm.adxPrev - 3) out.push({ id: "adx_giam", level: "nhe", vi: `ADX đang giảm (${vn(dm.adxPrev)} xuống ${vn(dm.adx)} trong 5 nến) trong khi coin còn ở nhóm XU HƯỚNG ${tr.dir}`,
    rule: "ADX quay xuống là xu hướng đang yếu đi, thị trường có thể chuyển sang đi ngang (Murphy, 10 Laws; Elder coi ADX quay xuống từ mức cao là lúc chốt lời)",
    verdict: "xu hướng còn nhưng đang mất đà: lệnh vào mới ở giai đoạn này kém tin cậy hơn, chỉ xét khi đã có nhịp điều chỉnh rõ." });
  // 6. Khối lượng không xác nhận
  for (const m of [br, rv]) {
    const v = m && m.features ? m.features.volRatio : null;
    if (m && has(v) && v < 1) out.push({ id: "khoi_luong", level: m.dir === "tăng" ? "nang" : "nhe", vi: `nến phá mốc của nhóm ${m.label} chỉ có khối lượng bằng ${vn(v)} lần mức thường`,
      rule: "Giá quyết định, khối lượng xác nhận (Dow). Edwards & Magee: phá LÊN cần khối lượng tăng rõ, phá XUỐNG không bắt buộc; phá giả thường đi kèm khối lượng thấp",
      verdict: m.dir === "tăng" ? "cú phá lên thiếu khối lượng: dễ là phá giả, độ tin cậy thấp." : "cú phá xuống không cần khối lượng lớn, nhưng thiếu khối lượng thì chưa có gì xác nhận thêm." });
  }
  // 7 và 8. Bối cảnh thị trường (KHÔNG phải nguyên tắc của sách phân tích kỹ thuật kinh điển; do dự án thêm)
  const p = primary && primary.group !== "khong_ro" && primary.group !== "vung_gia" ? primary : null;
  if (p && ctx && ctx.follows && ctx.btcTrend === opp(p.dir)) out.push({ id: "nguoc_btc", level: "nang", vi: `nhóm chính cho chiều ${p.dir}, trong khi BTC khung 4h đang ${ctx.btcTrend} và coin này đi theo BTC (tương quan 7 ngày ${vn(ctx.corr, 2)})`,
    rule: "Không phải nguyên tắc của sách kinh điển; là bối cảnh thị trường do dự án thêm (phần lớn coin đi theo BTC)", verdict: `kịch bản ${p.dir} đi ngược BTC: độ tin cậy thấp chừng nào BTC chưa đổi chiều.` });
  if (p && ctx && has(ctx.buyPct)) { const side = p.dir === "tăng" ? ctx.buyPct : 100 - ctx.buyPct;
    if (side <= 45) out.push({ id: "dong_tien", level: "nhe", vi: `nhóm chính cho chiều ${p.dir}, nhưng 24 giờ qua bên ${p.dir === "tăng" ? "mua" : "bán"} chủ động chỉ chiếm ${vn(side)}%`,
      rule: "Không phải nguyên tắc của sách kinh điển; là số liệu mua bán chủ động của sàn do dự án thêm", verdict: "dòng tiền ngắn hạn chưa ủng hộ chiều của kịch bản." }); }
  // 9. Hai nhóm cho hai chiều ngược nhau mà không rơi vào trường hợp nào ở trên
  for (let i = 0; i < real.length; i++) for (let j = i + 1; j < real.length; j++) {
    const a = real[i], b = real[j];
    if (a.group === "vung_gia" || b.group === "vung_gia" || a.dir !== opp(b.dir)) continue;
    if ((a.group === "dao_chieu" && b.group === "xu_huong") || (a.group === "xu_huong" && b.group === "dao_chieu")) continue; // đã nêu ở mục 2
    out.push({ id: "nguoc_chieu", level: "nang", vi: `nhóm ${a.label} cho chiều ${a.dir} nhưng nhóm ${b.label} cho chiều ${b.dir}`,
      rule: "Mẫu chưa được xác nhận thì chưa phải là mẫu; hướng phá quyết định nhãn chứ không phải hình dạng (StockCharts, Bulkowski)", verdict: "hai tín hiệu ngược chiều cùng lúc: chờ giá đóng nến xác nhận một bên rồi mới tính." });
  }
  return out;
}

/**
 * Xếp một coin vào nhóm (bước 1) và dựng kịch bản của nhóm đó (bước 2).
 * @param {{k4h: Array, k1d: Array, price?: number, large?: boolean}} p  k4h, k1d: nến ĐÃ ĐÓNG (định dạng Binance), chỉ WINDOW nến cuối được dùng.
 *  price: giá hiện tại (mặc định: giá đóng nến 4h cuối). large: coin lớn (nhóm vùng giá chỉ áp dụng cho coin lớn).
 *  hold: nhóm mà coin đang được giữ từ nến trước ({group, dir}); có thì dùng điều kiện Ở LẠI (lỏng hơn) cho đúng nhóm đó. Thường không gọi trực tiếp: dùng classifySticky.
 * @returns {{group, label, dir, clarity, traits: string[], state: "vao"|"cho"|"khong", wait: string, price, atr, setup: null|object, break: null|{price, vi}, features: object}}
 *  clarity: độ rõ của đặc điểm nhóm (0–100). break: mức mà nến 4h ĐÓNG qua thì coin rời nhóm.
 */
export function classify({ k4h: k4hAll, k1d: k1dAll, price, large = true, hold = null, btc4h = null } = {}) {
  if (!Array.isArray(k4hAll) || k4hAll.length < 120) return none("thiếu nến 4h (cần từ 120 nến đã đóng)");
  const k4h = k4hAll.slice(-WINDOW), k1d = Array.isArray(k1dAll) ? k1dAll.slice(-WINDOW) : [];
  const f = maTrend(k4h), atr = atrOf(k4h), p0 = has(price) && price > 0 ? price : f.last;
  if (!(atr > 0) || !has(f.ema20) || !has(f.ema50)) return none("thiếu ATR hoặc EMA khung 4h");
  const dTrend = k1d.length >= 60 ? maTrend(k1d).trend : "không rõ";
  const dm = dmi(k4h), a = dm ? dm.adx : null, rsi = rsiOf(k4h.map(C)), N = k4h.length, last = k4h[N - 1];
  const ctx = context(k4h, btc4h);
  const r1 = (v) => (has(v) ? Number(v.toFixed(1)) : null);
  const feat = { adx: r1(a), pdi: dm ? r1(dm.pdi) : null, mdi: dm ? r1(dm.mdi) : null, adxPrev: dm ? r1(dm.adxPrev) : null, trend4h: f.trend, trend1d: dTrend, rsi4h: r1(rsi), atrPct: Number(((atr / p0) * 100).toFixed(2)),
    btcTrend: ctx.btcTrend, btcCorr: has(ctx.corr) ? Number(ctx.corr.toFixed(2)) : null, buyPct24h: r1(ctx.buyPct) };
  // Coin kém thanh khoản: nến gần như không dao động thì ATR gần bằng 0, mọi ngưỡng theo ATR vô nghĩa và nến nào cũng thành "đỉnh xoay".
  if ((atr / p0) * 100 < ILLIQUID_ATR_PCT || k4h.slice(-RANGE_BARS).filter((k) => H(k) === L(k)).length > ILLIQUID_FLAT_BARS) return none("coin kém thanh khoản (nến gần như không dao động): không xếp nhóm", feat);

  // Vùng giá (nếu có) được tìm TRƯỚC: coin đang đi ngang trong vùng thì cú phá đỉnh/đáy nhỏ nằm trong vùng không phải là đảo chiều.
  const heldRange = hold && hold.group === "vung_gia";
  let zone = null;
  const insideOf = (z) => [p0, f.last].every((v) => v <= z.top + FAIL_ATR * atr && v >= z.bot - FAIL_ATR * atr); // giá hiện tại VÀ giá đóng nến cuối còn trong vùng
  // Mỗi nến đều thử TÌM LẠI vùng (đang được giữ thì dùng ngưỡng ADX lỏng hơn). Tìm được thì dùng biên MỚI. Không tìm được mà đang được giữ thì giữ
  // biên cũ, nhưng chỉ trong RANGE_HOLD_MAX nến kể từ lần cuối tìm được và chừng nào giá chưa đóng ra ngoài, ADX chưa lên từ RANGE_ADX_OUT.
  // (Rà soát bước 2: bản trước giữ một bộ biên tới 122 nến và vẫn mô tả số lần chạm như mới; 42% số dòng có số lần chạm lệch thực tế.)
  const found = has(a) && a < (heldRange ? RANGE_ADX_OUT : RANGE_ADX_IN) ? findRange(k4h, atr, f.ema50) : null;
  if (found && found.height >= RANGE_MIN_ATR * atr && (found.height / p0) * 100 >= RANGE_MIN_PCT && insideOf(found)) zone = { ...found, heldBars: 0 };
  else if (heldRange && has(hold.top) && has(hold.bot) && has(a) && a < RANGE_ADX_OUT && insideOf(hold) && (hold.bars || 0) < RANGE_HOLD_MAX) zone = { top: hold.top, bot: hold.bot, height: hold.top - hold.bot, nT: hold.nT, nB: hold.nB, heldBars: (hold.bars || 0) + 1 };

  // ---------- 1. PHÁ VỠ ----------
  // Giá vào: vùng kiểm tra lại biên vừa phá (dưới biên 0,3 tới trên biên 0,5 lần ATR); chạy xa hơn thì chờ, không đuổi.
  // SL: trong vùng cũ, cách biên 1 lần ATR. TP: chiếu chiều cao vùng chữ nhật từ biên (TP1 = 1 lần, TP2 = 2 lần: phép đo mục tiêu kinh điển).
  const mBreak = (() => {
  for (let b = N - 1; b >= N - 1 - BREAK_FRESH && b >= BOX_BARS + 30; b--) {
    const box = k4h.slice(b - BOX_BARS, b), top = Math.max(...box.map(H)), bot = Math.min(...box.map(L)), height = top - bot;
    const up = C(k4h[b]) > top + BREAK_CLOSE_ATR * atr, down = C(k4h[b]) < bot - BREAK_CLOSE_ATR * atr;
    if ((!up && !down) || !(height > 0) || height > BOX_MAX_ATR * atr) continue;
    // VÙNG CHỮ NHẬT đúng nghĩa (Edwards & Magee, StockCharts: hai đỉnh gần bằng nhau và hai đáy gần bằng nhau, biên nằm ngang):
    // mỗi biên có từ 2 đỉnh/đáy xoay ĐÃ XÁC NHẬN nằm sát biên (0,75 lần ATR), các lần chạm XEN KẼ, và hộp không trôi (đầu hộp và cuối hộp gần ngang nhau).
    // (Bản đầu tính cả nến ở mép hộp và cho dung sai 25% chiều cao: rà soát độc lập thấy 48/61 cú "phá vỡ" trên dữ liệu thật phải nhờ nến mép mới đủ
    //  hai lần chạm, và một kênh giá dốc cũng được gọi là chữ nhật.)
    const tT = touches(box, true, top, BOX_TOL_ATR * atr, 2, true), tB = touches(box, false, bot, BOX_TOL_ATR * atr, 2, true);
    if (tT.length < BOX_TOUCHES || tB.length < BOX_TOUCHES || alternations(tT, tB) < 2) continue;
    const cs = box.map(C), mean5 = (v) => v.reduce((x, y) => x + y, 0) / v.length;
    if (Math.abs(mean5(cs.slice(-5)) - mean5(cs.slice(0, 5))) > BOX_DRIFT * height) continue;
    const tTop = tT.length, tBot = tB.length;
    const sign = up ? 1 : -1, level = up ? top : bot, dir = up ? "tăng" : "giảm";
    // Khối lượng nến phá so với trung bình 20 nến VÀ so với cùng khung giờ của 10 ngày trước (nến phiên Mỹ vốn đã lớn hơn nến phiên Á): lấy mốc lớn hơn.
    const vols = k4h.slice(b - 20, b).map(V), avgV = vols.reduce((x, y) => x + y, 0) / vols.length;
    const slot = []; for (let j = b - 6; j >= 0 && slot.length < 10; j -= 6) slot.push(V(k4h[j]));
    const base = Math.max(avgV, slot.length ? slot.reduce((x, y) => x + y, 0) / slot.length : 0), volRatio = base > 0 ? V(k4h[b]) / base : NaN;
    // Edwards & Magee: phá LÊN bắt buộc có khối lượng tăng rõ; phá XUỐNG không bắt buộc (khối lượng chỉ cộng độ rõ).
    if (up && !(volRatio >= BREAK_VOL)) continue;
    if (k4h.slice(b + 1).some((k) => sign * (C(k) - level) < -FAIL_ATR * atr)) continue; // đã đóng lại trong vùng cũ: phá vỡ giả
    // Phá vỡ NGƯỢC xu hướng khung ngày: không xếp nhóm phá vỡ, và cũng KHÔNG được rơi xuống nhóm xu hướng cũ (vùng vừa bị phá là lời cảnh báo).
    if (dTrend === (up ? "giảm" : "tăng")) return none(`vùng chữ nhật ${px(bot)} – ${px(top)} vừa bị phá ${up ? "lên" : "xuống"} NGƯỢC xu hướng khung ngày (${dTrend}): cảnh báo, chưa xếp nhóm`, feat);
    const d = (sign * (p0 - level)) / atr;
    const entry = up ? [level - ENTRY_BELOW_ATR * atr, level + ENTRY_ABOVE_ATR * atr] : [level - ENTRY_ABOVE_ATR * atr, level + ENTRY_BELOW_ATR * atr];
    const edge = up ? "đỉnh" : "đáy", volOk = volRatio >= BREAK_VOL;
    // VÀO: ngay sau nến phá nếu giá còn sát biên, hoặc khi giá quay lại kiểm tra biên (Bulkowski: khoảng 65% vùng chữ nhật có nhịp quay lại; ông khuyên vào
    // khi giá ĐÓNG ngoài biên, không bắt buộc chờ quay lại). SL trong vùng cũ 1 lần ATR là lựa chọn của dự án: các nguồn đã đối chiếu KHÔNG nêu chỗ đặt
    // cắt lỗ cho vùng chữ nhật. TP1 = chiếu 1 lần chiều cao vùng (phép đo của sách). TP2 = 2 lần chiều cao KHÔNG phải phép đo của sách, chỉ là mốc mở rộng.
    return pack({ group: "pha_vo", dir, price: p0, atr, ctx, feat: { ...feat, level, boxTop: top, boxBottom: bot, boxHeightAtr: Number((height / atr).toFixed(1)), touchesTop: tTop, touchesBottom: tBot, volRatio: has(volRatio) ? Number(volRatio.toFixed(1)) : null, age: N - 1 - b },
      clarity: 40 + (volOk ? Math.min(25, 5 + (volRatio - BREAK_VOL) * 12) : 0) + Math.min(15, (tTop + tBot - 4) * 5) + (dTrend === dir ? 15 : 0) + (height <= 4 * atr ? 5 : 0),
      traits: [`${BOX_BARS} nến trước đi trong vùng chữ nhật ${px(bot)} – ${px(top)} (cao ${vn(height / atr)} lần ATR; đỉnh vùng được chạm ${tTop} lần, đáy vùng ${tBot} lần)`, `nến 4h đóng ${up ? "trên đỉnh" : "dưới đáy"} vùng cách đây ${N - 1 - b} nến${has(volRatio) ? `, khối lượng gấp ${vn(volRatio)} lần mức thường${volOk ? "" : " (phá xuống không bắt buộc khối lượng tăng)"}` : ""}`, `khung ngày ${dTrend}`],
      state: d <= ENTRY_ABOVE_ATR && d >= -ENTRY_BELOW_ATR ? "vao" : "cho", wait: d > ENTRY_ABOVE_ATR ? `giá đã chạy cách biên vừa phá ${vn(d)} lần ATR: chỉ vào nếu giá quay lại vùng ${px(entry[0])} – ${px(entry[1])}, không đuổi` : `giá đang lùi sâu vào vùng cũ (${vn(-d)} lần ATR ${up ? "dưới" : "trên"} biên): chờ nến 4h đóng để biết cú phá vỡ có giữ được không`,
      entry, sl: level - sign * SL_ATR * atr, slRef: level, slBasis: `trong vùng cũ, cách ${edge} vùng ${px(level)} ${SL_ATR} lần ATR (sách không quy định chỗ cắt lỗ cho vùng chữ nhật; đây là lựa chọn của dự án)`,
      tp1: level + sign * height, tp1Basis: `chiếu 1 lần chiều cao vùng chữ nhật (${px(height)}) từ ${edge} vùng: phép đo mục tiêu của sách`, tp2: level + sign * 2 * height, tp2Basis: "chiếu 2 lần chiều cao vùng chữ nhật: mốc mở rộng của dự án, KHÔNG phải phép đo của sách",
      brk: { price: level - sign * FAIL_ATR * atr, vi: `nến 4h đóng ${up ? "dưới" : "trên"} ${px(level - sign * FAIL_ATR * atr)} (quay lại trong vùng cũ quá ${String(FAIL_ATR).replace(".", ",")} lần ATR): phá vỡ giả, thoát` } });
  }
    return null;
  })();

  // ---------- 2. ĐẢO CHIỀU ----------
  // Giá vào: vùng kiểm tra lại mốc vừa phá (dưới mốc 0,3 tới trên mốc 0,5 lần ATR). SL: sau mốc vừa phá 1 lần ATR.
  // TP1: ngay trước đỉnh cũ gần nhất của xu hướng cũ; TP2: trước đỉnh cũ kế tiếp (không có thì thêm 1 lần rủi ro).
  const mRev = (() => {
  const sbs = [true, false].map((up) => ({ up, sb: swingReversal(k4h, { up, atr }) })).filter((x) => x.sb).sort((x, y) => x.sb.age - y.sb.age);
  for (const { up, sb } of sbs) {
    const sign = up ? 1 : -1, dir = up ? "tăng" : "giảm", level = sb.broken.price, d = (sign * (p0 - level)) / atr;
    if (zone && level < zone.top && level > zone.bot) continue; // mốc bị phá nằm TRONG vùng giá đi ngang: chỉ là dao động trong vùng
    const entry = up ? [level - ENTRY_BELOW_ATR * atr, level + ENTRY_ABOVE_ATR * atr] : [level - ENTRY_ABOVE_ATR * atr, level + ENTRY_BELOW_ATR * atr];
    // SL theo cách dùng phổ biến của mẫu 1-2-3: ngay sau ĐÁY CAO HƠN L2 (giá về lại dưới L2 thì cấu trúc tăng mới hỏng). Bulkowski không nêu chỗ cắt lỗ.
    const sl = sb.low2 - sign * 0.25 * atr;
    const refE = Math.min(Math.max(p0, entry[0]), entry[1]);
    // Mục tiêu: các đỉnh cũ của xu hướng giảm, đủ xa để sau khi trừ đệm 0,35 lần ATR vẫn cách điểm vào hơn 0,3 lần ATR
    const olds = sb.olds.filter((v) => sign * (v - refE) > (TP_GAP_ATR + 0.3) * atr).sort((x, y) => sign * (x - y));
    const pk = up ? "đỉnh" : "đáy";
    const o2 = olds.length ? olds.find((v) => sign * (v - olds[0]) >= 0.5 * atr) : undefined;
    const t1 = olds.length ? olds[0] - sign * TP_GAP_ATR * atr : NaN;
    const t2 = o2 !== undefined ? o2 - sign * TP_GAP_ATR * atr : olds.length ? olds[0] + sign * Math.max(0.5 * atr, sign * (olds[0] - sl) * 0.5) : NaN;
    return pack({ group: "dao_chieu", dir, price: p0, atr, ctx, slCapAtr: SL_CAP_ATR, feat: { ...feat, level, ext: sb.ext.price, low2: sb.low2, volRatio: has(sb.volRatio) ? Number(sb.volRatio.toFixed(1)) : null, age: sb.age },
      // Không còn đỉnh/đáy cũ phía trước: sách không cho mục tiêu nào cho mẫu này, nên KHÔNG lập kịch bản (bản trước tự đặt "2 lần rủi ro", khiến mọi
      // kịch bản như vậy tự qua cổng R:R dù cắt lỗ xa tới đâu: rà soát độc lập 12/11/2026).
      noSetup: olds.length ? null : `đã có tín hiệu đảo chiều ${dir}, nhưng phía trước không còn ${pk} cũ nào để làm mục tiêu: sách không cho mục tiêu cho trường hợp này, không lập kịch bản`,
      clarity: 45 + (has(sb.volRatio) ? Math.max(0, Math.min(25, (sb.volRatio - 1) * 15)) : 0) + (sb.age <= 3 ? 15 : 5) + (dTrend !== (up ? "giảm" : "tăng") ? 15 : 0),
      traits: [`trước đó ${pk} sau ${up ? "thấp" : "cao"} hơn ${pk} trước (xu hướng ${up ? "giảm" : "tăng"}), tạo ${up ? "đáy" : "đỉnh"} ${px(sb.ext.price)}`, `giá bật ${up ? "lên" : "xuống"} ${px(level)}, lùi lại và tạo ${up ? "đáy cao hơn" : "đỉnh thấp hơn"} ${px(sb.low2)} (thử ${up ? "đáy" : "đỉnh"} thành công)`, `nến 4h đã đóng ${up ? "trên" : "dưới"} ${pk} ${px(level)} cách đây ${sb.age} nến${has(sb.volRatio) ? `, khối lượng gấp ${vn(sb.volRatio)} lần trung bình` : ""}`, `khung ngày ${dTrend}`],
      state: d <= ENTRY_ABOVE_ATR && d >= -ENTRY_BELOW_ATR ? "vao" : "cho", wait: d > ENTRY_ABOVE_ATR ? `giá đã chạy cách mốc vừa phá ${vn(d)} lần ATR: chỉ vào nếu giá quay lại vùng ${px(entry[0])} – ${px(entry[1])}, không đuổi` : `giá đang lùi lại qua mốc vừa phá (${vn(-d)} lần ATR): chờ nến 4h đóng để biết cú phá có giữ được không`,
      entry, sl, slRef: sb.low2, slBasis: `ngay ${up ? "dưới đáy cao hơn" : "trên đỉnh thấp hơn"} ${px(sb.low2)}: giá về lại mức này thì cấu trúc ${dir} mới bị hỏng`,
      tp1: t1, tp1Basis: `ngay trước ${pk} cũ ${px(olds[0] ?? 0)}`, tp2: t2, tp2Basis: o2 !== undefined ? `ngay trước ${pk} cũ kế tiếp ${px(o2)}` : `chỉ khi giá qua ${pk} cũ ${px(olds[0] ?? 0)}; phía sau không còn mốc cũ nào gần nên đây chỉ là mốc ước lượng, không phải mục tiêu của sách`,
      brk: { price: level - sign * FAIL_ATR * atr, vi: `nến 4h đóng ${up ? "dưới" : "trên"} ${px(level - sign * FAIL_ATR * atr)} (quay lại qua mốc vừa phá quá ${String(FAIL_ATR).replace(".", ",")} lần ATR): phá giả, thoát` } });
  }
    return null;
  })();

  // ---------- 3. XU HƯỚNG ----------
  // Thuộc nhóm KHÔNG có nghĩa là vào lệnh. Vào lệnh khi giá ĐIỀU CHỈNH về vùng giá trị (Elder: giữa hai đường trung bình): trong 3 nến gần nhất có nến
  // chạm EMA20 + 0,25 lần ATR, nến vừa đóng quay lại theo xu hướng, RSI chưa quá mua (dưới 65), giá chưa cách EMA20 quá 1 lần ATR.
  // SL: ngay dưới đáy của nhịp điều chỉnh (đáy 6 nến), tối thiểu 1, tối đa 3 lần ATR. TP1: đỉnh gần nhất của xu hướng (đỉnh 30 nến); TP2: mở rộng 1,618 lần nhịp vừa rồi.
  // Đang được giữ ở nhóm xu hướng: chỉ cần ADX từ ADX_RANGE và giá đóng nến chưa qua EMA50 (không đòi giá trên EMA20, không đòi EMA20 còn dốc).
  const mTrend = (() => {
  const heldDir = hold && hold.group === "xu_huong" ? hold.dir : null;
  const hs = heldDir === "tăng" ? 1 : -1;
  // Ở lại: ADX từ ADX_RANGE, EMA20 còn đúng phía EMA50, và giá ĐÓNG chưa qua EMA50 quá FAIL_ATR lần ATR (một nến chạm nhẹ qua EMA50 không làm mất nhóm).
  const stillTrend = heldDir && has(a) && a >= ADX_RANGE && hs * (f.ema20 - f.ema50) > 0 && hs * (f.last - f.ema50) > -FAIL_ATR * atr;
  // Vào nhóm (Wilder): ADX từ 25 CHỈ cho biết có xu hướng; CHIỀU lấy từ +DI/−DI và phải khớp với thứ tự giá, EMA20, EMA50.
  // ADX không được đang đi xuống (Murphy, Elder: ADX quay xuống là xu hướng đang yếu đi, thị trường chuyển sang đi ngang).
  const diDir = dm ? (dm.pdi > dm.mdi ? "tăng" : dm.mdi > dm.pdi ? "giảm" : null) : null;
  const adxUp = dm && has(dm.adxPrev) ? a >= dm.adxPrev - 1 : true;
  const tDir = stillTrend ? heldDir : has(a) && a >= ADX_TREND && (f.trend === "tăng" || f.trend === "giảm") && diDir === f.trend && adxUp ? f.trend : null;
  // Khung lớn quyết định (Elder, Murphy): VÀO nhóm chỉ khi khung ngày CÙNG chiều; đã ở trong nhóm thì ở lại chừng nào khung ngày chưa quay ngược.
  // (Bản đầu chỉ đòi khung ngày "không ngược": thử bằng bước ngẫu nhiên thuần thì 45% số chuỗi vẫn bị gọi là xu hướng.)
  if (tDir && !(heldRange && zone) && (stillTrend ? dTrend !== (tDir === "tăng" ? "giảm" : "tăng") : dTrend === tDir)) {
    const up = tDir === "tăng", sign = up ? 1 : -1, dir = tDir;
    const ema20Prev = ema(k4h.slice(0, -5).map(C), 20), sloped = stillTrend || (has(ema20Prev) && sign * (f.ema20 - ema20Prev) > 0);
    if (sloped) {
      // Dow: đỉnh đáy xoay cao dần (xu hướng tăng) trong 60 nến gần nhất
      const seg = k4h.slice(-60), ph = pivots(seg, true, 3), pl = pivots(seg, false, 3);
      const stairs = ph.length >= 2 && pl.length >= 2 && sign * (ph[ph.length - 1].p - ph[ph.length - 2].p) > 0 && sign * (pl[pl.length - 1].p - pl[pl.length - 2].p) > 0;
      const recent = k4h.slice(-PULL_BARS), touched = recent.some((k) => (up ? L(k) <= f.ema20 + PULL_TOUCH_ATR * atr : H(k) >= f.ema20 - PULL_TOUCH_ATR * atr));
      const turned = up ? C(last) > O(last) : C(last) < O(last);
      const rsiOk = !has(rsi) || (up ? rsi < RSI_MAX_LONG : rsi > 100 - RSI_MAX_LONG);
      const dist = (sign * (p0 - f.ema20)) / atr;
      const pullRows = k4h.slice(-PULL_LOW_BARS), pullExt = up ? Math.min(...pullRows.map(L)) : Math.max(...pullRows.map(H));
      const legRows = k4h.slice(-TREND_HIGH_BARS), peak = up ? Math.max(...legRows.map(H)) : Math.min(...legRows.map(L));
      const leg = sign * (peak - pullExt);
      // SL TỰA VÀO MỐC CỐ ĐỊNH, không trôi theo giá hiện tại (rà soát bước 2: bản trước đặt "giá hiện tại − 1 lần ATR" nên mỗi lượt quét ra một SL khác):
      // lấy mốc XA hơn trong hai mốc: ngay dưới đáy của nhịp điều chỉnh (đáy 6 nến, đệm 0,25 lần ATR), hoặc dưới EMA20 một lần ATR.
      const slA = pullExt - sign * 0.25 * atr, slB = f.ema20 - sign * TREND_SL_MIN_ATR * atr, usePull = sign * (slA - slB) <= 0, sl = usePull ? slA : slB;
      // Vùng vào lệnh: QUANH EMA20, từ dưới EMA20 0,25 lần ATR (không thấp hơn EMA50, và luôn cách SL ít nhất 0,5 lần ATR) tới trên EMA20 1 lần ATR
      const zoneLo = up ? Math.max(f.ema50, f.ema20 - PULL_TOUCH_ATR * atr, sl + 0.5 * atr) : Math.min(f.ema50, f.ema20 + PULL_TOUCH_ATR * atr, sl - 0.5 * atr), zoneHi = f.ema20 + sign * 1 * atr;
      const entry = up ? [zoneLo, zoneHi] : [zoneHi, zoneLo];
      const waits = [];
      if (!touched) waits.push(`giá chưa điều chỉnh về quanh EMA20 khung 4h (${px(f.ema20)})`);
      if (!turned) waits.push(`nến 4h vừa đóng chưa quay lại theo xu hướng (cần một nến ${up ? "tăng" : "giảm"})`);
      if (!rsiOk) waits.push(`RSI khung 4h ${vn(rsi)} đang ${up ? "quá mua" : "quá bán"} (mốc ${up ? RSI_MAX_LONG : 100 - RSI_MAX_LONG})`);
      if (dist > 1) waits.push(`giá cách EMA20 ${vn(dist)} lần ATR: vào lúc này là đuổi giá`);
      if (!(leg > 0)) waits.push("chưa có nhịp điều chỉnh rõ để đo mục tiêu");
      const ex = up ? "đáy" : "đỉnh", pe = up ? "đỉnh" : "đáy";
      // TP1: ngay trước đỉnh gần nhất của xu hướng (đệm 0,35 lần ATR như các nhóm khác). TP2: đỉnh đó cộng 0,618 lần độ sâu của nhịp điều chỉnh
      // (mở rộng Fibonacci 1,618 đo trên nhịp điều chỉnh): mốc mở rộng thường dùng, không phải mục tiêu bắt buộc trong sách.
      return pack({ group: "xu_huong", dir, price: p0, atr, ctx, slCapAtr: SL_CAP_ATR, feat: { ...feat, ema20: f.ema20, ema50: f.ema50, distAtr: Number(dist.toFixed(2)), peak, pullExt, stairs },
        clarity: 25 + Math.min(35, (a - ADX_TREND) * 2.5) + (dTrend === dir ? 15 : 0) + (stairs ? 15 : 0) + (f.ema200 !== null && sign * (p0 - f.ema200) > 0 ? 10 : 0),
        traits: [`ADX khung 4h ${vn(a)} (vào nhóm từ ${ADX_TREND}, ở lại từ ${ADX_RANGE}), ${up ? "+DI" : "−DI"} ${vn(up ? dm.pdi : dm.mdi)} so với ${up ? "−DI" : "+DI"} ${vn(up ? dm.mdi : dm.pdi)}`, sign * (p0 - f.ema20) > 0 ? `giá ${up ? "trên" : "dưới"} EMA20 ${up ? "trên" : "dưới"} EMA50 khung 4h` : `giá đang điều chỉnh về giữa EMA20 và EMA50 khung 4h (EMA20 vẫn ${up ? "trên" : "dưới"} EMA50)`, stairs ? `đỉnh và đáy xoay đang ${up ? "cao" : "thấp"} dần` : `đỉnh đáy xoay chưa ${up ? "cao" : "thấp"} dần rõ`, `khung ngày ${dTrend}`],
        state: waits.length ? "cho" : "vao", wait: waits.join("; "),
        entry, sl, slRef: usePull ? pullExt : f.ema20, slBasis: usePull ? `ngay ${up ? "dưới" : "trên"} ${ex} của nhịp điều chỉnh ${px(pullExt)} (${ex} ${PULL_LOW_BARS} nến gần nhất)` : `${up ? "dưới" : "trên"} EMA20 khung 4h (${px(f.ema20)}) ${TREND_SL_MIN_ATR} lần ATR (${ex} của nhịp điều chỉnh ${px(pullExt)} nằm quá sát nên không dùng làm mốc)`,
        tp1: peak - sign * TP_GAP_ATR * atr, tp1Basis: `ngay trước ${pe} gần nhất của xu hướng ${px(peak)} (${pe} ${TREND_HIGH_BARS} nến)`, tp2: peak + sign * (FIB_EXT - 1) * leg, tp2Basis: `${pe} ${px(peak)} cộng ${String(Number((FIB_EXT - 1).toFixed(3))).replace(".", ",")} lần độ sâu nhịp điều chỉnh (mở rộng Fibonacci ${String(FIB_EXT).replace(".", ",")}): mốc mở rộng thường dùng, chỉ tính khi giá qua ${pe} cũ`,
        brk: { price: f.ema50 - sign * FAIL_ATR * atr, vi: `nến 4h đóng ${up ? "dưới" : "trên"} ${px(f.ema50 - sign * FAIL_ATR * atr)} (qua EMA50 khung 4h quá ${String(FAIL_ATR).replace(".", ",")} lần ATR), hoặc ADX xuống dưới ${ADX_RANGE}, hoặc khung ngày quay ${up ? "giảm" : "tăng"}: xu hướng hết hiệu lực, thoát` } });
    }
  }
    return null;
  })();

  // ---------- 4. VÙNG GIÁ (chỉ coin lớn) ----------
  // Vào lệnh: long khi giá ở 25% dưới của vùng và nến vừa đóng là nến tăng (bị từ chối ở đáy vùng); short đối xứng ở 25% trên.
  // SL: ngoài biên vùng 1 lần ATR. TP1: giữa vùng; TP2: ngay trước biên đối diện.
  const mRange = (() => {
  if (zone) {
      const { top, bot, height, nT, nB, heldBars } = zone;
        // coin nhỏ đang đi ngang: không lập kịch bản, nhưng vẫn ghi nhận là đang ở trong vùng (inRange) để không bị xếp nhầm sang nhóm xu hướng ở nến sau
        if (!large) return none("đang đi ngang trong vùng giá, nhưng nhóm vùng giá chỉ áp dụng cho coin lớn", { ...feat, inRange: true, top, bottom: bot, touchesTop: nT, touchesBottom: nB, heldBars });
        const pos = (p0 - bot) / height, up = pos <= 0.5, sign = up ? 1 : -1, dir = up ? "tăng" : "giảm";
        const edge = up ? bot : top, far = up ? top : bot, turned = up ? C(last) > O(last) : C(last) < O(last);
        // Vùng vào lệnh chỉ gồm những mức giá mà R:R tới giữa vùng (TP1) còn từ 1: cách biên không quá 25% chiều cao trừ nửa khoảng cắt lỗ.
        // (Rà soát bước 2: bản trước công bố vùng vào rộng cả 25% chiều cao, mà phần lớn vùng đó không bao giờ đạt R:R.)
        const reach = RANGE_EDGE * height - 0.5 * SL_ATR * atr;
        const entry = up ? [bot - ENTRY_BELOW_ATR * atr, bot + reach] : [top - reach, top + ENTRY_BELOW_ATR * atr];
        const atEdge = p0 >= entry[0] && p0 <= entry[1];
        const waits = [];
        if (!atEdge) waits.push(`giá đang ở ${vn(pos * 100, 0)}% chiều cao vùng: chờ giá về sát ${up ? "đáy" : "đỉnh"} vùng (${px(entry[0])} – ${px(entry[1])})`);
        else if (!turned) waits.push(`giá đã về sát ${up ? "đáy" : "đỉnh"} vùng nhưng nến 4h vừa đóng chưa quay đầu (cần một nến ${up ? "tăng" : "giảm"})`);
        return pack({ group: "vung_gia", dir, price: p0, atr, feat: { ...feat, top, bottom: bot, heightAtr: Number((height / atr).toFixed(1)), heightPct: Number(((height / p0) * 100).toFixed(1)), pos: Number(pos.toFixed(2)), touchesTop: nT, touchesBottom: nB, heldBars },
          clarity: 30 + Math.max(0, Math.min(30, (RANGE_ADX_IN - a) * 3)) + Math.min(30, (nT + nB - 4) * 10) + (f.trend === "đi ngang" ? 10 : 0) - (heldBars > 0 ? Math.min(20, Math.round(heldBars / 3)) : 0),
          traits: [`ADX khung 4h ${vn(a)} (vào nhóm khi dưới ${RANGE_ADX_IN}, ở lại khi dưới ${RANGE_ADX_OUT}), EMA50 gần như nằm ngang`,
            heldBars > 0 ? `vùng ${px(bot)} – ${px(top)} (cao ${vn((height / p0) * 100)}%, ${vn(height / atr)} lần ATR) được xác lập ${heldBars} nến trước và đang được GIỮ vì giá chưa đóng nến ra ngoài; lúc xác lập đỉnh vùng được chạm ${nT} lần, đáy vùng ${nB} lần`
              : `vùng ${px(bot)} – ${px(top)} (cao ${vn((height / p0) * 100)}%, ${vn(height / atr)} lần ATR), đỉnh vùng được chạm ${nT} lần, đáy vùng ${nB} lần (xen kẽ) trong ${RANGE_BARS} nến`,
            `giá đang ở ${vn(pos * 100, 0)}% chiều cao vùng`],
          state: waits.length ? "cho" : "vao", wait: waits.join("; "),
          entry, sl: edge - sign * SL_ATR * atr, slRef: edge, slBasis: `ngoài ${up ? "đáy" : "đỉnh"} vùng ${px(edge)} ${SL_ATR} lần ATR`,
          tp1: (top + bot) / 2, tp1Basis: `giữa vùng ${px((top + bot) / 2)}`, tp2: far - sign * TP_GAP_ATR * atr, tp2Basis: `ngay trước ${up ? "đỉnh" : "đáy"} vùng ${px(far)}`,
          brk: { price: edge - sign * FAIL_ATR * atr, vi: `nến 4h đóng ngoài vùng (${up ? "dưới" : "trên"} ${px(edge - sign * FAIL_ATR * atr)}; phía còn lại: ${up ? "trên" : "dưới"} ${px(far + sign * FAIL_ATR * atr)}), hoặc ADX lên từ ${RANGE_ADX_OUT}: vùng giá hết hiệu lực, thoát` } });
  }
    return null;
  })();
  // MỘT COIN CÓ THỂ KHỚP NHIỀU NHÓM (chủ dự án 12/11/2026: "có thể 1 coin thuộc nhiều nhóm… các kỹ thuật có thể chống đối hoặc đối ngược nhau").
  // Cả bốn bộ dò đều được chạy. `group` là nhóm CHÍNH theo thứ tự ưu tiên cũ (phá vỡ, đảo chiều, xu hướng, vùng giá); `matches` liệt kê MỌI nhóm khớp;
  // `conflicts` liệt kê các chỗ ngược nhau kèm nguyên tắc của sách cho từng chỗ. Phá vỡ NGƯỢC khung ngày vẫn làm nhóm chính thành "không rõ" (cảnh báo).
  const real = [mBreak, mRev, mTrend, mRange].filter((m) => m && m.group !== "khong_ro");
  const primary = mBreak && mBreak.group === "khong_ro" ? mBreak : real[0] || (mRange && mRange.features && mRange.features.inRange ? mRange : none(has(a) ? `không khớp nhóm nào (ADX khung 4h ${vn(a)}, khung 4h ${f.trend}, khung ngày ${dTrend})` : "không tính được ADX", feat));
  primary.matches = real.map((m) => ({ group: m.group, label: m.label, dir: m.dir, clarity: m.clarity, state: m.state, wait: m.wait, traits: m.traits, setup: m.setup, break: m.break, primary: m === primary }));
  primary.conflicts = conflictsOf({ real, primary, dTrend, rsi, ctx, dm, large });
  // heavy: có mâu thuẫn mức "nặng". Bước 1 và 2 KHÔNG tự chặn (thử 12 tháng: nhóm có mâu thuẫn nặng không kém hơn rõ rệt), nhưng nơi đăng bài
  // không được tự đăng kịch bản có heavy = true: phải qua AI thẩm định và bài phải nêu mâu thuẫn.
  primary.heavy = primary.conflicts.some((c) => c.level === "nang");
  return primary;
}

/**
 * XẾP NHÓM CÓ GIỮ NHÓM: xét lại HYST nến 4h gần nhất theo thứ tự thời gian; ở mỗi nến, coin đang ở nhóm nào thì được xét bằng điều kiện Ở LẠI của nhóm đó.
 * Kết quả chỉ phụ thuộc vào bộ nến đưa vào (không cần nhớ gì giữa các lượt), nên n8n và bot ra cùng nhóm. ĐÂY là hàm n8n và bot gọi.
 * Cần ít nhất WINDOW + HYST nến 4h đã đóng để mọi bước đều dùng đủ WINDOW nến; ít hơn vẫn chạy nhưng các bước đầu dùng ít nến hơn.
 * @returns như classify(), thêm `held`: true khi coin được giữ ở nhóm nhờ điều kiện ở lại (điều kiện vào nhóm lúc này không còn đủ).
 */
export function classifySticky({ k4h, k1d, price, large = true, btc4h = null, hyst = HYST } = {}) {
  if (!Array.isArray(k4h) || k4h.length < 120) return classify({ k4h, k1d, price, large, btc4h });
  const N = k4h.length, days = Array.isArray(k1d) ? k1d : [];
  let cur = null, out = null;
  for (let j = Math.max(119, N - 1 - hyst); j < N; j++) {
    const t = Number(k4h[j][6]), isLast = j === N - 1;
    const args = { k4h: k4h.slice(0, j + 1), k1d: days.filter((k) => Number(k[6]) <= t), price: isLast ? price : undefined, large, btc4h };
    out = classify({ ...args, hold: cur });
    if (isLast) { const fresh = classify(args); out.held = out.group !== "khong_ro" && (fresh.group !== out.group || fresh.dir !== out.dir); out.holdIn = cur; }
    cur = holdOf(out);
  }
  return out;
}
/** Trạng thái GIỮ NHÓM mang sang nến sau, rút từ một kết quả classify(): chỉ nhóm xu hướng và vùng giá (kể cả coin nhỏ đang đi ngang) mới được giữ. */
export function holdOf(out) {
  const ft = out?.features || {};
  return out?.group === "xu_huong" ? { group: "xu_huong", dir: out.dir } : out?.group === "vung_gia" || ft.inRange ? { group: "vung_gia", dir: null, top: ft.top, bot: ft.bottom, nT: ft.touchesTop, nB: ft.touchesBottom, bars: ft.heldBars || 0 } : null;
}
/**
 * XẾP NHÓM CÓ TRÍ NHỚ, cho nơi quét lặp lại nhiều lần (n8n quét mỗi 15 phút). classifySticky xét lại 31 nến cho mỗi coin ở mỗi lượt: đúng nhưng nặng
 * (trên n8n, mã chạy chậm hơn trên máy khoảng 15 lần; lượt chạy thật 13:15 ngày 12/11/2026 của bản xét lại toàn bộ đã lỗi sau 63 giây).
 * Ở đây mỗi coin chỉ cần nhớ `mem = { t, before }`: t = giờ đóng của nến 4h đã đóng cuối cùng ở lượt trước, before = trạng thái giữ nhóm TRƯỚC nến đó.
 *   - cùng nến với lượt trước: xét đúng MỘT lần với `before`;
 *   - vừa có một nến mới đóng: xét nến cũ bằng giá ĐÓNG của nó để biết trạng thái giữ nhóm sau nến ấy, rồi xét nến mới;
 *   - chưa có trí nhớ, hoặc cách quá một nến: xét lại như classifySticky.
 * Kết quả giống classifySticky miễn là trí nhớ được nối liên tục (kiểm thử so hai cách trên dữ liệu thật). @returns {{out, mem}}
 */
export function classifyStep({ k4h, k1d, price, large = true, btc4h = null, mem = null } = {}) {
  const N = Array.isArray(k4h) ? k4h.length : 0;
  if (N < 121) { const out = classifySticky({ k4h, k1d, price, large, btc4h }); return { out, mem: null, path: "ngan" }; }
  const tLast = Number(k4h[N - 1][6]), tPrev = Number(k4h[N - 2][6]), days = Array.isArray(k1d) ? k1d : [];
  let hold, path;
  if (mem && mem.t === tLast) { hold = mem.before || null; path = "cung_nen"; }
  else if (mem && mem.t === tPrev) { hold = holdOf(classify({ k4h: k4h.slice(0, N - 1), k1d: days.filter((k) => Number(k[6]) <= tPrev), large, btc4h, hold: mem.before || null })); path = "nen_moi"; }
  else { const out = classifySticky({ k4h, k1d, price, large, btc4h }); return { out, mem: { t: tLast, before: out.holdIn || null }, path: "xet_lai" }; }
  const args = { k4h, k1d: days.filter((k) => Number(k[6]) <= tLast), price, large, btc4h };
  const out = classify({ ...args, hold }), fresh = classify(args);
  out.held = out.group !== "khong_ro" && (fresh.group !== out.group || fresh.dir !== out.dir); out.holdIn = hold;
  return { out, mem: { t: tLast, before: hold }, path };
}

/**
 * KIỂM TRA một kết quả phân nhóm: các mức giá phải đúng thứ tự và đúng với câu chữ. @returns {string[]} danh sách lỗi (rỗng = đạt)
 */
export function groupIssues(g) {
  if (!g || g.group === "khong_ro") return [];
  const s = g.setup, out = [];
  if (!s) return g.state === "vao" ? ['trạng thái "vào" nhưng thiếu kịch bản'] : g.wait ? [] : ['thuộc nhóm, chưa có kịch bản, nhưng không nói vì sao'];
  const up = g.dir === "tăng", sign = up ? 1 : -1;
  const nums = [s.entry?.[0], s.entry?.[1], s.ref, s.sl, s.tp1, s.tp2, g.price, g.atr];
  if (!nums.every((v) => has(v) && v > 0)) return ["có mức giá không hợp lệ"];
  if (!(s.entry[0] < s.entry[1])) out.push("vùng vào lệnh viết ngược hoặc rỗng");
  if (!(s.ref >= s.entry[0] - 1e-9 && s.ref <= s.entry[1] + 1e-9)) out.push("giá tham chiếu nằm ngoài vùng vào lệnh");
  if (up ? s.sl >= s.entry[0] - 0.2 * g.atr : s.sl <= s.entry[1] + 0.2 * g.atr) out.push("SL nằm trong hoặc sát vùng vào lệnh (cách mép vùng dưới 0,2 lần ATR)");
  // Thứ tự các mức phải đúng ở MỌI trạng thái (bản trước chỉ kiểm khi "vào", nên kịch bản "chờ" in ra số vô nghĩa mà không bị bắt)
  const R = sign * (s.ref - s.sl);
  if (!(R > 0)) out.push("SL nằm sai phía so với điểm vào");
  if (!(sign * (s.tp1 - s.ref) > 0)) out.push("TP1 nằm sai phía so với điểm vào");
  if (!(sign * (s.tp2 - s.tp1) > 0)) out.push("TP2 không xa hơn TP1");
  if (!(sign * (g.price - s.sl) > 0)) out.push("giá hiện tại đã qua mức cắt lỗ mà vẫn in kịch bản");
  if (!(sign * (s.tp1 - g.price) > 0)) out.push("giá hiện tại đã qua TP1 mà vẫn in kịch bản");
  if (R > 0) {
    if (Math.abs(s.rr1 - (sign * (s.tp1 - s.ref)) / R) > 0.011) out.push("R:R tới TP1 không khớp với các mức");
    if (Math.abs(s.rr2 - (sign * (s.tp2 - s.ref)) / R) > 0.011) out.push("R:R tới TP2 không khớp với các mức");
    if (Math.abs(s.riskPct - (R / s.ref) * 100) > 0.011) out.push("% rủi ro không khớp với các mức");
    if (Math.abs(s.slAtr - R / g.atr) > 0.011) out.push("khoảng cắt lỗ theo ATR không khớp với các mức");
  }
  // chữ "ngay" chỉ được dùng khi mức cắt lỗ cách mốc được gọi tên không quá 0,3 lần ATR
  if (/^ngay /.test(s.slBasis || "") && has(s.slRef) && Math.abs(s.sl - s.slRef) > 0.3 * g.atr + 1e-9) out.push('câu giải thích SL ghi "ngay" nhưng SL cách mốc quá 0,3 lần ATR');
  if (has(s.slRef) && !(sign * (s.slRef - s.sl) > 0)) out.push("SL không nằm SAU mốc được gọi tên");
  if (g.state === "vao") {
    if (!(g.price >= s.entry[0] - 1e-9 && g.price <= s.entry[1] + 1e-9)) out.push('trạng thái "vào" nhưng giá ngoài vùng vào lệnh');
    if (Math.abs(s.ref - g.price) > 1e-9) out.push('trạng thái "vào" nhưng giá tham chiếu khác giá hiện tại');
    if (!(s.rr1 >= MIN_RR[g.group])) out.push("R:R tới TP1 dưới mức tối thiểu của nhóm");
    if (!(s.slAtr >= 0.5)) out.push("SL cách điểm vào dưới 0,5 lần ATR");
    if ((g.group === "xu_huong" || g.group === "dao_chieu") && s.slAtr > SL_CAP_ATR + 0.01) out.push(`SL cách điểm vào quá ${SL_CAP_ATR} lần ATR`);
    if (has(s.exit) && !(sign * (s.ref - s.exit) > 0)) out.push("mức rời nhóm nằm sai phía so với điểm vào");
  }
  if (g.state === "cho" && !g.wait) out.push('trạng thái "chờ" nhưng không nói chờ gì');
  if (!(g.traits?.length >= 2)) out.push("thiếu đặc điểm nhận biết nhóm");
  if (!g.break?.vi) out.push("thiếu điều kiện phá vỡ nhóm");
  return out;
}
