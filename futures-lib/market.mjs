// Lấy dữ liệu thị trường từ API công khai.
// Dùng data-api.binance.vision (mirror dữ liệu công khai của Binance) vì
// máy chủ GitHub Actions đặt ở Mỹ, api.binance.com sẽ trả lỗi 451.

const SPOT = "https://data-api.binance.vision/api/v3";
// www.binance.com phục vụ cùng đường dẫn /fapi và không chặn máy chủ GitHub (fapi.binance.com thì bị chặn 451 từ Mỹ).
const FUTURES = "https://www.binance.com";
/** Nơi lấy nến, bảng giá và sổ lệnh của một coin: cặp spot, hoặc hợp đồng tương lai USDT-M khi coin không có cặp spot trên Binance. */
export const FAPI = `${FUTURES}/fapi/v1`;
export const marketBase = (venue) => (venue === "futures" ? FAPI : SPOT);
export const venueName = (venue) => (venue === "futures" ? "Binance Futures" : "Binance spot");
const FNG = "https://api.alternative.me/fng/?limit=1";

const STABLE_OR_JUNK = new Set([
  "USDC", "FDUSD", "TUSD", "USDP", "DAI", "BUSD", "EUR", "EURI", "AEUR",
  "USDE", "XUSD", "USD1", "PAXG", "WBTC", "WBETH", "BFUSD", "RLUSD",
]);

export async function getJson(url, timeoutMs = 15000) {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
  return res.json();
}

export function baseAsset(symbol) {
  return symbol.endsWith("USDT") ? symbol.slice(0, -4) : symbol;
}

/** Lọc cặp USDT hợp lệ, bỏ stablecoin và token đòn bẩy (UP/DOWN/BULL/BEAR). */
export function filterTickers(tickers, minQuoteVolume = 20_000_000) {
  return tickers
    .filter((t) => t.symbol.endsWith("USDT"))
    .filter((t) => {
      const b = baseAsset(t.symbol);
      return !STABLE_OR_JUNK.has(b) && !/(UP|DOWN|BULL|BEAR)$/.test(b);
    })
    .map((t) => ({
      symbol: t.symbol,
      coin: baseAsset(t.symbol),
      price: Number(t.lastPrice),
      changePct: Number(t.priceChangePercent),
      quoteVolume: Number(t.quoteVolume),
      high: Number(t.highPrice),
      low: Number(t.lowPrice),
    }))
    .filter((t) => t.quoteVolume >= minQuoteVolume && t.price > 0);
}

export function ema(values, period) {
  if (values.length < period) return null;
  const k = 2 / (period + 1);
  let e = values.slice(0, period).reduce((a, b) => a + b, 0) / period;
  for (let i = period; i < values.length; i++) e = values[i] * k + e * (1 - k);
  return e;
}

export function rsi(closes, period = 14) {
  if (closes.length <= period) return null;
  let gain = 0, loss = 0;
  for (let i = 1; i <= period; i++) {
    const d = closes[i] - closes[i - 1];
    if (d >= 0) gain += d; else loss -= d;
  }
  gain /= period; loss /= period;
  for (let i = period + 1; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1];
    gain = (gain * (period - 1) + Math.max(d, 0)) / period;
    loss = (loss * (period - 1) + Math.max(-d, 0)) / period;
  }
  if (loss === 0) return 100;
  return 100 - 100 / (1 + gain / loss);
}

/** Tính chỉ báo từ nến 4h: RSI, EMA20/50, vùng hỗ trợ/kháng cự gần, khối lượng bất thường. */
export function analyzeKlines(klines) {
  const closes = klines.map((k) => Number(k[4]));
  const highs = klines.map((k) => Number(k[2]));
  const lows = klines.map((k) => Number(k[3]));
  const vols = klines.map((k) => Number(k[7])); // quote volume
  const last = closes.at(-1);
  const recentN = Math.min(30, klines.length);
  const lastVol = vols.at(-1);
  const avgVol = vols.slice(-21, -1).reduce((a, b) => a + b, 0) / Math.max(1, Math.min(20, vols.length - 1));
  const e20 = ema(closes, 20);
  const e50 = ema(closes, 50);
  return {
    last,
    rsi4h: round(rsi(closes), 1),
    ema20: e20 && round(e20, sig(last)),
    ema50: e50 && round(e50, sig(last)),
    trend: e20 && e50 ? (last > e20 && e20 > e50 ? "tăng" : last < e20 && e20 < e50 ? "giảm" : "đi ngang") : "không rõ",
    support: round(Math.min(...lows.slice(-recentN)), sig(last)),
    resistance: round(Math.max(...highs.slice(-recentN)), sig(last)),
    volumeSpike: avgVol > 0 ? round(lastVol / avgVol, 2) : null,
    change7dPct: closes.length > 42 ? round((last / closes.at(-43) - 1) * 100, 2) : null,
    closes: closes.slice(-60), // dùng để vẽ biểu đồ, không gửi cho AI
    chart: chartData(klines), // nến + EMA cho ảnh biểu đồ kiểu Binance, không gửi cho AI
  };
}

/** EMA theo từng nến (khởi đầu bằng SMA); phần tử trước period-1 là null. */
function emaLine(values, period) {
  const out = new Array(values.length).fill(null);
  if (values.length < period) return out;
  const k = 2 / (period + 1);
  let e = values.slice(0, period).reduce((a, b) => a + b, 0) / period;
  out[period - 1] = e;
  for (let i = period; i < values.length; i++) { e = values[i] * k + e * (1 - k); out[i] = e; }
  return out;
}

/**
 * Dữ liệu vẽ biểu đồ nến: `show` nến gần nhất [openTime, open, high, low, close, quoteVolume] và hai đường EMA20/EMA50.
 * EMA tính trên TOÀN BỘ nến đã tải rồi mới cắt, để đường trên ảnh khớp với biểu đồ Binance.
 */
export function chartData(klines, { show = 60, interval = "4h" } = {}) {
  const rows = (klines || []).map((k) => [Number(k[0]), Number(k[1]), Number(k[2]), Number(k[3]), Number(k[4]), Number(k[7])])
    .filter((r) => r.slice(1, 5).every((v) => Number.isFinite(v) && v > 0) && r[2] >= r[3]);
  if (rows.length < 8) return null;
  const closes = rows.map((r) => r[4]);
  return { interval, candles: rows.slice(-show), ema20: emaLine(closes, 20).slice(-show), ema50: emaLine(closes, 50).slice(-show) };
}

function sig(price) {
  if (price >= 1000) return 0;
  if (price >= 10) return 2;
  if (price >= 1) return 3;
  if (price >= 0.01) return 5;
  return 8;
}

export function round(v, d = 2) {
  if (v === null || v === undefined || Number.isNaN(v)) return null;
  const f = 10 ** d;
  return Math.round(v * f) / f;
}

async function futuresExtras(symbol) {
  // Funding rate + tỉ lệ long/short của top trader. Nếu bị chặn (451/403) thì trả null.
  try {
    const [prem, ls] = await Promise.all([
      getJson(`${FUTURES}/fapi/v1/premiumIndex?symbol=${symbol}`, 8000),
      getJson(`${FUTURES}/futures/data/topLongShortPositionRatio?symbol=${symbol}&period=4h&limit=1`, 8000),
    ]);
    return {
      fundingRatePct: round(Number(prem.lastFundingRate) * 100, 4),
      topTraderLongShortRatio: ls?.[0] ? round(Number(ls[0].longShortRatio), 2) : null,
    };
  } catch {
    return null;
  }
}

async function fearGreed() {
  try {
    const j = await getJson(FNG, 8000);
    const d = j?.data?.[0];
    const vi = { "Extreme Fear": "Cực kỳ sợ hãi", Fear: "Sợ hãi", Neutral: "Trung lập", Greed: "Tham lam", "Extreme Greed": "Cực kỳ tham lam" };
    return d ? { value: Number(d.value), label: vi[d.value_classification] || d.value_classification } : null;
  } catch {
    return null;
  }
}

/** Chuẩn hoá mã coin người dùng nhập: " $sol " / "SOLUSDT" -> "SOL". Ký tự lạ -> lỗi. */
export function normalizeCoin(input) {
  const c = String(input || "").trim().toUpperCase().replace(/^\$/, "").replace(/USDT$/, "");
  if (!/^[A-Z0-9]{2,15}$/.test(c)) throw new Error(`Mã coin không hợp lệ: "${input}". Nhập dạng SOL, $SOL hoặc SOLUSDT.`);
  return c;
}

/**
 * Lấy ticker 24h của một coin người dùng chọn (cặp <COIN>USDT), không áp ngưỡng khối lượng.
 * Không có cặp trên Binance -> lỗi rõ ràng.
 */
export async function tickerFor(coin) {
  const symbol = `${normalizeCoin(coin)}USDT`;
  let raw = null, spotErr = "";
  try { raw = await getJson(`${SPOT}/ticker/24hr?symbol=${symbol}`); } catch (e) { spotErr = e.message; }
  const [t] = filterTickers(raw && raw.symbol === symbol ? [raw] : [], 0);
  if (t) return t;
  // Không có cặp spot: thử hợp đồng tương lai USDT-M của Binance (coin chỉ niêm yết futures). Bảng giá futures có cùng các trường.
  let fut = null;
  try { fut = await getJson(`${FAPI}/ticker/24hr?symbol=${symbol}`, 8000); } catch { /* không có hoặc bị chặn */ }
  const [f] = filterTickers(fut && fut.symbol === symbol ? [fut] : [], 0);
  if (f) return { ...f, venue: "futures" };
  throw new Error(`Không tìm thấy cặp ${symbol} trên Binance spot lẫn Binance Futures${spotErr ? ` (${spotErr})` : ""}.`);
}

/** Lấy chi tiết một coin: chỉ báo 4h + dữ liệu futures (nếu có). */
export async function coinDetail(ticker) {
  const klines = await getJson(`${marketBase(ticker.venue)}/klines?symbol=${ticker.symbol}&interval=4h&limit=120`);
  const [ta, fut] = await Promise.all([Promise.resolve(analyzeKlines(klines)), futuresExtras(ticker.symbol)]);
  return { ...ticker, ...ta, futures: fut };
}

/** Ảnh chụp thị trường: BTC, ETH, top khối lượng, top tăng/giảm, chỉ số sợ hãi & tham lam. */
export async function marketSnapshot() {
  const raw = await getJson(`${SPOT}/ticker/24hr`);
  const all = filterTickers(raw);
  const byVol = [...all].sort((a, b) => b.quoteVolume - a.quoteVolume);
  const gainers = [...all].sort((a, b) => b.changePct - a.changePct).slice(0, 5);
  const losers = [...all].sort((a, b) => a.changePct - b.changePct).slice(0, 5);
  const btc = all.find((t) => t.coin === "BTC");
  const eth = all.find((t) => t.coin === "ETH");
  return {
    takenAt: new Date().toISOString(),
    btc, eth,
    topVolume: byVol.slice(0, 10),
    gainers, losers,
    fearGreed: await fearGreed(),
    universe: all,
    // Nhóm rộng hơn cho bài "coin nóng": khối lượng từ 5 triệu USDT (coin đang bơm/xả thường chưa tới 20 triệu).
    hot: filterTickers(raw, 5_000_000),
  };
}
