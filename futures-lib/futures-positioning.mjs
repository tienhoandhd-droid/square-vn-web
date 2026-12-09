import { atr } from './indicators.mjs';
import { swingReversal } from './groups.mjs';

const HOUR = 3_600_000;
const n = value => (typeof value === 'number' || typeof value === 'string' && value.trim() !== '') && Number.isFinite(Number(value)) ? Number(value) : null;
const recent = (time, now, age, requestSkew = 0) => n(time) !== null && n(now) !== null && Number(time) <= now + requestSkew && now - Number(time) <= age;
const change = (end, start) => n(end) !== null && n(start) > 0 ? n((end / start - 1) * 100) : null;
const validSymbol = (row, symbol) => row && (!row.symbol || row.symbol === symbol);

function fundingContext(snapshot) {
  const now = n(snapshot.serverTime), pi = snapshot.premiumIndex;
  const valid = validSymbol(pi, snapshot.symbol) && recent(pi?.time, now, 5 * 60_000, 30_000);
  const rate = valid ? n(pi.lastFundingRate) : null;
  const history = (Array.isArray(snapshot.fundingHistory) ? snapshot.fundingHistory : [])
    .filter(r => validSymbol(r, snapshot.symbol) && recent(r.fundingTime, now, 24 * HOUR) && n(r.fundingRate) !== null)
    .sort((a, b) => Number(a.fundingTime) - Number(b.fundingTime));
  const settled = history.at(-1);
  return { ratePct: rate === null ? null : n(rate * 100),
    longCostPer1000: rate === null ? null : rate === 0 ? 0 : n(1000 * rate),
    shortCostPer1000: rate === null ? null : rate === 0 ? 0 : n(-1000 * rate),
    observedAt: valid ? n(pi.time) : null,
    nextAt: valid && n(pi.nextFundingTime) > now ? n(pi.nextFundingTime) : null,
    lastSettledRatePct: settled ? n(Number(settled.fundingRate) * 100) : null,
    lastSettledAt: settled ? n(settled.fundingTime) : null,
    explanation: 'Funding âm: Short trả Long; funding dương: Long trả Short. Khoản thanh toán tính trên giá trị vị thế tại kỳ thanh toán, không phải chỉ trên tiền ký quỹ. Đây không phải tiền vay hay khoản nợ cá nhân được trang tra cứu.',
  };
}

function interpretation(price, oi, volume) {
  if (price === null) return 'Chưa đủ nến đóng hợp lệ để đánh giá giá và khối lượng cùng kỳ.';
  if (oi === null) return 'Có dữ liệu giá nhưng thiếu cặp OI đúng mốc thời gian; chưa kết luận mức tham gia của vị thế.';
  if (price === 0 || oi === 0) return 'Giá hoặc OI không thay đổi trong kỳ; chưa có sự kết hợp tăng/giảm rõ ràng.';
  let text;
  if (price > 0 && oi > 0) text = 'Giá tăng cùng OI tăng: đà tăng đi kèm lượng vị thế đang mở lớn hơn.';
  else if (price < 0 && oi > 0) text = 'Giá giảm cùng OI tăng: đà giảm đi kèm lượng vị thế đang mở lớn hơn.';
  else if (price > 0) text = 'Giá tăng nhưng OI giảm: có hoạt động đóng vị thế; nhịp tăng có thể liên quan việc đóng Short, chưa chứng minh có Long mới.';
  else text = 'Giá giảm cùng OI giảm: có hoạt động đóng vị thế; nhịp giảm có thể liên quan việc đóng Long, chưa chứng minh có Short mới.';
  if (volume !== null) text += volume > 1 ? ' Giá trị giao dịch tăng so với kỳ liền trước cùng độ dài.' : ' Giá trị giao dịch không tăng so với kỳ liền trước cùng độ dài.';
  return text + ' OI không xác định riêng bên chủ động và không đo tiền thật nạp vào sàn.';
}

function windowEvidence(snapshot, checked) {
  const rows = checked['1h']?.usable ? checked['1h'].rows : [];
  const history = (Array.isArray(snapshot.oiHistory) ? snapshot.oiHistory : [])
    .filter(r => validSymbol(r, snapshot.symbol) && recent(r.timestamp, snapshot.serverTime, 32 * HOUR) && n(r.sumOpenInterest) !== null && Number(r.sumOpenInterest) >= 0);
  const uniqueAt = time => { const matches = history.filter(r => Number(r.timestamp) === time); return matches.length === 1 ? n(matches[0].sumOpenInterest) : null; };
  return [1, 4, 24].map(hours => {
    const endTime = rows.length ? rows.at(-1)[6] + 1 : null;
    const startTime = endTime === null ? null : endTime - hours * HOUR;
    const last = rows.at(-1), first = rows.at(-hours - 1);
    const priceChangePct = last && first && last[0] - first[0] === hours * HOUR ? change(last[4], first[4]) : null;
    const current = endTime !== null && recent(endTime, snapshot.serverTime, 2 * HOUR) ? uniqueAt(endTime) : null;
    const base = startTime === null ? null : uniqueAt(startTime);
    const oiChangePct = current !== null ? change(current, base) : null;
    const period = rows.length >= hours ? rows.slice(-hours) : [];
    const previous = rows.length >= 2 * hours ? rows.slice(-2 * hours, -hours) : [];
    const quoteVolume = period.length ? n(period.reduce((sum, k) => sum + k[7], 0)) : null;
    const previousQuote = previous.length ? n(previous.reduce((sum, k) => sum + k[7], 0)) : null;
    const volumeVsPrevious = quoteVolume !== null && previousQuote > 0 ? n(quoteVolume / previousQuote) : null;
    const takerBuyPct = quoteVolume > 0 ? n(period.reduce((sum, k) => sum + k[10], 0) / quoteVolume * 100) : null;
    return { hours, startTime, endTime, priceChangePct, oiChangePct, quoteVolume, volumeVsPrevious, takerBuyPct,
      interpretation: interpretation(priceChangePct, oiChangePct, volumeVsPrevious) };
  });
}

function capitalization(snapshot) {
  const result = { estimateUSDT: null, supply: null, supplyAsOf: null, priceAsOf: null, volumeToCapPct: null,
    reason: 'Chưa đủ nguồn cung lưu hành và giá chỉ số mới, đúng đơn vị tài sản, để ước tính vốn hóa.' };
  const base = snapshot.contract?.baseAsset;
  if (typeof base !== 'string' || !/^[A-Z][A-Z0-9]*$/.test(base) || snapshot.symbol !== `${base}USDT`) return result;
  const rows = (Array.isArray(snapshot.oiHistory) ? snapshot.oiHistory : [])
    .filter(r => validSymbol(r, snapshot.symbol) && recent(r.timestamp, snapshot.serverTime, 2 * HOUR) && n(r.CMCCirculatingSupply) > 0)
    .sort((a, b) => Number(a.timestamp) - Number(b.timestamp));
  const supply = rows.at(-1), pi = snapshot.premiumIndex;
  if (!supply || !validSymbol(pi, snapshot.symbol) || !recent(pi?.time, snapshot.serverTime, 5 * 60_000, 30_000) || !(n(pi.indexPrice) > 0)) return result;
  const estimate = n(Number(supply.CMCCirculatingSupply) * Number(pi.indexPrice));
  if (!(estimate > 0)) return result;
  return { estimateUSDT: estimate, supply: n(supply.CMCCirculatingSupply), supplyAsOf: n(supply.timestamp), priceAsOf: n(pi.time),
    volumeToCapPct: n(snapshot.ticker?.quoteVolume) !== null && Number(snapshot.ticker.quoteVolume) >= 0 ? n(Number(snapshot.ticker.quoteVolume) / estimate * 100) : null,
    reason: 'Ước tính vốn hóa coin = nguồn cung lưu hành CMC do Binance cung cấp × giá chỉ số USDT hiện tại. Hai nguồn có thời điểm khác nhau; đây không phải số vốn hóa trực tiếp từ CMC. Không dùng OI để thay cho vốn hóa.' };
}

function reversalEvidence(snapshot, checked, timeframes) {
  const candidates = [];
  for (const frame of ['1h', '4h']) {
    if (!checked[frame]?.usable) continue;
    const rows = checked[frame].rows, volatility = atr(rows);
    if (!(volatility > 0)) continue;
    for (const up of [true, false]) {
      const pattern = swingReversal(rows, { up, atr: volatility });
      const sign = up ? 1 : -1;
      if (!pattern || !(sign * (pattern.low2 - pattern.ext.price) > 0)) continue;
      const level = pattern.broken.price;
      const entry = up ? { low: level, high: level + 0.25 * volatility } : { low: level - 0.25 * volatility, high: level };
      const stop = pattern.low2 - sign * 0.25 * volatility;
      if (!(entry.low > 0 && stop > 0) || !(up ? stop < entry.low : stop > entry.high)) continue;
      const current = n(snapshot.ticker?.lastPrice);
      const invalidated = current !== null && (up ? current <= stop : current >= stop);
      candidates.push({ side: up ? 'long' : 'short', timeframe: frame, status: invalidated ? 'invalidated' : 'watch_retest', entry, stop,
        firstExtreme: pattern.ext.price, secondExtreme: pattern.low2, breakLevel: level, breakTime: rows[pattern.breakIdx][6], ageBars: pattern.age,
        volumeAtBreakVs20: n(pattern.volRatio), dailyTrend: timeframes['1d']?.trend ?? 'không rõ',
        reason: invalidated ? 'Giá hiện tại đã vượt mức cắt lỗ cấu trúc; không tiếp tục dùng kịch bản này.' : `Đã có cấu trúc ${up ? 'đáy cao hơn và phá đỉnh hồi' : 'đỉnh thấp hơn và phá đáy hồi'} trên nến đã đóng. Chờ giá kiểm tra lại mốc phá và nến xác nhận mới; chưa phải tín hiệu vào ngay.` });
    }
  }
  return candidates;
}

export function buildPositioningContext(snapshot, { checked, timeframes }) {
  const funding = fundingContext(snapshot), windows = windowEvidence(snapshot, checked), cap = capitalization(snapshot);
  const evidence24 = windows.find(w => w.hours === 24);
  const assessments = Object.fromEntries(['long', 'short'].map(side => {
    const cost = side === 'long' ? funding.longCostPer1000 : funding.shortCostPer1000;
    const lines = [cost === null ? 'Chưa đủ dữ liệu funding mới để đánh giá chi phí giữ vị thế.' : cost > 0 ? `Ở tỷ lệ funding hiện tại, phía ${side === 'long' ? 'Long' : 'Short'} là phía trả phí nếu giữ qua kỳ thanh toán.` : cost < 0 ? `Ở tỷ lệ funding hiện tại, phía ${side === 'long' ? 'Long' : 'Short'} là phía nhận phí nếu giữ qua kỳ thanh toán.` : 'Funding hiện tại bằng 0; tỷ lệ có thể thay đổi trước kỳ thanh toán.'];
    lines.push(evidence24.interpretation);
    if (funding.ratePct < 0 && evidence24.priceChangePct > 0 && evidence24.oiChangePct > 0) lines.push('Funding âm nhưng giá và OI cùng tăng: cần theo dõi rủi ro ép Short. Chưa có dữ liệu xác nhận thanh lý, không tự động mở Long hay Short.');
    lines.push(cap.estimateUSDT === null ? 'Vốn hóa chưa đủ cơ sở; không tự suy ra quy mô coin từ OI hoặc giá một token.' : 'Vốn hóa là bối cảnh quy mô coin, không xác định hướng vào lệnh. Đọc cùng khối lượng thực tế và độ sâu sổ lệnh.');
    return [side, lines];
  }));
  return { funding, windows, capitalization: cap, reversals: reversalEvidence(snapshot, checked, timeframes), assessments };
}
