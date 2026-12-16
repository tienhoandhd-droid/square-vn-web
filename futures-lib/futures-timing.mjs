// Conditional rules on validated closed candles; no network or execution.
import { atr } from './indicators.mjs';
import { buildConfirmedZones } from './futures-levels.mjs';
const HOUR=3600000;
const positive=v=>typeof v==='number'&&Number.isFinite(v)&&v>0;
const fmt=v=>new Intl.NumberFormat('vi-VN',{maximumFractionDigits:6}).format(v);
const frameName=f=>({'1h':'1 giờ','4h':'4 giờ','1d':'ngày'}[f]||f);
const patternName={trend:'Hồi về vùng theo xu hướng',breakout:'Phá vỡ và kiểm tra lại vùng',reversal:'Đảo chiều cấu trúc và kiểm tra lại vùng'};
function blank(type,side){return {type,side,pattern:patternName[type],status:'missing',reason:'Chưa đủ giá hiện tại và nến đóng còn mới, liên tục trên khung 1 giờ, 4 giờ và ngày.',entry:null,stop:null,target:null,rewardRisk:null,confirmation:null,steps:[]};}
function zonesBefore(rows,side,reference){
 return buildConfirmedZones(rows,'1h',side,reference,{filterByPrice:false,max:Infinity}).filter(z=>{
  const confirmed=Math.max(...z.pivots.map(p=>p.confirmedAt));
  return !rows.some(k=>k[6]>confirmed&&(side==='support'?k[4]<z.low:k[4]>z.high));
 });
}
function priorContraryStructure(rows,up,reference){
 const highs=buildConfirmedZones(rows,'1h','resistance',reference,{filterByPrice:false,max:Infinity}).flatMap(z=>z.pivots).sort((a,b)=>a.time-b.time);
 const lows=buildConfirmedZones(rows,'1h','support',reference,{filterByPrice:false,max:Infinity}).flatMap(z=>z.pivots).sort((a,b)=>a.time-b.time);
 if(highs.length<2||lows.length<2)return false;
 return up?highs.at(-1).price<highs.at(-2).price&&lows.at(-1).price<lows.at(-2).price:highs.at(-1).price>highs.at(-2).price&&lows.at(-1).price>lows.at(-2).price;
}
function structural(type,side,{checked,timeframes,current,serverTime}){
 const result=blank(type,side),up=side==='long',rows=checked['1h'].rows;
 const trend=up?'tăng':'giảm';
 result.status='wait_confirmation';
 result.reason=`Chưa có nến 1 giờ đóng phá ${up?'kháng cự':'hỗ trợ'} và kiểm tra lại vùng với xác nhận ${up?'tăng':'giảm'}.`;
 result.steps=[`Chờ nến 1 giờ đóng ${up?'trên kháng cự':'dưới hỗ trợ'}`, 'Chờ nến sau kiểm tra lại vùng và đóng xác nhận', 'Chỉ cân nhắc khi giá còn trong vùng vào và lợi nhuận/rủi ro ≥ 1,5'];
 if(type==='breakout'&&(timeframes['1d'].trend!==trend||timeframes['4h'].trend!==trend))return {...result,status:'wait_trend',reason:`Chờ khung ngày và 4 giờ cùng ${trend} để theo phá vỡ thuận xu hướng.`};
 for(let i=rows.length-1;i>=Math.max(50,rows.length-12);i--){
  const br=rows[i],previous=rows[i-1],historical=rows.slice(0,i),reference=previous[4];
  if(type==='reversal'&&!priorContraryStructure(historical,up,reference))continue;
  const broken=zonesBefore(historical,up?'resistance':'support',reference)
   .filter(z=>up?previous[4]<=z.high&&br[4]>z.high:previous[4]>=z.low&&br[4]<z.low)
   .sort((a,b)=>b.touches-a.touches||Math.abs(a.center-reference)-Math.abs(b.center-reference))[0];
  if(!broken)continue;
  const volatility=atr(historical);if(!positive(volatility))continue;
  const entry=up?{low:broken.high,high:broken.high+0.25*volatility}:{low:broken.low-0.25*volatility,high:broken.low};
  const stop=up?broken.low-0.25*volatility:broken.high+0.25*volatility;
  const opposite=zonesBefore(historical,up?'resistance':'support',reference).filter(z=>up?z.low>entry.high:z.high<entry.low)
   .sort((a,b)=>up?a.low-b.low:b.high-a.high)[0];
  // Preserve the historical geometry, but do not reuse a target that has since broken.
  const targetStillValid=opposite&&!rows.slice(i).some(k=>up?k[4]>opposite.high:k[4]<opposite.low);
  const target=targetStillValid?{price:up?opposite.low:opposite.high,timeframe:'1h'}:null;
  const risk=up?entry.high-stop:stop-entry.low;
  if(!positive(entry.low)||!positive(stop)||!positive(risk))continue;
  const rewardRisk=target?(up?target.price-entry.high:entry.low-target.price)/risk:null;
  const later=rows.slice(i+1),trigger=rows.at(-1);
  const touched=up?trigger[3]<=entry.low&&trigger[2]>=broken.low:trigger[2]>=entry.high&&trigger[3]<=broken.high;
  const confirmed=later.length>0&&touched&&(up?trigger[4]>broken.high&&trigger[4]>trigger[1]:trigger[4]<broken.low&&trigger[4]<trigger[1]);
  const s={...result,zone:broken,atr:volatility,entry,stop,target,rewardRisk,breakOpenTime:br[0],breakTime:br[6],
   pattern:type==='reversal'?`Đảo chiều cấu trúc: ${up?'đỉnh thấp, đáy thấp rồi phá kháng cự':'đỉnh cao, đáy cao rồi phá hỗ trợ'}`:patternName[type],
   confirmation:{openTime:trigger[0],closeTime:trigger[6],confirmed,touched},
   reason:`Nến 1 giờ đã đóng phá vùng; chờ nến sau kiểm tra lại ${fmt(entry.low)}–${fmt(entry.high)} USDT, có thân ${up?'tăng':'giảm'} và đóng ${up?'trên':'dưới'} vùng.`};
  if((up?current<=stop:current>=stop)||later.some(k=>up?k[4]<broken.low||k[3]<=stop:k[4]>broken.high||k[2]>=stop))return {...s,status:'invalidated',reason:'Giá đã vượt cắt lỗ hoặc nến 1 giờ sau phá vỡ đã thất bại khi kiểm tra lại vùng. Chờ cấu trúc mới.'};
  if(!confirmed)return {...s,status:'wait_confirmation'};
  if(current<entry.low||current>entry.high)return {...s,status:'wait_retest',reason:'Nến 1 giờ kiểm tra lại đã xác nhận, nhưng giá hiện tại ngoài vùng vào. Chờ cơ hội mới, không đuổi giá.'};
  if(rewardRisk===null||rewardRisk<1.5)return {...s,status:'wait_room',reason:'Chưa có mục tiêu đối diện còn hiệu lực cho lợi nhuận/rủi ro từ 1,5 lần.'};
  return {...s,status:'ready',reason:`Có thể cân nhắc ${up?'Long':'Short'} theo ${type==='reversal'?'đảo chiều cấu trúc':'phá vỡ'}: nến 1 giờ đã đóng xác nhận kiểm tra lại, giá còn trong vùng vào và lợi nhuận/rủi ro đạt ${fmt(rewardRisk)} lần; quản lý vốn trước khi vào lệnh.`};
 }
 return result;
}
export function buildFuturesTiming({checked={},timeframes={},current,serverTime,setups={}}={}){
 const valid=positive(current)&&Number.isFinite(serverTime)&&['1h','4h','1d'].every(f=>checked[f]?.usable&&checked[f].rows.length>=50);
 const evidence=[];
 for(const f of ['1d','4h','1h']){
  const tf=timeframes[f];if(!tf)continue;
  const metric=id=>tf.indicators?.find(m=>m.id===id)?.value;
  const ema20=metric('ema20'),ema50=metric('ema50');
  if(positive(ema20)&&positive(ema50)&&positive(tf.lastClose))evidence.push(`${frameName(f)}: giá đóng ${fmt(tf.lastClose)}, EMA20 ${fmt(ema20)}, EMA50 ${fmt(ema50)} USDT; xu hướng ${tf.trend}.`);
  else if(positive(ema20)&&positive(ema50))evidence.push(`${frameName(f)}: EMA20 ${fmt(ema20)}, EMA50 ${fmt(ema50)} USDT; xu hướng ${tf.trend}.`);
 }
 for(const [id,label,unit] of [['rsi14','RSI14','điểm'],['macdHistogram','MACD histogram','USDT'],['volumeVs20','Khối lượng / 20 nến trước','lần']]){
  const v=timeframes['1h']?.indicators?.find(m=>m.id===id)?.value;
  if(typeof v==='number'&&Number.isFinite(v))evidence.push(`1 giờ: ${label} ${fmt(v)} ${unit}. ${id==='rsi14'?'RSI riêng lẻ không xác nhận đảo chiều.':id==='volumeVs20'?'Khối lượng chỉ bổ trợ, không tự xác định chiều.':'Dấu của histogram mô tả động lượng, không tự xác nhận vào lệnh.'}`);
 }
 const scenarios=['trend','breakout','reversal'].flatMap(type=>['long','short'].map(side=>{
  if(!valid)return blank(type,side);
  if(type!=='trend')return structural(type,side,{checked,timeframes,current,serverTime});
  const s=setups[side];return {...blank(type,side),...s,type,side,pattern:patternName[type],steps:['Ngày và 4 giờ đồng thuận theo EMA20/EMA50','Chờ nến 1 giờ chạm vùng rồi đóng bật lại đúng chiều','Sau xác nhận, giá phải còn trong vùng vào; lợi nhuận/rủi ro ≥ 1,5']};
 }));
 const ready=scenarios.find(s=>s.status==='ready');
 const preferredSide=ready?.side??(timeframes['1d']?.trend===timeframes['4h']?.trend?(timeframes['1d']?.trend==='tăng'?'long':timeframes['1d']?.trend==='giảm'?'short':null):null);
 const waiting=scenarios.find(s=>s.side===preferredSide&&s.entry&&!['invalidated','missing'].includes(s.status));
 const context=preferredSide&&!ready?`Ngày và 4 giờ cùng ${preferredSide==='long'?'tăng':'giảm'} theo giá đóng, EMA20 và EMA50. `:'';
 const summary=ready?`${ready.pattern}: ${ready.reason}`:valid?`${context}${waiting?`${waiting.pattern}: ${waiting.reason}`:'Chưa có kịch bản đủ điều kiện vào tại lần tra cứu. Xem điều kiện cần chờ bên dưới.'}`:'Chưa đủ dữ liệu mới để tư vấn thời điểm vào lệnh.';
 return {preferredSide,summary,evidence,scenarios,notes:['Các quy tắc chưa được kiểm định lợi nhuận; không phải xác suất thắng.','Vùng vào chỉ có ý nghĩa sau nến xác nhận đóng và giá còn trong vùng; chạm vùng đơn thuần chưa đủ.','Cắt lỗ là ngưỡng giá; không chờ nến đóng nếu giá đã vượt cắt lỗ. Mục tiêu và RR chưa trừ phí, funding và trượt giá.']};
}
