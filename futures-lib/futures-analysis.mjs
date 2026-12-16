// Pure Futures report engine. It accepts an already-fetched snapshot and never calls the network.
import { analyzeTimeframe, emaSeries, macd, bollinger } from "./indicators.mjs";
import { classifySticky, dmi } from "./groups.mjs";
import { spotFlow, depthSummary } from "./flows.mjs";
import { relativeStrength } from "./relstrength.mjs";
import { buildConfirmedZones } from "./futures-levels.mjs";
import { buildFuturesSetups } from "./futures-setups.mjs";
import { buildPositioningContext } from "./futures-positioning.mjs";
import { buildSmallCapFundingShort } from "./futures-smallcap.mjs";
import { squeezeRatio } from "./trend.mjs";
import { describeFuturesAsset } from './futures-catalog.mjs';
import { buildFuturesTiming } from './futures-timing.mjs';

const FRAME_MS = { "15m": 15 * 60e3, "1h": 60 * 60e3, "4h": 4 * 60 * 60e3, "1d": 24 * 60 * 60e3 };
const FRAMES = Object.keys(FRAME_MS);
const finite = (v) => (typeof v === "number" || typeof v === "string" && v.trim() !== "") && Number.isFinite(Number(v)) ? Number(v) : null;
const dateMs = v => typeof v === "string" && !Number.isNaN(Date.parse(v)) ? Date.parse(v) : finite(v);
const fresh = (t, now, maxAge) => finite(t) !== null && finite(now) !== null && Number(t) <= now + 30000 && now - Number(t) <= maxAge;
const clean = (v) => Number.isFinite(v) ? v : null;
const last = (a) => a?.length ? a[a.length - 1] : null;

function metric(id, label, value, unit, explanation, sourceKey, formula) {
  value = clean(value);
  return { id, label, value, unit, explanation, status: value === null ? "missing" : "ok", sourceKey, ...(formula ? { formula } : {}) };
}

function validateCandles(rows, frame, serverTime) {
  const step = FRAME_MS[frame], warnings = [];
  let malformed = 0, unfinished = 0;
  const valid = [];
  for (const raw of Array.isArray(rows) ? rows : []) {
    if (!Array.isArray(raw) || raw.length < 11) { malformed++; continue; }
    const k = raw.map((v, i) => i <= 10 ? finite(v) : v);
    const [openTime, open, high, low, close, volume, closeTime, quote, trades, takerBase, takerQuote] = k;
    if (![openTime, open, high, low, close, volume, closeTime, quote, trades, takerBase, takerQuote].every(Number.isFinite)
      || !Number.isSafeInteger(openTime) || !Number.isSafeInteger(closeTime) || openTime < 0 || closeTime !== openTime + step - 1 || !(open > 0) || !(high > 0) || !(low > 0) || !(close > 0)
      || high < Math.max(open, close) || low > Math.min(open, close) || volume < 0 || quote < 0 || trades < 0
      || takerBase < 0 || takerBase > volume || takerQuote < 0 || takerQuote > quote) { malformed++; continue; }
    if (closeTime >= serverTime) { unfinished++; continue; }
    valid.push(k);
  }
  valid.sort((a, b) => a[0] - b[0]);
  const deduped = valid.filter((k, i) => !i || k[0] !== valid[i - 1][0]);
  let gaps = valid.length - deduped.length;
  for (let i = 1; i < deduped.length; i++) if (deduped[i][0] - deduped[i - 1][0] !== step) gaps++;
  const age = deduped.length ? serverTime - deduped.at(-1)[6] : Infinity;
  const stale = age > step + 60000;
  if (malformed) warnings.push(`${malformed} nến không hợp lệ đã được loại khỏi dữ liệu.`);
  if (unfinished) warnings.push(`${unfinished} nến đang chạy đã bị loại.`);
  if (gaps) warnings.push(`${gaps} khoảng thiếu nến hoặc nến trùng; tạm dừng tính chỉ báo.`);
  if (stale && deduped.length) warnings.push(`Dữ liệu nến đã cũ so với thời gian sàn; tạm dừng tính chỉ báo.`);
  if (!deduped.length) warnings.push("Không có nến đã đóng hợp lệ.");
  return { rows: deduped, warnings, usable: deduped.length > 0 && !gaps && !stale };
}

function frameReport(frame, checked) {
  const rows = checked.rows, source = `candles.${frame}`, closes = rows.map(k => k[4]);
  const a = checked.usable ? analyzeTimeframe(rows) : null;
  const e = period => checked.usable ? clean(emaSeries(closes, period).at(-1)) : null;
  const md = checked.usable ? macd(closes) : null, bb = checked.usable ? bollinger(closes) : null;
  const dm = checked.usable ? dmi(rows) : null, flow = checked.usable ? spotFlow(rows.slice(-24)) : null;
  const avg = rows.length >= 21 ? rows.slice(-21,-1).reduce((n,k)=>n+k[7],0)/20 : null;
  const vol = checked.usable && avg > 0 ? rows.at(-1)[7]/avg : null;
  const rsi = checked.usable && closes.some(c=>c!==closes[0]) ? clean(a?.rsi) : null;
  const emaWhy = period => e(period) === null ? `Thiếu ${period} nến đóng liên tục hợp lệ để tính EMA${period}.` : `EMA là đường trung bình hàm mũ của giá đóng cửa. Dùng trung bình đơn ${period} nến (SMA${period}) làm giá trị đầu, sau đó cập nhật với hệ số 2/(${period}+1). EMA là chỉ báo trễ, phụ thuộc lịch sử ${rows.length} nến đã tải; không bảo đảm khớp tuyệt đối nền tảng dùng lịch sử khác.`;
  const indicators = [
    metric('ema20','EMA 20',e(20),'USDT',emaWhy(20),source,'seed=SMA20; EMA(t)=C(t)×2/21+EMA(t-1)×19/21'),
    metric('ema50','EMA 50',e(50),'USDT',emaWhy(50),source,'seed=SMA50; k=2/51'),
    metric('ema200','EMA 200',e(200),'USDT',emaWhy(200),source,'seed=SMA200; k=2/201'),
    metric('rsi14','RSI 14',rsi,'điểm',rsi===null?'Thiếu biến động hoặc lịch sử hợp lệ để xác định RSI.':rsi>=70?'RSI từ 70 trở lên: đà tăng đang mạnh, thường gọi là vùng quá mua. Trạng thái này có thể kéo dài; chưa đủ căn cứ để mở vị thế bán (Short).':rsi<=30?'RSI từ 30 trở xuống: đà giảm đang mạnh, thường gọi là vùng quá bán. Chưa đủ căn cứ để mở vị thế mua (Long) hay kết luận giá đã tạo đáy.':'RSI so sánh mức tăng và mức giảm của giá đóng cửa qua 14 kỳ, trên thang 0–100; không phải xác suất tăng giá.',source,'100−100/(1+AvgGain/AvgLoss); Wilder(14)'),
    metric('macd','MACD',md?.macd??null,'USDT','Chênh lệch EMA12 và EMA26; số dương chỉ cho thấy EMA12 nằm trên EMA26.',source,'EMA12−EMA26'),
    metric('macdSignal','Đường tín hiệu MACD',md?.signal??null,'USDT','Đường trung bình hàm mũ 9 kỳ của MACD; đọc cùng biểu đồ cột và diễn biến giá.',source,'EMA9(MACD)'),
    metric('macdHistogram','Biểu đồ cột MACD',md?.hist??null,'USDT','MACD trừ đường tín hiệu; dương/âm không phải dự báo chắc chắn nến kế tiếp.',source,'MACD−signal'),
    metric('atr14','ATR 14',checked.usable?a?.atr:null,'USDT','Biên dao động thực trung bình Wilder; mô tả độ biến động, không cho biết chiều.',source,'TR=max(H−L,|H−Cprev|,|L−Cprev|); WilderMA(TR,14)'),
    metric('atrPct','ATR / giá đóng',checked.usable?a?.atrPct:null,'%','Biên dao động trung bình tính theo phần trăm giá đóng gần nhất.',source,'ATR14/C×100'),
    metric('bollingerMid','Bollinger giữa',bb?.mid??null,'USDT','Trung bình đơn 20 giá đóng.',source,'SMA20'),
    metric('bollingerUpper','Bollinger trên',bb?.upper??null,'USDT','SMA20 cộng 2 độ lệch chuẩn tổng thể. Chạm dải trên không tự động là bán.',source,'SMA20+2σ'),
    metric('bollingerLower','Bollinger dưới',bb?.lower??null,'USDT','SMA20 trừ 2 độ lệch chuẩn tổng thể. Chạm dải dưới không tự động là mua.',source,'SMA20−2σ'),
    metric('bollingerWidthPct','Độ rộng Bollinger',bb?.widthPct??null,'%','Độ rộng hai dải so với đường giữa; dùng để đọc co hẹp/mở rộng biến động.',source,'(upper−lower)/mid×100'),
    metric('bollingerPctB','Vị trí trong dải (%B)',bb?.pctB??null,'lần','0 là dải dưới, 1 là dải trên; có thể vượt khoảng 0–1.',source,'(C−lower)/(upper−lower)'),
    metric('adx14','ADX 14',dm?.adx??null,'điểm','Độ mạnh xu hướng theo Wilder. ADX cao không cho biết tăng hay giảm; xem +DI/−DI.',source,'WilderMA(DX,14)'),
    metric('plusDI14','+DI 14',dm?.pdi??null,'điểm','Chuyển động định hướng dương làm mượt Wilder so với True Range.',source,'100×smoothed(+DM)/smoothed(TR)'),
    metric('minusDI14','−DI 14',dm?.mdi??null,'điểm','Chuyển động định hướng âm làm mượt Wilder so với True Range.',source,'100×smoothed(−DM)/smoothed(TR)'),
    metric('squeezeRatio','Mức nén Bollinger',checked.usable?squeezeRatio(closes):null,'lần','Độ rộng hiện tại so với trung vị tối đa 60 độ rộng gần nhất, gồm kỳ hiện tại, theo bộ luật dự án; nén không dự báo chiều phá vỡ.',source,'BBwidth hiện tại / median(tối đa 60 BBwidth gần nhất, gồm hiện tại)'),
    metric('volumeVs20','Khối lượng so với 20 nến trước',vol,'lần','Giá trị giao dịch USDT của nến vừa đóng so với trung bình 20 nến đứng trước, không tính nến đang chạy.',source,'quoteVolume cuối / mean(20 quoteVolume trước)'),
    metric('takerBuyShare','Tỷ trọng mua chủ động',flow?.buyPct??null,'%',`Tỷ trọng giá trị giao dịch bên mua chủ động trong ${Math.min(rows.length,24)} nến ${frame === '15m' ? '15 phút' : frame === '1h' ? '1 giờ' : frame === '4h' ? '4 giờ' : 'ngày'} đã đóng gần nhất. Đây là giao dịch Futures.`,source,'ΣtakerBuyQuote/ΣquoteVolume×100'),
    metric('takerDelta','Chênh lệch mua/bán chủ động',flow?.netQuote??null,'USDT',`Giá trị giao dịch có dấu trong ${Math.min(rows.length,24)} nến khung ${frame === '15m' ? '15 phút' : frame === '1h' ? '1 giờ' : frame === '4h' ? '4 giờ' : 'ngày'}: mua chủ động trừ bán chủ động; không đo chuyển tài sản vào/ra sàn.`,source,'2×ΣtakerBuyQuote−ΣquoteVolume'),
  ];
  const warnings=[...checked.warnings];
  if(rows.length<250) warnings.push('Ít hơn 250 nến lịch sử: chỉ báo làm mượt có thể nhạy với giá trị khởi tạo.');
  return {candleCount:rows.length,lastCloseTime:rows.at(-1)?.[6]??null,lastClose:rows.at(-1)?.[4]??null,trend:checked.usable?a.trend:'không rõ',indicators,warnings};
}


function validHistory(rows, timeKey, now, maxAge = Infinity) {
  return (Array.isArray(rows)?rows:[]).filter(r=>r && fresh(r[timeKey],now,maxAge) && Number(r[timeKey])<=now).sort((a,b)=>Number(a[timeKey])-Number(b[timeKey]));
}
function ratioValue(rows, now) {
  const row=last(validHistory(rows,'timestamp',now,2*36e5));
  const v=finite(row?.longShortRatio);return v!==null&&v>=0?v:null;
}
function fundingInterval(snapshot) {
  const info=(Array.isArray(snapshot.fundingInfo)?snapshot.fundingInfo:[]).find(x=>x && (!x.symbol||x.symbol===snapshot.symbol) && finite(x.fundingIntervalHours)>0);
  if(info) return {hours:finite(info.fundingIntervalHours),sourceKey:'fundingInfo',inferred:false};
  const history=validHistory(snapshot.fundingHistory,'fundingTime',snapshot.serverTime);
  const times=history.map(x=>Number(x.fundingTime));
  if(times.length<3 || !fresh(times.at(-1),snapshot.serverTime,24*36e5)) return {hours:null,sourceKey:'fundingHistory'};
  const diffs=times.slice(1).map((t,i)=>t-times[i]);
  return {hours:diffs.every(d=>d>0&&d===diffs[0])?diffs[0]/36e5:null,sourceKey:'fundingHistory',inferred:true};
}
function oiMetrics(snapshot) {
  const history=validHistory(snapshot.oiHistory,'timestamp',snapshot.serverTime).filter(x=>finite(x.sumOpenInterest)!==null&&Number(x.sumOpenInterest)>=0);
  const latest=last(history), current=snapshot.openInterest;
  const currentOK=finite(current?.openInterest)!==null&&Number(current.openInterest)>=0&&fresh(current?.time,snapshot.serverTime,5*60e3);
  // Exact 24h change uses two equally sampled historical points, not a mixed live/history window.
  const base=latest && fresh(latest.timestamp,snapshot.serverTime,2*36e5)?history.find(x=>Number(x.timestamp)===Number(latest.timestamp)-24*36e5):null;
  const change=base?Number(latest.sumOpenInterest)-Number(base.sumOpenInterest):null;
  return {current:currentOK?Number(current.openInterest):null,change,pct:base&&Number(base.sumOpenInterest)>0?change/Number(base.sumOpenInterest)*100:null,asOf:base?Number(latest.timestamp):null};
}
function checkedDepth(snapshot,current) {
  const d=snapshot.depth;
  if(!d||!fresh(d.E??d.T,snapshot.serverTime,60000)||!Array.isArray(d.bids)||!Array.isArray(d.asks)||!d.bids.length||!d.asks.length)return null;
  if(![...d.bids,...d.asks].every(r=>Array.isArray(r)&&r.length>=2&&finite(r[0])>0&&finite(r[1])!==null&&Number(r[1])>=0))return null;
  const bid=Math.max(...d.bids.map(r=>Number(r[0]))),ask=Math.min(...d.asks.map(r=>Number(r[0])));
  if(ask<=bid)return null;
  return {summary:depthSummary(d,current),spread:(ask/bid-1)*100};
}
function derivatives(snapshot, current) {
  const oi=oiMetrics(snapshot), book=checkedDepth(snapshot,current), depth=book?.summary;
  const interval=fundingInterval(snapshot), pi=snapshot.premiumIndex;
  const premiumOK=pi && fresh(pi.time,snapshot.serverTime,5*60e3);
  const funding=premiumOK?finite(pi.lastFundingRate):null;
  const stamp=oi.asOf?new Date(oi.asOf).toISOString():'chưa có cặp mẫu đủ 24 giờ';
  return {metrics:[
    metric('fundingRate','Tỷ lệ phí duy trì vị thế (Funding)',funding===null?null:funding*100,'%/kỳ','Funding dương: Long trả Short; âm: Short trả Long. Đọc cùng chu kỳ bên dưới, không mặc định 8 giờ và không suy ra hướng giá.','premiumIndex','lastFundingRate×100'),
    metric('fundingIntervalHours','Chu kỳ thanh toán phí duy trì vị thế',interval.hours,'giờ',interval.inferred?'Suy ra từ các mốc thanh toán liên tiếp đều nhau; đây là chu kỳ lịch sử, có thể thay đổi.':'Chu kỳ hiện tại do Binance công bố. Nếu thiếu dữ liệu, trang không mặc định chu kỳ 8 giờ.',interval.sourceKey,'fundingIntervalHours hoặc ΔfundingTime/3.600.000'),
    metric('markIndexBasis','Chênh lệch giá đánh dấu và giá chỉ số',premiumOK&&finite(pi.markPrice)>0&&finite(pi.indexPrice)>0?(Number(pi.markPrice)/Number(pi.indexPrice)-1)*100:null,'%','Chênh lệch giá đánh dấu so với giá chỉ số; khác giá khớp cuối.','premiumIndex','(mark/index−1)×100'),
    metric('openInterest','Vị thế mở hiện tại (OI)',oi.current,snapshot.contract?.baseAsset||'base','Số lượng tài sản gốc trong hợp đồng mở, không phải giá trị USDT; mỗi hợp đồng có cả phía Long và Short.','openInterest','openInterest'),
    metric('openInterest24hChange','Thay đổi OI trong 24 giờ',oi.change,snapshot.contract?.baseAsset||'base',`So sánh hai mẫu lịch sử cách đúng 24 giờ, kết thúc ${stamp}. Không dùng thay đổi giá trị danh nghĩa thay cho số lượng OI.`,'oiHistory','sumOpenInterest(t)−sumOpenInterest(t−24h)'),
    metric('openInterest24hChangePct','Thay đổi OI trong 24 giờ (%)',oi.pct,'%',`Cùng hai mốc thời gian cách đúng 24 giờ, kết thúc ${stamp}. OI tăng không xác định riêng phe nào chủ động.`,'oiHistory','(OI(t)/OI(t−24h)−1)×100'),
    metric('topPositionLongShortRatio','Tỷ lệ Long/Short của nhóm tài khoản lớn — theo vị thế',ratioValue(snapshot.topPositionRatio,snapshot.serverTime),'lần','Theo khối lượng vị thế của nhóm 20% tài khoản có số dư ký quỹ cao nhất trên Binance; không phải nhóm thắng nhiều nhất.','topPositionRatio','Long positions / Short positions'),
    metric('topAccountLongShortRatio','Tỷ lệ Long/Short của nhóm tài khoản lớn — theo tài khoản',ratioValue(snapshot.topAccountRatio,snapshot.serverTime),'lần','Theo số tài khoản thuộc nhóm 20% có số dư ký quỹ cao nhất. Mỗi tài khoản được đếm một lần, không phản ánh quy mô vị thế.','topAccountRatio','Long accounts / Short accounts'),
    metric('globalAccountLongShortRatio','Tỷ lệ Long/Short của toàn bộ tài khoản',ratioValue(snapshot.globalAccountRatio,snapshot.serverTime),'lần','Theo số tài khoản Binance Futures được báo cáo; không đại diện toàn bộ các sàn.','globalAccountRatio','Long accounts / Short accounts'),
    metric('depthBidNotional','Lệnh chờ mua quan sát được',depth?.bidNotional??null,'USDT','Tổng lệnh mua nằm trong 2% quanh giá, giới hạn bởi tối đa 1.000 mức đã tải; không bảo đảm bao phủ đủ cả dải. Lệnh có thể bị hủy.','depth','Σ(price×quantity)'),
    metric('depthAskNotional','Lệnh chờ bán quan sát được',depth?.askNotional??null,'USDT','Tổng lệnh bán nằm trong 2% quanh giá, giới hạn bởi tối đa 1.000 mức đã tải; không phải bản đồ thanh lý.','depth','Σ(price×quantity)'),
    metric('depthBidShare','Tỷ trọng lệnh chờ mua',depth?.bidSharePct??null,'%','Tỷ trọng mua trong tổng sổ lệnh hai phía quan sát được; không phải xác suất tăng.','depth','bidNotional/(bidNotional+askNotional)×100'),
    metric('spreadPct','Chênh lệch giá mua/bán',book?.spread??null,'%','Khoảng cách giá chào bán tốt nhất và giá chào mua tốt nhất; chưa bao gồm phí hay trượt giá theo khối lượng lệnh.','depth','(bestAsk/bestBid−1)×100'),
  ],notes:['Các tỷ lệ vị thế và tài khoản đo các đại lượng khác nhau; không xác định cá nhân giao dịch.','OI, funding và tỷ lệ Long/Short chỉ mô tả Binance tại thời điểm nguồn, không bảo đảm dự báo có lãi.']};
}
function market(snapshot, coinRows) {
  const btc=validateCandles(snapshot.btcCandles?.['1h'],'1h',snapshot.serverTime);
  const b4=validateCandles(snapshot.btcCandles?.['4h'],'4h',snapshot.serverTime),bd=validateCandles(snapshot.btcCandles?.['1d'],'1d',snapshot.serverTime);
  const rel=btc.usable?relativeStrength(coinRows,btc.rows):null;
  const btcTimes=new Set(btc.rows.map(k=>k[0]));const pairs=coinRows.filter(k=>btcTimes.has(k[0]));
  const exact24=rel&&pairs.length>=25&&pairs.at(-1)[0]-pairs.at(-25)[0]===24*36e5;
  const b4trend=b4.usable?analyzeTimeframe(b4.rows).trend:'không rõ',bdtrend=bd.usable?analyzeTimeframe(bd.rows).trend:'không rõ';
  return {label:rel?.verdict??'Không đủ dữ liệu so sánh BTC',explanations:[`BTC khung ngày: ${bdtrend} ; khung 4 giờ: ${b4trend}.`,rel?`So sánh ${rel.hours} biến động giờ khớp thời gian; đây là liên hệ lịch sử, không bảo đảm tương lai.`:'Cần ít nhất 13 nến giờ khớp thời gian và liên tục để so sánh.'],metrics:[
    metric('relBtc24h','Hiệu suất so với BTC — 24 giờ',exact24?rel.rel24hPct:null,'điểm %','Lợi suất coin trừ lợi suất BTC qua đúng 24 giờ giữa các giá đóng đồng thời.','btcCandles.1h','returnCoin24h−returnBTC24h'),
    metric('correlation','Tương quan biến động giờ với BTC',rel?.correlation??null,'hệ số','Pearson trên tối đa 72 biến động giá đóng giờ; dấu âm là đi ngược nhau.','btcCandles.1h','corr(coin hourly returns,BTC hourly returns)'),
    metric('beta','Độ nhạy biến động so với BTC (Beta)',rel?.beta??null,'lần','Hiệp phương sai coin/BTC chia phương sai BTC trong cùng cửa sổ.','btcCandles.1h','cov(coin,BTC)/var(BTC)'),
    metric('upCapture','Mức đi theo khi BTC tăng',rel?.upCapture??null,'lần','Lợi suất giờ trung bình coin chia BTC trong những giờ BTC tăng từ 0,15%; cần ít nhất 3 mẫu.','btcCandles.1h','mean(coin returns)/mean(BTC returns), BTC≥0,15%'),
    metric('downCapture','Mức đi theo khi BTC giảm',rel?.downCapture??null,'lần','Lợi suất giờ trung bình coin chia BTC trong những giờ BTC giảm từ 0,15%; cần ít nhất 3 mẫu.','btcCandles.1h','mean(coin returns)/mean(BTC returns), BTC≤−0,15%'),
  ]};
}

function classification(snapshot, checked, current) {
  let c = null;
  if (checked["4h"].usable) {
    try { c = classifySticky({ k4h: checked["4h"].rows, k1d: checked["1d"].usable ? checked["1d"].rows : [], price: current, large: false, btc4h: (()=>{const b=validateCandles(snapshot.btcCandles?.["4h"], "4h", snapshot.serverTime);return b.usable?b.rows:[];})() }); } catch { c = null; }
  }
  const conflicts = (c?.conflicts || []).map((x) => typeof x === "string" ? x : x.vi || x.text || x.reason || JSON.stringify(x));
  return { label: c?.label ?? "KHÔNG RÕ", group: c?.group ?? "khong_ro", dir: c?.dir ?? null, traits: Array.isArray(c?.traits) ? c.traits : [], wait: c?.wait || null, conflicts };
}

export function buildFuturesReport(snapshot = {}) {
  const asset = describeFuturesAsset({ symbol: snapshot.symbol, ...snapshot.contract });
  const serverTime = finite(snapshot.serverTime), fetchedAt = dateMs(snapshot.fetchedAt), tickerLast = finite(snapshot.ticker?.lastPrice);
  const checked = Object.fromEntries(FRAMES.map((f) => [f, validateCandles(snapshot.candles?.[f], f, serverTime ?? -1)]));
  const timeframes = Object.fromEntries(FRAMES.map((f) => [f, frameReport(f, checked[f])]));
  const current = tickerLast ?? timeframes["1h"].lastClose ?? timeframes["4h"].lastClose;
  const premiumOK=fresh(snapshot.premiumIndex?.time,serverTime,5*60e3);
  const mark = premiumOK?finite(snapshot.premiumIndex?.markPrice):null, index = premiumOK?finite(snapshot.premiumIndex?.indexPrice):null;
  const daily = timeframes["1d"].trend, four = timeframes["4h"].trend;
  let summaryTrend = "không rõ";
  if (daily !== "không rõ" && four === daily) summaryTrend = daily;
  else if (daily !== "không rõ") summaryTrend = daily;
  const explanations = [`Xu hướng khung ngày: ${daily} ; khung 4 giờ: ${four}. Khung nhỏ chỉ hỗ trợ chọn thời điểm, không thay thế bối cảnh lớn.`];
  const conflicts = [];
  if (daily !== "không rõ" && four !== "không rõ" && daily !== four) conflicts.push(`Khung 4 giờ (${four}) chưa đồng thuận với khung ngày (${daily}).`);
  for (const f of ["1h", "15m"]) if (timeframes[f].trend !== "không rõ" && summaryTrend !== "không rõ" && timeframes[f].trend !== summaryTrend) conflicts.push(`Khung ${f} (${timeframes[f].trend}) ngược bối cảnh lớn (${summaryTrend}); một nhịp hồi ngắn chưa đủ để kết luận xu hướng lớn đã đảo chiều.`);
  const levels = { supports: [], resistances: [] };
  if (current > 0) for (const f of ["1h", "4h", "1d"]) if (checked[f].usable) {
    levels.supports.push(...buildConfirmedZones(checked[f].rows, f, "support", current));
    levels.resistances.push(...buildConfirmedZones(checked[f].rows, f, "resistance", current));
  }
  const qualityWarnings = ["Phân nhóm và vùng giá là quy tắc mô tả của dự án, không phải xác suất thắng đã kiểm định.", ...new Set(FRAMES.flatMap((f) => checked[f].warnings.map((w) => `${f}: ${w}`)))];
  const report = {
    version: 1, symbol: String(snapshot.symbol || ""), venue: "Binance USDⓈ-M Futures", asOf: fetchedAt !== null ? new Date(fetchedAt).toISOString() : serverTime !== null ? new Date(serverTime).toISOString() : null, serverTime,
    price: { last: tickerLast, mark, index, change24hPct: finite(snapshot.ticker?.priceChangePercent), volume24hUSDT: finite(snapshot.ticker?.quoteVolume), basisPct: mark !== null && index > 0 ? (mark / index - 1) * 100 : null },
    timeframes,
    summary: { trend: summaryTrend, label: summaryTrend === "không rõ" ? "Chưa đủ dữ liệu xu hướng" : `Bối cảnh ${summaryTrend}`, explanations, conflicts },
    classification: classification(snapshot, checked, current),
    levels,
    derivatives: derivatives(snapshot, current),
    market: asset.isTradFi ? { applicable: false, label: 'Tài sản truyền thống', explanations: ['Đánh giá từ chính hợp đồng Binance; không dùng BTC làm điều kiện xác nhận.'], metrics: [] } : market(snapshot, checked["1h"].usable ? checked["1h"].rows : []),
    quality: { missing: [...(Array.isArray(snapshot.missing) ? snapshot.missing : []), ...FRAMES.flatMap(f => timeframes[f].indicators.filter(m => m.status === "missing").map(m => ({key: `${f}.${m.id}`, reason: m.explanation})))], warnings: qualityWarnings, sources: Array.isArray(snapshot.sources) ? snapshot.sources : [] },
    setups: buildFuturesSetups({ checked, timeframes, current: tickerLast, serverTime }),
    positioning: buildPositioningContext(snapshot, { checked, timeframes }),
    chart: { candles: (checked["4h"].usable ? checked["4h"].rows : []).slice(-120).map((k) => [k[0], k[1], k[2], k[3], k[4], k[7]]) },
  };
  if (asset.isTradFi) report.positioning.capitalization = { estimateUSDT: null, reason: 'Không áp dụng vốn hóa coin cho hợp đồng tài sản truyền thống.' };
  const extra = [...report.derivatives.metrics,...report.market.metrics].filter(m=>m.status==='missing').map(m=>({key:m.id,reason:m.explanation}));
  report.quality.missing.push(...extra, ...FRAMES.filter(f=>!checked[f].usable).map(f=>({key:`candles.${f}`,reason:checked[f].warnings.join(" ")})));
  report.smallCapFundingShort = asset.isTradFi ? { status: 'not_applicable', reason: 'Không áp dụng bộ lọc coin vốn hóa nhỏ cho tài sản truyền thống.' } : buildSmallCapFundingShort({ snapshot, checked, timeframes, positioning: report.positioning,
    fundingIntervalHours: report.derivatives.metrics.find(m => m.id === 'fundingIntervalHours')?.value ?? null,
    spotChecked: validateCandles(snapshot.spotCandles1h, '1h', serverTime ?? -1) });
  report.asset = asset;
  report.timing = buildFuturesTiming({ checked, timeframes, current: tickerLast, serverTime, setups: report.setups });
  return report;
}
