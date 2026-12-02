// Dòng tiền trên sàn giao ngay Binance, tính từ nến và sổ lệnh. Hàm thuần, không gọi mạng.

const num = (k, i) => Number(k[i]);

/**
 * Mua/bán chủ động trong các nến đã cho.
 * takerBuyQuote (cột 10) = phần khối lượng do bên MUA khớp lệnh thị trường; phần còn lại là bán chủ động.
 * buyPct > 50 nghĩa là bên mua chủ động áp đảo. netQuote = mua chủ động - bán chủ động (USDT).
 */
export function spotFlow(klines) {
  const quote = klines.reduce((a, k) => a + num(k, 7), 0);
  const buy = klines.reduce((a, k) => a + num(k, 10), 0);
  if (!(quote > 0)) return null;
  return { quote, buyPct: (buy / quote) * 100, netQuote: buy - (quote - buy) };
}

/**
 * Cỡ lệnh trung bình (USDT/lệnh) của nến cuối so với trung bình `lookback` nến trước.
 * > 1.5 gợi ý có lệnh lớn hơn thường lệ tham gia. Thiếu dữ liệu -> null.
 */
export function tradeSizeRatio(klines, lookback = 20) {
  if (klines.length < lookback + 1) return null;
  const size = (k) => (num(k, 8) > 0 ? num(k, 7) / num(k, 8) : null);
  const prev = klines.slice(-lookback - 1, -1).map(size).filter((v) => v !== null);
  const last = size(klines.at(-1));
  if (!prev.length || last === null) return null;
  const avg = prev.reduce((a, b) => a + b, 0) / prev.length;
  return avg > 0 ? last / avg : null;
}

/**
 * Tóm tắt sổ lệnh quanh giá hiện tại.
 * bidNotional/askNotional: tổng giá trị lệnh chờ mua/bán trong ±bandPct %. bidSharePct = tỉ trọng bên mua.
 * bidWall/askWall: mức giá có lệnh chờ lớn nhất trong ±wallPct % (tường lệnh có thể bị rút bất cứ lúc nào).
 */
export function depthSummary(depth, price, { bandPct = 2, wallPct = 5 } = {}) {
  if (!depth?.bids?.length || !depth?.asks?.length || !(price > 0)) return null;
  const rows = (side) => depth[side].map(([p, q]) => ({ price: Number(p), notional: Number(p) * Number(q) }));
  const within = (r, pct) => Math.abs(r.price / price - 1) * 100 <= pct;
  const sum = (list) => list.reduce((a, r) => a + r.notional, 0);
  const wall = (list) => list.reduce((best, r) => (!best || r.notional > best.notional ? r : best), null);
  const bids = rows("bids"), asks = rows("asks");
  const bidNotional = sum(bids.filter((r) => within(r, bandPct))), askNotional = sum(asks.filter((r) => within(r, bandPct)));
  const total = bidNotional + askNotional;
  return {
    bandPct, bidNotional, askNotional,
    bidSharePct: total > 0 ? (bidNotional / total) * 100 : null,
    bidWall: wall(bids.filter((r) => within(r, wallPct))),
    askWall: wall(asks.filter((r) => within(r, wallPct))),
  };
}

/**
 * Khối lượng theo vùng giá (bản đồ nhiệt trên ảnh bài): chia khoảng giá của các nến thành `buckets` vùng bằng nhau,
 * rải khối lượng của mỗi nến đều theo biên độ thấp–cao của nó, tách phần MUA chủ động và BÁN chủ động.
 * Vùng có nhiều khối lượng là nơi nhiều người đã vào lệnh, nên thường thành vùng cản khi giá quay lại.
 * Đây là số ước lượng từ nến (không phải từng lệnh khớp), và KHÔNG phải bản đồ thanh lý.
 * @returns {null | {lo, step, hours, buy: number[], sell: number[]}}  buy[i]/sell[i]: USDT của vùng [lo + i*step, lo + (i+1)*step)
 */
export function volumeByPrice(klines, buckets = 24) {
  if (!klines?.length) return null;
  const rows = klines.map((k) => ({ high: Number(k[2]), low: Number(k[3]), quote: Number(k[7]), buy: Number(k[10]) })).filter((r) => r.high >= r.low && r.low > 0 && r.quote > 0);
  if (!rows.length) return null;
  const lo = Math.min(...rows.map((r) => r.low)), hi = Math.max(...rows.map((r) => r.high));
  if (!(hi > lo)) return null;
  const step = (hi - lo) / buckets;
  const buy = Array(buckets).fill(0), sell = Array(buckets).fill(0);
  const idx = (price) => Math.min(buckets - 1, Math.max(0, Math.floor((price - lo) / step)));
  for (const r of rows) {
    const span = r.high - r.low;
    for (let i = idx(r.low); i <= idx(r.high); i++) {
      // phần biên độ nến nằm trong vùng i (nến không có biên độ thì dồn cả vào một vùng)
      const share = span > 0 ? Math.max(0, Math.min(r.high, lo + (i + 1) * step) - Math.max(r.low, lo + i * step)) / span : i === idx(r.low) ? 1 : 0;
      buy[i] += r.buy * share; sell[i] += (r.quote - r.buy) * share;
    }
  }
  return { lo, step, hours: rows.length, buy, sell };
}

/**
 * BẢN ĐỒ LỆNH CHỜ (cho ảnh bài): giá trị lệnh chờ mua và bán trong sổ lệnh, chia theo vùng giá trong ±pct % quanh giá.
 * Đây là ẢNH CHỤP sổ lệnh lúc soạn bài (không phải lịch sử theo thời gian), và lệnh chờ có thể bị rút bất cứ lúc nào.
 * @returns {null | {lo, step, bid: number[], ask: number[], pct}}  bid[i]/ask[i]: USDT của vùng [lo + i*step, lo + (i+1)*step)
 */
export function depthMap(depth, price, { pct = 5, buckets = 40 } = {}) {
  if (!depth?.bids?.length || !depth?.asks?.length || !(price > 0)) return null;
  const lo = price * (1 - pct / 100), hi = price * (1 + pct / 100), step = (hi - lo) / buckets;
  const bid = Array(buckets).fill(0), ask = Array(buckets).fill(0);
  const put = (rows, arr) => { for (const [p, q] of rows) { const px = Number(p); if (px < lo || px >= hi) continue; arr[Math.min(buckets - 1, Math.floor((px - lo) / step))] += px * Number(q); } };
  put(depth.bids, bid); put(depth.asks, ask);
  return bid.some((v) => v > 0) || ask.some((v) => v > 0) ? { lo, step, bid, ask, pct } : null;
}

export const WALL_SHARE = 15;   // lệnh chờ quanh một mốc chiếm từ 15% tổng lệnh chờ cùng phía trong ±5%: coi là TƯỜNG LỆNH
export const WALL_MIN_USD = 20_000;
// MÉP XA CỦA TƯỜNG (bài TRX 06:01 ngày 12/11/2026: SL 0,3176 ghi là "sau tường bán 0,3175" nhưng lệnh của tường rải tới 0,3181, tức SL nằm TRONG tường).
// Tường là một DẢI lệnh quanh mốc, không phải một điểm. Mép xa = mức giá mà đi từ phía giá hiện tại ra ngoài thì đã gom đủ 90% tiền của tường.
// SL phải nằm sau mép này (trend.stopBeyond). Ngưỡng 90% CHƯA kiểm chứng.
export const WALL_EDGE_SHARE = 90;
/**
 * TƯỜNG LỆNH Ở VÙNG BIÊN (chủ dự án yêu cầu 22:40 ngày 10/11/2026): giá sát kháng cự hoặc hỗ trợ mà ngay mốc đó có lượng đặt bán hoặc đặt mua lớn
 * thì giá dễ rút râu rồi đảo chiều tại đó. Với mỗi mốc nằm trong `nearPct` % quanh giá, cộng lệnh chờ CÙNG PHÍA (bán ở kháng cự, mua ở hỗ trợ)
 * trong dải ±`band` quanh mốc và so với tổng lệnh chờ phía đó trong ±5%.
 * @param levels {price, vi}[] vùng cản có nhãn  @returns {{side: "kháng cự"|"hỗ trợ", level, far, label, usd, sharePct, distPct}[]} mạnh nhất trước; far = mép xa của tường
 */
export function edgeWalls(depth, price, { supports = [], resistances = [], band = price * 0.003, nearPct = 3 } = {}) {
  if (!depth?.bids?.length || !depth?.asks?.length || !(price > 0)) return [];
  const rows = (side) => depth[side].map(([p, q]) => ({ price: Number(p), usd: Number(p) * Number(q) })).filter((r) => Math.abs(r.price / price - 1) <= 0.05);
  const bids = rows("bids"), asks = rows("asks");
  const total = (list) => list.reduce((a, r) => a + r.usd, 0);
  const out = [];
  const scan = (levels, book, side) => {
    const all = total(book);
    for (const l of levels) {
      const lp = typeof l === "number" ? l : l?.price;
      if (!(lp > 0) || Math.abs(lp / price - 1) * 100 > nearPct) continue;
      if (side === "kháng cự" ? lp <= price : lp >= price) continue;
      const inBand = book.filter((r) => Math.abs(r.price - lp) <= band);
      const usd = total(inBand);
      const sharePct = all > 0 ? (usd / all) * 100 : 0;
      if (!(usd >= WALL_MIN_USD && sharePct >= WALL_SHARE)) continue;
      // mép xa: xếp lệnh từ gần giá hiện tại ra xa, cộng dồn tới khi đủ WALL_EDGE_SHARE % tiền của tường; không bao giờ nằm trước chính mốc
      const ask = side === "kháng cự";
      let sum = 0, far = lp;
      for (const r of [...inBand].sort((a, b) => (ask ? a.price - b.price : b.price - a.price))) { sum += r.usd; far = r.price; if (sum >= (usd * WALL_EDGE_SHARE) / 100) break; }
      far = ask ? Math.max(far, lp) : Math.min(far, lp);
      out.push({ side, level: lp, far, label: (typeof l === "object" && l.vi) || side, usd, sharePct: Number(sharePct.toFixed(1)), distPct: Number((Math.abs(lp / price - 1) * 100).toFixed(2)) });
    }
  };
  scan(resistances, asks, "kháng cự"); scan(supports, bids, "hỗ trợ");
  // một mốc có thể xuất hiện ở cả hai khung (1h và 4h): chỉ giữ một dòng cho mỗi mức giá
  return out.sort((a, b) => b.sharePct - a.sharePct).filter((w, i, a) => a.findIndex((x) => Math.abs(x.level - w.level) <= band) === i);
}

/**
 * TƯỜNG LỆNH GỘP NHIỀU SÀN. Mỗi sàn tự xét tường theo sổ của chính nó (edgeWalls), rồi gộp theo mốc giá.
 * `hard: true` khi cùng một mốc có tường ở từ hai sàn trở lên: đó mới là cản/hỗ trợ CỨNG. Tường chỉ thấy ở một sàn thì yếu hơn.
 * `read`: các sàn có sổ lệnh với tới mốc đó (sàn không với tới thì không kết luận được là "không có tường").
 * @param books {name, depth}[] sàn chính của bài đứng đầu
 * @returns edgeWalls[] thêm {venues: {name, usd, sharePct}[], read: string[], hard: boolean}; usd = tổng các sàn có tường, sharePct = mức cao nhất
 */
export function venueWalls(books, price, opts = {}) {
  const band = opts.band ?? price * 0.003;
  const groups = [];
  for (const b of books || []) {
    for (const w of edgeWalls(b.depth, price, opts)) {
      let g = groups.find((x) => x.side === w.side && Math.abs(x.level - w.level) <= band);
      if (!g) { g = { side: w.side, level: w.level, far: w.far, label: w.label, distPct: w.distPct, venues: [] }; groups.push(g); }
      g.far = w.side === "kháng cự" ? Math.max(g.far, w.far) : Math.min(g.far, w.far); // mép xa của tường gộp: mép xa nhất trong các sàn
      if (!g.venues.some((v) => v.name === b.name)) g.venues.push({ name: b.name, usd: w.usd, sharePct: w.sharePct });
    }
  }
  const reach = (b, g) => { const r = b.depth?.[g.side === "kháng cự" ? "asks" : "bids"] || []; if (!r.length) return false; const far = Number(r[r.length - 1][0]); return g.side === "kháng cự" ? far >= g.level - band : far <= g.level + band; };
  return groups.map((g) => ({ ...g, usd: g.venues.reduce((a, v) => a + v.usd, 0), sharePct: Math.max(...g.venues.map((v) => v.sharePct)), read: (books || []).filter((b) => reach(b, g)).map((b) => b.name), hard: g.venues.length >= 2 }))
    .sort((a, b) => Number(b.hard) - Number(a.hard) || b.usd - a.usd);
}
