import { atr } from './indicators.mjs';
import { buildConfirmedZones } from './futures-levels.mjs';

const FRAMES = ['1h', '4h', '1d'];
const BUFFER = 0.25;
const MIN_RR = 1.5;
const validPrice = n => typeof n === 'number' && Number.isFinite(n) && n > 0;

// These are conditional project rules, not a backtested claim of profitability.
export function buildFuturesSetups({ checked, timeframes, current, serverTime }) {
  const trigger = checked['1h']?.rows.at(-1);
  const inputOK = validPrice(current) && Number.isFinite(serverTime) && FRAMES.every(f => checked[f]?.usable && checked[f].rows.length >= 50);
  const historical = Object.fromEntries(FRAMES.map(f => [f, (checked[f]?.rows || []).filter(k => trigger && k[6] < trigger[0])]));
  const make = side => {
    const up = side === 'long';
    const result = { side, status: 'missing', reason: 'Chưa đủ giá hiện tại và nến đã đóng liên tục, còn mới trên các khung 1 giờ, 4 giờ và ngày.', entry: null, stop: null, riskPct: null, rewardRisk: null, target: null, zone: null, atr: null, confirmation: null };
    if (!inputOK) return result;
    const direction = up ? 'tăng' : 'giảm';
    if (timeframes['1d'].trend !== direction || timeframes['4h'].trend !== direction) {
      return { ...result, status: 'wait_trend', reason: `Chờ khung ngày và 4 giờ cùng xác nhận xu hướng ${direction}.` };
    }
    const previous = checked['1h'].rows.at(-2);
    // Freeze both clustering and selection at the price known before this candle opened.
    const reference = previous[4];
    const zones = kind => FRAMES.flatMap(f => buildConfirmedZones(historical[f], f, kind, reference, { filterByPrice: false, max: Infinity }).filter(z => {
      const confirmedAt = Math.max(...z.pivots.map(p => p.confirmedAt));
      // A previously broken zone is not treated as intact support/resistance.
      return !historical[f].some(k => k[6] > confirmedAt && (kind === 'support' ? k[4] < z.low : k[4] > z.high));
    }));
    const zone = zones(up ? 'support' : 'resistance').filter(z => up ? z.high <= reference : z.low >= reference)
      .sort((a, b) => Math.abs(a.center - reference) - Math.abs(b.center - reference))[0];
    if (!zone) return { ...result, reason: `Chưa có vùng ${up ? 'hỗ trợ' : 'kháng cự'} còn hiệu lực được xác nhận trước nến 1 giờ gần nhất.` };
    if (zone.touches < 2) return { ...result, zone, status: 'weak_zone', reason: `Vùng ${up ? 'hỗ trợ' : 'kháng cự'} mới có 1 ${up ? 'đáy' : 'đỉnh'} xác nhận; bằng chứng còn yếu, chưa tính vùng vào và cắt lỗ.` };
    const volatility = atr(historical[zone.timeframe]);
    if (!validPrice(volatility)) return { ...result, reason: 'Chưa đủ ATR hợp lệ để tính đệm vào lệnh và cắt lỗ.' };
    result.zone = zone; result.atr = volatility;
    result.entry = up ? { low: zone.high, high: zone.high + BUFFER * volatility } : { low: zone.low - BUFFER * volatility, high: zone.low };
    result.stop = up ? zone.low - BUFFER * volatility : zone.high + BUFFER * volatility;
    if (!validPrice(result.stop) || !validPrice(result.entry.low) || !validPrice(result.entry.high)) return { ...result, status: 'missing', reason: 'Vùng giá hoặc mức cắt lỗ không hợp lệ.', entry: null, stop: null };
    const { low, high } = result.entry;
    result.riskPct = up ? { min: (low - result.stop) / low * 100, max: (high - result.stop) / high * 100 } : { min: (result.stop - high) / high * 100, max: (result.stop - low) / low * 100 };
    const touched = trigger[3] <= zone.high && trigger[2] >= zone.low;
    const recovered = up ? trigger[4] > zone.high : trigger[4] < zone.low;
    const body = up ? trigger[4] > trigger[1] : trigger[4] < trigger[1];
    const approached = up ? previous[4] >= zone.high : previous[4] <= zone.low;
    result.confirmation = { timeframe: '1h', openTime: trigger[0], closeTime: trigger[6], open: trigger[1], high: trigger[2], low: trigger[3], close: trigger[4], touched, recovered, body, approached, confirmed: touched && recovered && body && approached };
    const opposite = zones(up ? 'resistance' : 'support').filter(z => up ? z.low > zone.high : z.high < zone.low)
      .sort((a, b) => up ? a.low - b.low : b.high - a.high)[0];
    if (opposite) {
      const price = up ? opposite.low : opposite.high;
      result.target = { price, timeframe: opposite.timeframe };
      result.rewardRisk = up ? (price - high) / (high - result.stop) : (low - price) / (result.stop - low);
    }
    if (up ? current <= result.stop : current >= result.stop) return { ...result, status: 'invalidated', reason: 'Giá hiện tại đã chạm hoặc vượt mức cắt lỗ tham khảo; kịch bản này không còn hiệu lực.' };
    if (up ? trigger[4] < zone.low : trigger[4] > zone.high) return { ...result, status: 'invalidated', reason: 'Nến 1 giờ gần nhất đã đóng xuyên qua vùng giá; cần đánh giá lại cấu trúc.' };
    if (!result.confirmation.confirmed) return { ...result, status: 'wait_confirmation', reason: `Chờ nến 1 giờ chạm vùng ${up ? 'hỗ trợ' : 'kháng cự'}, có thân ${up ? 'tăng' : 'giảm'} và đóng ${up ? 'trên biên trên' : 'dưới biên dưới'} của vùng.` };
    if (current < low || current > high) return { ...result, status: 'wait_retest', reason: 'Đã có nến xác nhận nhưng giá hiện tại nằm ngoài vùng vào dự kiến. Chờ kiểm tra lại vùng; không đuổi theo giá.' };
    if (result.rewardRisk === null || result.rewardRisk < MIN_RR) return { ...result, status: 'wait_room', reason: result.rewardRisk === null ? 'Chưa xác định được vùng cản đối diện để đánh giá tỷ lệ lợi nhuận/rủi ro.' : 'Khoảng trống tới vùng cản đối diện chưa đạt 1,5 lần rủi ro theo cách tính thận trọng.' };
    return { ...result, status: 'ready', reason: 'Đủ điều kiện tham khảo tại lần tra cứu: xu hướng đồng thuận, nến xác nhận đã đóng, giá còn trong vùng vào và khoảng trống đạt từ 1,5 lần rủi ro.' };
  };
  return { long: make('long'), short: make('short'), notes: [
    'Khung ngày và 4 giờ xác định xu hướng; nến 1 giờ chọn thời điểm. Các mức chỉ có giá trị tại lần lấy dữ liệu.',
    'Vùng vào kéo từ biên vùng giá ra ngoài 0,25 ATR; cắt lỗ đặt qua biên đối diện thêm 0,25 ATR của khung tạo vùng. Đây là tham số của dự án, chưa phải mức tối ưu đã kiểm định.',
    'Tỷ lệ lợi nhuận/rủi ro dùng biên vào bất lợi và vùng cản đối diện gần nhất; chưa trừ phí, phí duy trì vị thế và trượt giá. Không phải xác suất thắng.',
    'Mức cắt lỗ là ngưỡng giá tham khảo, khác với điều kiện chờ nến đóng để đánh giá vùng bị phá. Trang không tự đặt lệnh; giá khớp thực tế có thể khác mức dự kiến.',
  ] };
}
