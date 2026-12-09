import { atr } from './indicators.mjs';
import { buildConfirmedZones } from './futures-levels.mjs';

const HOUR = 3_600_000;
export const SMALL_CAP_RULES = Object.freeze({ maxCapUSDT: 300_000_000, fundingFloor8hPct: 0.05, fundingPercentile: 90, minFundingSamples: 12, minReboundPct: 5, maxBuySharePct: 50, maxVolumeRatio: 0.8, minRewardRisk: 1.5 });
const n = v => (typeof v === 'number' || typeof v === 'string' && v.trim() !== '') && Number.isFinite(Number(v)) ? Number(v) : null;
const positive = v => n(v) > 0;

function fundingEvidence(snapshot, ratePct, interval) {
  const info=(Array.isArray(snapshot.fundingInfo)?snapshot.fundingInfo:[]).find(r=>r?.symbol===snapshot.symbol && positive(r.fundingIntervalHours));
  const published=info && Number(info.fundingIntervalHours)===n(interval) && Number.isInteger(interval) && interval>=1 && interval<=24;
  const rows=(Array.isArray(snapshot.fundingHistory)?snapshot.fundingHistory:[]).filter(r=>r && (!r.symbol||r.symbol===snapshot.symbol) && n(r.fundingTime)!==null && r.fundingTime<=snapshot.serverTime && r.fundingTime>=snapshot.serverTime-30*24*HOUR && n(r.fundingRate)!==null).sort((a,b)=>a.fundingTime-b.fundingTime);
  const unique=[];let conflict=false;
  for(const row of rows){const last=unique.at(-1);if(last && Number(row.fundingTime)===Number(last.fundingTime)){if(Number(row.fundingRate)!==Number(last.fundingRate))conflict=true;}else unique.push(row);}
  const samples=[];
  if(published && !conflict) for(let i=unique.length-1;i>=1;i--){
    if(Number(unique[i].fundingTime)-Number(unique[i-1].fundingTime)!==interval*HOUR)break;
    samples.unshift(Number(unique[i].fundingRate)*100*8/interval);
  }
  const normalized=published && n(ratePct)!==null?n(ratePct*8/interval):null;
  const percentile=normalized!==null && samples.length?samples.filter(v=>Math.abs(v)<=Math.abs(normalized)).length/samples.length*100:null;
  const last=unique.at(-1),previous=samples.at(-1);
  const fresh=published && last && snapshot.serverTime-Number(last.fundingTime)<=interval*HOUR+60000;
  return {ratePct:n(ratePct),intervalHours:n(interval),normalized8hPct:normalized,historicalSamples:samples.length,absolutePercentile:percentile,
    sufficient:Boolean(fresh && !conflict && samples.length>=SMALL_CAP_RULES.minFundingSamples && normalized!==null),
    shrinking:previous!==undefined && normalized!==null && previous*normalized>0 && Math.abs(normalized)<=Math.abs(previous)*0.75,
    lastSettlementAt:last?Number(last.fundingTime):null};
}

function fastOi(snapshot,trigger,previous) {
  const end=trigger[6]+1,start=end-HOUR/4;
  const rows=(Array.isArray(snapshot.oiFastHistory)?snapshot.oiFastHistory:[]).filter(r=>r && (!r.symbol||r.symbol===snapshot.symbol) && n(r.sumOpenInterest)!==null && Number(r.sumOpenInterest)>=0 && n(r.timestamp)!==null && Number(r.timestamp)<=snapshot.serverTime);
  const value=t=>{const a=rows.filter(r=>Number(r.timestamp)===t);return a.length===1?Number(a[0].sumOpenInterest):null;};
  const current=value(end),base=value(start);
  return {startTime:start,endTime:end,priceChangePct:(trigger[4]/previous[4]-1)*100,oiChangePct:current!==null && base>0?(current/base-1)*100:null};
}

function flowEvidence(rows, start, end, previousCount, beforeTime) {
  const period = rows.filter(k => k[0] >= start && k[6] < end);
  const previous = rows.filter(k => k[6] < beforeTime).slice(-previousCount);
  if (!period.length || previous.length !== previousCount) return null;
  const quote = period.reduce((s, k) => s + k[7], 0), before = previous.reduce((s, k) => s + k[7], 0);
  if (!(quote > 0 && before > 0)) return null;
  return { startTime: start, endTime: end, candleCount: period.length,
    buySharePct: period.reduce((s, k) => s + k[10], 0) / quote * 100,
    volumeVsBefore: (quote / period.length) / (before / previous.length), previousCandleCount: previous.length };
}

export function buildSmallCapFundingShort({ snapshot, checked, timeframes, positioning, fundingIntervalHours, spotChecked }) {
  const result = { status: 'missing', reason: '', rules: SMALL_CAP_RULES, filters: { smallCap: null, extremeFunding: null }, evidence: {}, entry: null, stop: null, target: null, rewardRisk: null, riskPct: null, costScenario: null };
  const finish = (status, reason) => ({ ...result, status, reason });
  const cap = n(positioning.capitalization?.estimateUSDT);
  if (!(cap > 0)) return finish('missing', 'Chưa xác minh được vốn hóa coin; không tự coi coin là vốn hóa nhỏ vì giá một token thấp.');
  result.filters.smallCap = cap <= SMALL_CAP_RULES.maxCapUSDT;
  result.evidence.capUSDT = cap;
  if (!result.filters.smallCap) return finish('excluded', 'Bộ lọc này chỉ dành cho coin có vốn hóa ước tính không quá 300 triệu USDT.');
  const funding = fundingEvidence(snapshot, positioning.funding?.ratePct, fundingIntervalHours);
  result.evidence.funding = funding;
  if (!funding.sufficient) return finish('missing', 'Cần funding mới, chu kỳ thực tế và ít nhất 12 khoảng funding lịch sử hợp lệ để đánh giá mức bất thường.');
  result.filters.extremeFunding = Math.abs(funding.normalized8hPct) >= SMALL_CAP_RULES.fundingFloor8hPct && funding.absolutePercentile >= SMALL_CAP_RULES.fundingPercentile;
  if (!result.filters.extremeFunding) return finish('excluded', 'Funding chưa đạt đồng thời ngưỡng độ lớn và phân vị bất thường của chính coin.');
  result.costScenario = { perSettlementUSDTPer1000: -funding.ratePct / 100 * 1000,
    nextAt:n(snapshot.premiumIndex?.nextFundingTime)>snapshot.serverTime?n(snapshot.premiumIndex.nextFundingTime):null,
    assumption:'Giả định tỷ lệ hiện tại và giá trị vị thế 1.000 USDT tại một kỳ thanh toán. Số dương là Short trả, âm là nhận. Tỷ lệ có thể đổi nhanh; đây không phải dự báo phí hay khoản nợ cá nhân, chưa cộng phí giao dịch/trượt giá.' };
  if (!['15m', '1h'].every(f => checked[f]?.usable && checked[f].rows.length >= 50) || !positive(snapshot.ticker?.lastPrice)) return finish('missing', 'Thiếu giá hiện tại hoặc nến Futures liên tục, còn mới trên khung 15 phút và 1 giờ.');
  const trigger = checked['15m'].rows.at(-1), preHour = checked['1h'].rows.filter(k => k[6] < trigger[0]);
  const hourly = preHour;
  if (hourly.length < 50) return finish('missing', 'Chưa đủ lịch sử 1 giờ trước nến xác nhận để dựng nhịp hồi.');
  const start = Math.max(20, hourly.length - 24);
  let trough = start;
  for (let i = start; i < hourly.length; i++) if (hourly[i][3] < hourly[trough][3]) trough = i;
  if (trough >= hourly.length - 2) return finish('watch_rebound', 'Giá mới ở gần đáy; chưa đủ nhịp hồi rồi suy yếu để theo dõi Short.');
  let peak = trough + 1;
  for (let i = trough + 1; i < hourly.length; i++) if (hourly[i][2] > hourly[peak][2]) peak = i;
  const rebound = { low: hourly[trough][3], high: hourly[peak][2], lowTime: hourly[trough][0], peakTime: hourly[peak][0], startTime: hourly[trough + 1][0], endTime: hourly[peak][6] + 1, gainPct: (hourly[peak][2] / hourly[trough][3] - 1) * 100 };
  result.evidence.rebound = rebound;
  if (peak >= hourly.length - 1 || rebound.gainPct < SMALL_CAP_RULES.minReboundPct) return finish('watch_rebound', 'Chưa có nhịp hồi đủ biên độ rồi chững lại; không Short chỉ vì funding lớn.');
  const futuresFlow = flowEvidence(hourly, rebound.startTime, rebound.endTime, 20, hourly[trough][0]);
  const spotContract = snapshot.spotContract;
  const sameSpot = spotContract && spotContract.symbol === snapshot.symbol && spotContract.baseAsset === snapshot.contract?.baseAsset && spotContract.quoteAsset === 'USDT' && spotContract.status === 'TRADING';
  if (!sameSpot || !spotChecked?.usable) return finish('missing', 'Chưa có nến giao ngay Binance đúng tài sản, liên tục và còn mới; chưa thể đối chiếu lực mua giao ngay.');
  const spotFlow = flowEvidence(spotChecked.rows, rebound.startTime, rebound.endTime, 20, hourly[trough][0]);
  if (!futuresFlow || !spotFlow || spotFlow.candleCount * HOUR !== rebound.endTime - rebound.startTime) return finish('missing', 'Thiếu khối lượng/mua chủ động Spot hoặc Futures khớp toàn bộ khoảng nhịp hồi và lịch sử đối chiếu.');
  result.evidence.futures = futuresFlow; result.evidence.spot = spotFlow;
  const oi = fastOi(snapshot,trigger,checked['15m'].rows.at(-2));
  result.evidence.oi15m = oi;
  if (!oi || n(oi.oiChangePct) === null || n(oi.priceChangePct) === null) return finish('missing', 'Thiếu cặp OI và biến động giá đúng mốc 15 phút (nguồn OI 5 phút) để kiểm tra rủi ro vị thế.');
  if (funding.ratePct < 0 && oi.priceChangePct > 0 && oi.oiChangePct > 0 && (spotFlow.buySharePct >= 55 || spotFlow.volumeVsBefore >= 1.5)) return finish('avoid_squeeze', 'Funding âm lớn nhưng giá/OI và lực mua giao ngay tăng: có rủi ro ép Short; chưa phù hợp giả thuyết hồi yếu.');
  if (![futuresFlow, spotFlow].every(f => f.buySharePct <= SMALL_CAP_RULES.maxBuySharePct && f.volumeVsBefore <= SMALL_CAP_RULES.maxVolumeRatio)) return finish('wait_flow', 'Chưa thấy đồng thời giá trị giao dịch suy giảm và tỷ trọng mua chủ động yếu trên cả Spot/Futures. Không kết luận nhịp hồi thiếu lực mua.');
  if (timeframes['1h']?.trend !== 'giảm') return finish('wait_trend', 'Chờ khung 1 giờ cho thấy xu hướng giảm; khung 4 giờ chỉ dùng làm bối cảnh, không coi một nhịp hồi là đảo chiều chắc chắn.');
  const reference = preHour.at(-1)[4];
  const zones = buildConfirmedZones(preHour, '1h', 'support', reference, { max: Infinity });
  const zone = zones[0], av = atr(hourly), hourAtr = atr(preHour);
  if (!zone || !(av > 0 && hourAtr > 0)) return finish('missing', 'Chưa có vùng hỗ trợ và ATR đủ cơ sở trước nến xác nhận.');
  result.evidence.breakZone = zone;
  const entry = { low: zone.low - 0.25 * hourAtr, high: zone.high };
  const stop = Math.max(rebound.high, zone.high) + 0.25 * av;
  if (![entry.low, entry.high, stop].every(v => typeof v === 'number' && Number.isFinite(v) && v > 0) || entry.low > entry.high || stop <= entry.high) return finish('missing', 'Biên độ dao động làm vùng vào hoặc cắt lỗ không hợp lệ; chưa dựng mức giá tham khảo.');
  result.entry = entry;
  result.stop = stop;
  const targetZone = zones.find(z => z.high < result.entry.low);
  result.target = targetZone?.high ?? null;
  result.riskPct = (result.stop - result.entry.low) / result.entry.low * 100;
  result.rewardRisk = result.target === null ? null : (result.entry.low - result.target) / (result.stop - result.entry.low);
  if (Number(snapshot.ticker.lastPrice) >= result.stop) return finish('invalidated', 'Giá đã vượt cắt lỗ trên đỉnh hồi; kịch bản Short này không còn hiệu lực.');
  if (!(trigger[4] < trigger[1] && trigger[4] < zone.low && checked['15m'].rows.at(-2)[4] >= zone.low)) return finish('wait_break', 'Chờ nến 15 phút đóng giảm xuyên vùng hỗ trợ đã biết; hồi yếu và funding bất thường chưa đủ để bán.');
  if (result.rewardRisk === null || result.rewardRisk < SMALL_CAP_RULES.minRewardRisk) return finish('wait_room', 'Khoảng trống đến hỗ trợ thấp hơn chưa đủ 1,5 lần rủi ro hoặc chưa có mục tiêu xác nhận.');
  return finish('watch_retest', 'Đã có bằng chứng hồi yếu và nến mất hỗ trợ; chờ giá kiểm tra lại vùng đã mất rồi xác nhận bị đẩy xuống. Đây là kịch bản theo dõi Short ngắn hạn trong phiên, không phải lệnh vào ngay hay cam kết giá sẽ giảm.');
}
