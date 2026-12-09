const MISSING = 'Thiếu dữ liệu';
const ALLOWED_SOURCE_HOSTS = new Set(['fapi.binance.com', 'www.binance.com', 'api.binance.com']);
const FRAME_LABELS = { '15m': '15 phút', '1h': '1 giờ', '4h': '4 giờ', '1d': '1 ngày' };
const GROUP_LABELS = { khong_ro: 'Chưa xác định', xu_huong: 'Theo xu hướng', dao_chieu: 'Đảo chiều', pha_vo: 'Phá vỡ vùng giá', vung_gia: 'Dao động trong vùng giá' };
const DIRECTION_LABELS = { long: 'Hướng tăng', short: 'Hướng giảm', tang: 'Hướng tăng', giam: 'Hướng giảm' };
const SOURCE_LABELS = { exchangeInfo: 'Thông tin hợp đồng', serverTime: 'Thời gian sàn', ticker: 'Giá và giao dịch 24 giờ', premiumIndex: 'Giá đánh dấu, giá chỉ số và phí duy trì vị thế', openInterest: 'Vị thế đang mở', oiHistory: 'Lịch sử vị thế mở', oiFastHistory: 'OI ngắn hạn lấy mẫu 5 phút', spotContract: 'Hợp đồng giao ngay đúng tài sản', spotCandles1h: 'Nến giao ngay 1 giờ đối chiếu lực mua', fundingHistory: 'Lịch sử phí duy trì vị thế', fundingInfo: 'Chu kỳ phí duy trì vị thế', topPositionRatio: 'Tỷ lệ vị thế của nhóm tài khoản lớn', topAccountRatio: 'Tỷ lệ tài khoản của nhóm tài khoản lớn', globalAccountRatio: 'Tỷ lệ toàn bộ tài khoản', depth: 'Sổ lệnh chờ' };

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>'"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[char]);
}

function safeUrl(value) {
  try {
    const url = new URL(String(value));
    return url.protocol === 'https:' && ALLOWED_SOURCE_HOSTS.has(url.hostname) ? url.href : null;
  } catch { return null; }
}

function finite(value) { return typeof value === 'number' && Number.isFinite(value); }
function text(value, fallback = MISSING) { return value === null || value === undefined || value === '' ? fallback : escapeHtml(value); }
function frameLabel(frame) { return text(FRAME_LABELS[frame] || frame); }
function sourceLabel(key) {
  const match = /^(btcCandles|candles)\.(15m|1h|4h|1d)$/.exec(String(key));
  return match ? `Nến ${match[1] === 'btcCandles' ? 'BTC ' : ''}${frameLabel(match[2])}` : text(SOURCE_LABELS[key] || key);
}
function number(value, maximumFractionDigits = 8) {
  return finite(value) ? new Intl.NumberFormat('vi-VN', Math.abs(value)>0 && Math.abs(value)<1 ? {maximumSignificantDigits:8} : {maximumFractionDigits}).format(value) : MISSING;
}
function percent(value) { return finite(value) ? `${number(value, 4)}%` : MISSING; }
function time(value) {
  const date = new Date(value);
  return value && !Number.isNaN(date.valueOf()) ? `${date.toLocaleDateString('vi-VN', {timeZone:'Asia/Ho_Chi_Minh'})} ${date.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', timeZoneName: 'short', timeZone:'Asia/Ho_Chi_Minh' })}` : MISSING;
}
function metricValue(metric) {
  if (!finite(metric?.value)) return MISSING;
  if (metric.unit === '%') return percent(metric.value);
  return `${number(metric.value)}${metric.unit ? ` ${escapeHtml(metric.unit)}` : ''}`;
}
function metricRow(metric) {
  const formula = metric?.formula ? `<details class="formula"><summary>Chi tiết công thức</summary><p>${text(metric.formula)}</p><p>Ký hiệu: C là giá đóng cửa; H/L là giá cao nhất/thấp nhất; SMA là trung bình đơn; EMA là trung bình hàm mũ; làm mượt Wilder dùng hệ số 1/số kỳ. Các kỳ được tính theo số nến của khung đang xem.</p></details>` : '';
  return `<article class="metric ${metric?.status === 'missing' ? 'is-missing' : ''}"><div><h4>${text(metric?.label)}</h4><p>${text(metric?.explanation)}</p>${formula}</div><strong>${metricValue(metric)}</strong></article>`;
}

function renderSetupCard(scenario, side, assessment = []) {
  const up = side === 'long';
  const labels = { ready: 'Đủ điều kiện tham khảo', wait_trend: 'Chờ xu hướng đồng thuận', wait_confirmation: 'Chờ nến xác nhận', wait_retest: 'Chờ giá kiểm tra lại vùng', wait_room: 'Chưa đủ khoảng trống giá', invalidated: 'Kịch bản không còn hiệu lực', missing: 'Chưa đủ dữ liệu' };
  const hasLevels = finite(scenario?.entry?.low) && finite(scenario?.entry?.high) && finite(scenario?.stop);
  const c = scenario?.confirmation;
  return `<article class="setup-card ${up ? 'support' : 'resistance'}"><h4>${up ? 'Long — Mua theo kỳ vọng tăng' : 'Short — Bán theo kỳ vọng giảm'}</h4>
    <p class="setup-status">${text(labels[scenario?.status] || labels.missing)}</p><p>${text(scenario?.reason, 'Chưa có đủ dữ liệu để lập kịch bản.')}</p>
    <p><b>Giai đoạn cần tìm:</b> ${up ? 'Giá điều chỉnh về hỗ trợ trong xu hướng tăng, sau đó có nến 1 giờ xác nhận bật lại.' : 'Giá hồi lên kháng cự trong xu hướng giảm, sau đó có nến 1 giờ xác nhận bị đẩy xuống.'}</p>
    ${hasLevels ? `<dl class="setup-levels"><div><dt>Vùng vào dự kiến</dt><dd>${number(scenario.entry.low)} – ${number(scenario.entry.high)} USDT</dd></div>
    <div><dt>Cắt lỗ tham khảo</dt><dd>${number(scenario.stop)} USDT</dd></div>
    <div><dt>Khoảng cách tới cắt lỗ</dt><dd>${percent(scenario.riskPct?.min)} – ${percent(scenario.riskPct?.max)} giá vào; chưa tính đòn bẩy</dd></div>
    <div><dt>Lợi nhuận/rủi ro tới vùng cản đối diện</dt><dd>${finite(scenario.rewardRisk) ? `${number(scenario.rewardRisk, 2)} lần` : 'Chưa đánh giá được'}</dd></div></dl>
    <p class="setup-basis">Cơ sở: vùng ${up ? 'hỗ trợ' : 'kháng cự'} ${number(scenario.zone?.low)} – ${number(scenario.zone?.high)} USDT, khung ${frameLabel(scenario.zone?.timeframe)}; ${number(scenario.zone?.touches, 0)} đỉnh/đáy đã xác nhận. ATR của khung này: ${number(scenario.atr)} USDT. ${scenario.zone?.touches === 1 ? 'Chỉ có một đỉnh/đáy làm bằng chứng; vùng còn yếu.' : ''}</p>
    ${scenario.target ? `<p class="setup-basis">Vùng cản dùng để đối chiếu: ${number(scenario.target.price)} USDT, khung ${frameLabel(scenario.target.timeframe)}. Đây là mốc tham khảo để tính khoảng trống giá.</p>` : ''}` : '<p class="empty-copy">Chưa có vùng vào và mức cắt lỗ đủ cơ sở.</p>'}
    ${c ? `<details><summary>Nến 1 giờ vừa đóng đã xác nhận chưa?</summary><p>${c.confirmed ? 'Đã đạt điều kiện nến của kịch bản.' : 'Chưa đạt đầy đủ điều kiện nến của kịch bản.'} Nến đóng lúc ${time(c.closeTime)}.</p><p>Mở cửa ${number(c.open)}; cao nhất ${number(c.high)}; thấp nhất ${number(c.low)}; đóng cửa ${number(c.close)} USDT.</p><p>${up ? 'Cần giá chạm vùng hỗ trợ, đóng trên biên trên và đóng cao hơn mở cửa; giá đóng nến trước ở trên hoặc bằng biên trên.' : 'Cần giá chạm vùng kháng cự, đóng dưới biên dưới và đóng thấp hơn mở cửa; giá đóng nến trước ở dưới hoặc bằng biên dưới.'} Vùng giá phải được xác nhận từ trước khi nến này bắt đầu.</p></details>` : ''}
    ${assessment.length ? `<details><summary>Đối chiếu funding, OI, khối lượng và vốn hóa</summary><ul class="notes">${assessment.map(line => `<li>${text(line)}</li>`).join('')}</ul></details>` : ''}
  </article>`;
}

function renderSetups(setups, positioning) {
  return `<section class="panel setups" aria-label="Kịch bản vào lệnh và cắt lỗ"><p class="eyebrow">Điều kiện cần chờ theo từng hướng</p><h3>Kịch bản vào lệnh và cắt lỗ</h3>
    <p>Đọc trạng thái trước khi xem mức giá. “Đã có nến xác nhận” chỉ là một điều kiện; cần kiểm tra xu hướng, giá hiện tại và khoảng trống tới vùng cản đối diện.</p>
    <div class="two-col">${renderSetupCard(setups?.long, 'long', positioning?.assessments?.long)}${renderSetupCard(setups?.short, 'short', positioning?.assessments?.short)}</div>
    <details class="candle-guide" open><summary>Nến xác nhận bật lại là gì?</summary>
    <p><b>Với Long:</b> giá đang ở trên hỗ trợ rồi giảm về thử vùng này. Trong nến 1 giờ, giá thấp nhất đi vào vùng hỗ trợ; đến khi nến đóng, giá đóng cửa nằm trên biên trên của vùng và cao hơn giá mở cửa. Điều đó cho thấy giá đã phản ứng tăng sau khi chạm hỗ trợ trong giờ vừa qua.</p>
    <p><b>Ví dụ minh họa, không phải giá thị trường:</b> hỗ trợ từ 100 đến 102 USDT. Nến trước đóng ở 103; nến tiếp theo mở ở 102,5, giảm xuống 101 rồi đóng ở 103 USDT. Nến này đạt điều kiện bật lại của trang. Nếu chỉ tăng lên 103 khi nến chưa đóng, hoặc là nến xanh nhưng vẫn đóng dưới 102, thì chưa đủ điều kiện.</p>
    <p><b>Với Short:</b> làm ngược lại: giá từ dưới hồi lên thử kháng cự, rồi nến 1 giờ đóng dưới biên dưới của vùng và thấp hơn giá mở cửa. Ví dụ kháng cự 110–112 USDT, nến trước đóng ở 109; nến sau mở ở 109,5, lên 111 rồi đóng ở 109 USDT.</p>
    <p>Đây là cách xác nhận cụ thể của trang, không phải cứ có nến xanh, râu nến dài hay tên một mẫu nến là đủ. Nến xác nhận không bảo đảm giá sẽ tiếp tục đi đúng hướng.</p></details>
    <details><summary>Cách hiểu vùng vào và mức cắt lỗ</summary><p>Vùng vào được tính từ biên hỗ trợ/kháng cự ra ngoài 0,25 ATR. ATR đo biên độ dao động; cắt lỗ nằm qua biên đối diện thêm 0,25 ATR của khung tạo vùng. Các hệ số này là quy tắc tham khảo của dự án.</p><p>Cắt lỗ là ngưỡng giá để giới hạn rủi ro, khác với việc chờ nến đóng xuyên vùng để đánh giá cấu trúc. Nếu chọn áp dụng ngưỡng này, không chờ nến đóng mới xử lý cắt lỗ. Trang không đặt lệnh; cần kiểm tra loại giá kích hoạt trên sàn và khả năng trượt giá.</p><p>Tỷ lệ lợi nhuận/rủi ro tính theo biên vào bất lợi, chưa tính phí. Khoảng cách cắt lỗ theo phần trăm giá không phải phần trăm lỗ trên tài khoản khi dùng đòn bẩy.</p></details>
    <ul class="notes">${(setups?.notes || []).map(note => `<li>${text(note)}</li>`).join('')}</ul></section>`;
}

function renderPositioning(data) {
  if (!data) return '';
  const funding = data.funding || {}, cap = data.capitalization || {};
  const payment = cost => !finite(cost) ? MISSING : cost === 0 ? 'Không thu/trả ở tỷ lệ hiện tại' : `${cost > 0 ? 'Trả' : 'Nhận'} khoảng ${number(Math.abs(cost), 4)} USDT mỗi kỳ`;
  const candidates = data.reversals || [];
  return `<section class="panel"><p class="eyebrow">Chi phí giữ vị thế</p><h3>Funding âm nghĩa là gì?</h3>
    <p><b>Funding âm: Short trả Long.</b> Funding dương: Long trả Short. Khoản này được tính trên giá trị vị thế khi giữ qua kỳ thanh toán; đây không phải tiền vay hay số tiền nợ cá nhân mà trang đã tra cứu.</p>
    <div class="price-grid funding-grid"><article><span>Tỷ lệ hiện tại do Binance công bố</span><b>${percent(funding.ratePct)} / kỳ</b></article><article><span>Vị thế Long trị giá 1.000 USDT</span><b>${payment(funding.longCostPer1000)}</b></article><article><span>Vị thế Short trị giá 1.000 USDT</span><b>${payment(funding.shortCostPer1000)}</b></article></div>
    <p class="setup-basis">Quan sát lúc ${time(funding.observedAt)}. Kỳ thanh toán tiếp theo: ${time(funding.nextAt)}. Kỳ đã thanh toán gần nhất: ${percent(funding.lastSettledRatePct)} lúc ${time(funding.lastSettledAt)}.</p>
    <details><summary>Có thể chọn điểm vào chỉ vì funding âm không?</summary><p>Funding âm không đủ để mở Long hoặc Short. Nếu giá tiếp tục giảm, tìm nhịp hồi lên kháng cự và nến xác nhận giảm cho Short; tính thêm khoản funding phải trả. Nếu giá ngừng tạo đáy thấp hơn, tạo đáy cao hơn rồi phá đỉnh hồi, mới theo dõi khả năng đảo chiều tăng. Giá và OI tăng khi funding âm là lý do theo dõi rủi ro ép Short, chưa chứng minh có thanh lý.</p><p>Ví dụ minh họa: funding −0,01% với vị thế Short trị giá 1.000 USDT tương ứng trả khoảng 0,10 USDT nếu giữ qua kỳ áp dụng. Dùng đòn bẩy làm giá trị vị thế lớn hơn tiền ký quỹ, nên không tính phí chỉ trên tiền ký quỹ. Tỷ lệ và giá trị vị thế có thể đổi; ví dụ không phải số phí tương lai cố định.</p><p><a href="https://www.binance.com/en/support/faq/detail/360033525031" target="_blank" rel="noopener noreferrer">Cơ chế funding do Binance giải thích</a></p></details></section>
    <section class="panel"><p class="eyebrow">Mức tham gia của thị trường</p><h3>Giá, OI và khối lượng theo mốc</h3><p>So sánh các khoảng đã kết thúc bằng nến 1 giờ. OI chỉ được đối chiếu khi có hai mẫu đúng thời điểm đầu và cuối kỳ; thiếu mẫu thì để trống, không lấy số gần đúng thay thế.</p>
    <div class="evidence-grid">${(data.windows || []).map(w => `<article class="setup-card"><h4>${number(w.hours, 0)} giờ</h4><p class="setup-basis">Từ ${time(w.startTime)}<br>đến ${time(w.endTime)}</p><dl class="setup-levels"><div><dt>Thay đổi giá</dt><dd>${percent(w.priceChangePct)}</dd></div><div><dt>Thay đổi lượng vị thế mở (OI)</dt><dd>${percent(w.oiChangePct)}</dd></div><div><dt>Giá trị giao dịch Futures</dt><dd>${finite(w.quoteVolume) ? `${number(w.quoteVolume, 2)} USDT` : MISSING}</dd></div><div><dt>So với kỳ liền trước cùng độ dài</dt><dd>${finite(w.volumeVsPrevious) ? `${number(w.volumeVsPrevious, 2)} lần` : MISSING}</dd></div><div><dt>Tỷ trọng mua chủ động</dt><dd>${percent(w.takerBuyPct)}</dd></div></dl><p>${text(w.interpretation)}</p></article>`).join('')}</div>
    <p class="setup-basis">OI tăng nghĩa là lượng vị thế đang mở tăng; một hợp đồng có cả bên Long và bên Short. Khối lượng là tổng giá trị giao dịch trong kỳ, có thể gồm giao dịch mở, đóng và giao dịch lặp. Hai chỉ số này không phải số tiền thật nạp vào sàn.</p></section>
    <section class="panel"><p class="eyebrow">Bối cảnh quy mô coin</p><h3>Vốn hóa coin ước tính</h3><div class="price-grid"><article><span>Nguồn cung lưu hành</span><b>${number(cap.supply)}</b></article><article><span>Vốn hóa ước tính theo giá chỉ số</span><b>${finite(cap.estimateUSDT) ? `${number(cap.estimateUSDT, 2)} USDT` : MISSING}</b></article><article><span>Giá trị Futures 24 giờ / vốn hóa ước tính</span><b>${percent(cap.volumeToCapPct)}</b></article></div><p>${text(cap.reason)}</p><p class="setup-basis">Thời điểm nguồn cung: ${time(cap.supplyAsOf)}; thời điểm giá chỉ số: ${time(cap.priceAsOf)}. Nguồn cung lấy từ CMC qua thống kê OI của Binance. Hợp đồng có hệ số nhân chưa xác minh sẽ không được tính vốn hóa.</p><p>Vốn hóa là giá × nguồn cung lưu hành, không phải thanh khoản hay tiền thật đã đổ vào coin. Tỷ lệ giao dịch Futures/vốn hóa là giá trị danh nghĩa, có đòn bẩy và giao dịch lặp; không tự quyết định hướng Long/Short. Cần xem thêm chênh lệch giá mua/bán và độ sâu sổ lệnh.</p></section>
    <section class="panel"><p class="eyebrow">Cấu trúc giá thay đổi</p><h3>Theo dõi đảo chiều</h3><p>Đảo chiều tăng cần có xu hướng giảm trước đó, hình thành đáy cao hơn rồi nến đóng vượt đỉnh hồi. Đảo chiều giảm cần xu hướng tăng trước đó, đỉnh thấp hơn rồi nến đóng thủng đáy hồi. Một nến bật lại hoặc RSI quá mua/quá bán chưa đủ chứng minh đảo chiều.</p>
    ${candidates.length ? `<div class="two-col">${candidates.map(c => `<article class="setup-card ${c.side === 'long' ? 'support' : 'resistance'}"><h4>${c.side === 'long' ? 'Long — Cấu trúc đảo chiều tăng' : 'Short — Cấu trúc đảo chiều giảm'} · ${frameLabel(c.timeframe)}</h4><p class="setup-status">${c.status === 'invalidated' ? 'Kịch bản không còn hiệu lực' : 'Theo dõi, chưa phải tín hiệu vào ngay'}</p><p>${text(c.reason)}</p><dl class="setup-levels"><div><dt>Vùng chờ kiểm tra lại mốc phá</dt><dd>${number(c.entry?.low)} – ${number(c.entry?.high)} USDT</dd></div><div><dt>Cắt lỗ cấu trúc tham khảo</dt><dd>${number(c.stop)} USDT</dd></div><div><dt>Mốc đã phá bằng nến đóng</dt><dd>${number(c.breakLevel)} USDT · ${time(c.breakTime)}</dd></div></dl><p class="setup-basis">${c.side === 'long' ? 'Đáy đầu' : 'Đỉnh đầu'}: ${number(c.firstExtreme)}; ${c.side === 'long' ? 'đáy sau cao hơn' : 'đỉnh sau thấp hơn'}: ${number(c.secondExtreme)} USDT. Nến phá cách nến mới nhất ${number(c.ageBars, 0)} nến; khối lượng nến phá so với 20 nến trước: ${finite(c.volumeAtBreakVs20) ? `${number(c.volumeAtBreakVs20, 2)} lần` : MISSING}.</p><p>Xu hướng ngày hiện tại: ${text(c.dailyTrend)}. Đảo chiều ở khung nhỏ có thể chỉ là nhịp hồi của khung lớn. Chờ giá kiểm tra lại vùng và nến xác nhận mới; đối chiếu vùng cản, tỷ lệ lợi nhuận/rủi ro, funding, OI và khối lượng trước khi cân nhắc.</p></article>`).join('')}</div>` : '<p class="empty-copy">Chưa thấy cấu trúc đảo chiều đủ điều kiện trong nến 1 giờ/4 giờ hợp lệ hiện có. Tiếp tục chờ, không suy ra điểm vào từ riêng dấu funding.</p>'}
    <details><summary>Vùng vào và cắt lỗ đảo chiều được tính thế nào?</summary><p>Vùng theo dõi nằm từ mốc phá ra ngoài 0,25 ATR của khung phát hiện. Cắt lỗ Long nằm dưới đáy cao hơn thêm 0,25 ATR; cắt lỗ Short nằm trên đỉnh thấp hơn thêm 0,25 ATR. Đây là mức có điều kiện, chưa được xác nhận là có thể vào ngay và chưa có mục tiêu đủ cơ sở để xác nhận tỷ lệ lợi nhuận/rủi ro.</p></details></section>`;
}

function renderSmallCap(data) {
  if (!data) return '';
  const labels = { missing: 'Chưa đủ dữ liệu để đánh giá', excluded: 'Chưa thuộc bộ lọc này', watch_rebound: 'Chờ nhịp hồi rồi suy yếu', wait_flow: 'Chưa xác nhận lực mua yếu', avoid_squeeze: 'Cần tránh rủi ro ép Short', wait_trend: 'Chờ xu hướng 1 giờ giảm', wait_break: 'Chờ nến 15 phút mất hỗ trợ', wait_room: 'Chưa đủ khoảng trống giá', invalidated: 'Kịch bản không còn hiệu lực', watch_retest: 'Theo dõi kiểm tra lại vùng đã mất' };
  const evidence = data.evidence || {}, funding = evidence.funding || {}, rebound = evidence.rebound, cost = data.costScenario, rules = data.rules || {};
  const flow = (title, item) => `<article class="setup-card"><h4>${title}</h4><dl class="setup-levels"><div><dt>Mua chủ động trong khoảng hồi</dt><dd>${percent(item?.buySharePct)}</dd></div><div><dt>Giá trị giao dịch trung bình / 20 nến trước đáy</dt><dd>${finite(item?.volumeVsBefore) ? `${number(item.volumeVsBefore, 2)} lần` : MISSING}</dd></div></dl></article>`;
  return `<section class="panel smallcap-panel" aria-label="Coin nhỏ và funding bất thường"><p class="eyebrow">Sàng lọc riêng theo từng coin đang tra cứu</p><h3>Coin nhỏ: funding sâu, theo dõi hồi yếu trong phiên</h3><p class="setup-status">${text(labels[data.status] || labels.missing)}</p><p>${text(data.reason)}</p>
    <p>Khung 1 giờ đọc nhịp hồi; nến 15 phút xác nhận mất hỗ trợ; OI lấy mẫu 5 phút để ghép đúng khoảng 15 phút. Coin nhỏ có thể đổi trạng thái rất nhanh. Đây là dữ liệu tại lần tra cứu: nhấn Phân tích để cập nhật, không xem là tín hiệu liên tục hay dự báo giá chắc chắn giảm.</p>
    <details><summary>Điều kiện coin nhỏ và funding bất thường</summary><p>Vốn hóa ước tính không quá ${number(rules.maxCapUSDT, 0)} USDT. Độ lớn funding từ ${percent(rules.fundingFloor8hPct)} sau khi quy đổi về 8 giờ và nằm từ phân vị ${number(rules.fundingPercentile, 0)} của lịch sử coin. Cần ít nhất ${number(rules.minFundingSamples, 0)} khoảng thanh toán liên tiếp khớp chu kỳ hiện tại do sàn công bố; thiếu hoặc đổi kỳ thì chờ đủ dữ liệu.</p><p>Quy đổi 8 giờ chỉ để so sánh độ lớn giữa các chu kỳ, không phải dự báo thu/trả trong 8 giờ. Các ngưỡng là quy tắc dự án, chưa được kiểm định lợi nhuận.</p></details>
    ${finite(evidence.capUSDT) ? `<p class="setup-basis">Vốn hóa coin ước tính: ${number(evidence.capUSDT, 2)} USDT.</p>` : ''}
    ${finite(funding.ratePct) ? `<dl class="setup-levels"><div><dt>Funding hiện tại / chu kỳ thực tế</dt><dd>${percent(funding.ratePct)} / ${number(funding.intervalHours, 0)} giờ</dd></div><div><dt>Quy đổi 8 giờ để so sánh</dt><dd>${percent(funding.normalized8hPct)}</dd></div><div><dt>Phân vị theo độ lớn lịch sử</dt><dd>${finite(funding.absolutePercentile) ? `${number(funding.absolutePercentile, 1)} / 100` : MISSING}; ${number(funding.historicalSamples, 0)} khoảng hợp lệ</dd></div></dl>${funding.shrinking ? '<p>Độ lớn funding hiện tại đang thu hẹp so với kỳ gần nhất. Điều này chưa chứng minh funding chỉ âm/dương tạm thời hoặc giá sắp giảm.</p>' : ''}` : ''}
    <p><b>Âm: Short trả Long. Dương: Short nhận từ Long.</b> Funding âm sâu mà giá/OI và lực mua tăng có thể đi cùng rủi ro ép Short; không bán chỉ vì funding có dấu âm.</p>
    ${rebound ? `<p>Nhịp hồi quan sát được: đáy ${number(rebound.low)} → đỉnh ${number(rebound.high)} USDT (${percent(rebound.gainPct)}). Đối chiếu lực mua từ ${time(rebound.startTime)} đến ${time(rebound.endTime)}.</p>` : ''}
    <div class="two-col">${flow('Giao ngay (Spot)', evidence.spot)}${flow('Hợp đồng vĩnh cửu (Futures)', evidence.futures)}</div>
    <p class="setup-basis">“Lực mua yếu” trong bộ lọc này: nhịp hồi từ ${percent(rules.minReboundPct)}, mua chủ động không quá ${percent(rules.maxBuySharePct)} và giá trị giao dịch trung bình không quá ${number(rules.maxVolumeRatio, 1)} lần mức trước đáy, trên cả Spot và Futures. So sánh 20 nến 1 giờ trước đáy với trung bình mỗi nến 1 giờ trong nhịp hồi. Đây là bằng chứng từ Binance, không có nghĩa là không có người mua hay không có tiền thật trên toàn thị trường.</p>
    ${evidence.oi15m ? `<p>Trong 15 phút đã đóng: giá ${percent(evidence.oi15m.priceChangePct)}, OI ${percent(evidence.oi15m.oiChangePct)}. Mốc đối chiếu: ${time(evidence.oi15m.startTime)} → ${time(evidence.oi15m.endTime)}. OI tăng không chỉ ra riêng bên Long/Short mở vị thế.</p>` : ''}
    ${data.entry && finite(data.stop) ? `<dl class="setup-levels"><div><dt>Vùng chờ kiểm tra lại sau khi mất hỗ trợ</dt><dd>${number(data.entry.low)} – ${number(data.entry.high)} USDT</dd></div><div><dt>Cắt lỗ trên đỉnh hồi, thêm đệm ATR 1 giờ</dt><dd>${number(data.stop)} USDT</dd></div><div><dt>Hỗ trợ thấp hơn để đối chiếu</dt><dd>${finite(data.target) ? `${number(data.target)} USDT` : MISSING}</dd></div><div><dt>Lợi nhuận/rủi ro theo biên vào bất lợi</dt><dd>${finite(data.rewardRisk) ? `${number(data.rewardRisk, 2)} lần` : MISSING}</dd></div></dl><p>Chỉ theo dõi sau nến 15 phút đóng mất hỗ trợ; chờ giá kiểm tra lại và nến xác nhận bị đẩy xuống. Giá đã rời vùng thì không bán đuổi. Mức cắt lỗ là ngưỡng giá, không chờ nến đóng mới xử lý. Chưa trừ phí, funding và trượt giá khi tính tỷ lệ.</p>` : '<p class="empty-copy">Chưa có vùng vào và cắt lỗ đủ cơ sở cho bộ lọc này.</p>'}
    ${cost ? `<p><b>Funding tham khảo cho một kỳ thanh toán:</b> vị thế Short trị giá 1.000 USDT ${cost.perSettlementUSDTPer1000 > 0 ? 'trả' : cost.perSettlementUSDTPer1000 < 0 ? 'nhận' : 'thu/trả'} khoảng ${number(Math.abs(cost.perSettlementUSDTPer1000), 4)} USDT ở tỷ lệ hiện tại. Kỳ tiếp theo: ${time(cost.nextAt)}.</p><p class="setup-basis">${text(cost.assumption)}</p>` : ''}
    </section>`;
}
function renderLevels(zones, kind) {
  if (!zones?.length) return `<p class="empty-copy">Chưa có vùng ${kind === 'support' ? 'hỗ trợ' : 'kháng cự'} được xác nhận từ dữ liệu.</p>`;
  return zones.map((zone) => `<article class="zone ${kind}">
    <div class="zone-head"><h4>${kind === 'support' ? 'Hỗ trợ' : 'Kháng cự'} · ${frameLabel(zone.timeframe)}</h4><strong>${number(zone.low)} – ${number(zone.high)} USDT</strong></div>
    <p>${text(zone.explanation)}</p>
    <dl><div><dt>Số đỉnh/đáy tạo vùng</dt><dd>${finite(zone.touches) ? `${number(zone.touches, 0)} lần chạm` : MISSING}</dd></div><div><dt>Khoảng cách</dt><dd>${percent(zone.distancePct)}</dd></div><div><dt>Khi nào cần đánh giá lại?</dt><dd>${text(zone.invalidation)}</dd></div></dl>
    <details><summary>Các đỉnh/đáy đã xác nhận</summary><ul>${(zone.pivots || []).map((pivot) => `<li>${pivot.type==='low'?'Đáy':pivot.type==='high'?'Đỉnh':text(pivot.type)} ${number(pivot.price)} · hình thành ${time(pivot.time)} · xác nhận ${time(pivot.confirmedAt)}</li>`).join('') || `<li>${MISSING}</li>`}</ul></details>
  </article>`).join('');
}
function renderFrame(frame, data) {
  return `<article class="frame"><header><div><p class="eyebrow">${frameLabel(frame)}</p><h3>${text(data?.trend)}</h3></div><span>${finite(data?.candleCount) ? `${number(data.candleCount, 0)} nến đã đóng` : MISSING}</span></header>
  <p class="frame-close">Giá đóng cửa gần nhất: <b>${finite(data?.lastClose) ? `${number(data.lastClose)} USDT` : MISSING}</b><br><small>${time(data?.lastCloseTime)}</small></p>
  <details class="frame-indicators"><summary>${(data?.indicators || []).length} chỉ báo và giải thích</summary><div class="metric-list">${(data?.indicators || []).map(metricRow).join('') || `<p class="empty-copy">${MISSING}</p>`}</div></details>
  ${(data?.warnings || []).length ? `<ul class="warnings">${data.warnings.map((warning) => `<li>${text(warning)}</li>`).join('')}</ul>` : ''}</article>`;
}
function renderSource(source) {
  const href = safeUrl(source?.url);
  const key = sourceLabel(source?.key);
  return `<li><b>${key}</b> · ${source?.status==='ok'?'Đã nhận':'Thiếu dữ liệu'} · ${time(source?.fetchedAt)}${href ? ` · <a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">Nguồn Binance</a>` : ''}${source?.reason ? ` · ${text(source.reason)}` : ''}</li>`;
}

function renderChart(candles) {
  const values=(Array.isArray(candles)?candles:[]).slice(-60).map(c=>Array.isArray(c)?c[4]:c?.close).filter(v=>finite(v)&&v>0);
  if(values.length<2) return '';
  const lo=Math.min(...values),hi=Math.max(...values);
  const points=values.map((v,i)=>`${i*100/(values.length-1)},${hi===lo?50:(hi-v)*100/(hi-lo)}`).join(' ');
  return `<section class="panel"><p class="eyebrow">${values.length} nến 4 giờ đã đóng</p><h3>Diễn biến giá đóng cửa</h3><div class="chart-scale"><span>${number(lo)} USDT</span><span>${number(hi)} USDT</span></div><svg class="price-line" viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="Đường giá đóng 4 giờ; thấp nhất ${number(lo)}, cao nhất ${number(hi)} USDT"><polyline points="${points}" fill="none" stroke="currentColor" stroke-width="1.2" vector-effect="non-scaling-stroke"/></svg></section>`;
}

export function renderFuturesReport(report) {
  const price = report?.price || {};
  const frames = ['15m', '1h', '4h', '1d'];
  const missingLabel = key => {
    for (const frame of frames) {
      const metric = (report?.timeframes?.[frame]?.indicators || []).find(m => `${frame}.${m.id}` === key);
      if (metric) return `${frameLabel(frame)} · ${text(metric.label)}`;
    }
    const metric = [...(report?.derivatives?.metrics || []), ...(report?.market?.metrics || [])].find(m => m.id === key);
    return metric ? text(metric.label) : sourceLabel(key);
  };

  return `<section class="report" aria-label="Báo cáo Futures ${text(report?.symbol)}">
    <header class="report-head"><div><p class="eyebrow">Hợp đồng vĩnh cửu ký quỹ USDT · ${text(report?.venue)}</p><h2>${text(report?.symbol)}</h2><p class="asof">Lần lấy dữ liệu: ${time(report?.asOf)} · Giờ sàn: ${time(report?.serverTime)}<br>Dữ liệu tại lần tra cứu này; nhấn Phân tích để cập nhật.</p></div><div class="trend-pill">${text(report?.summary?.trend)}<small>${text(report?.summary?.label)}</small></div></header>
    <section class="price-grid" aria-label="Giá Futures"><article><span>Giá khớp gần nhất</span><b>${finite(price.last) ? `${number(price.last)} USDT` : MISSING}</b></article><article><span>Giá đánh dấu</span><b>${finite(price.mark) ? `${number(price.mark)} USDT` : MISSING}</b></article><article><span>Giá chỉ số</span><b>${finite(price.index) ? `${number(price.index)} USDT` : MISSING}</b></article><article><span>Thay đổi giá trong 24 giờ</span><b>${percent(price.change24hPct)}</b></article><article><span>Giá trị giao dịch 24 giờ</span><b>${finite(price.volume24hUSDT) ? `${number(price.volume24hUSDT, 2)} USDT` : MISSING}</b></article><article><span>Chênh giá đánh dấu / chỉ số</span><b>${percent(price.basisPct)}</b></article></section>
    <details class="panel price-guide"><summary>Các loại giá khác nhau thế nào?</summary><p>Giá khớp gần nhất là giá của giao dịch vừa thực hiện. Giá đánh dấu (Mark Price) được sàn dùng để tính lãi/lỗ chưa thực hiện và đánh giá thanh lý. Giá chỉ số (Index Price) tổng hợp giá từ các thị trường tham chiếu. Chênh lệch hiển thị được tính bằng (giá đánh dấu / giá chỉ số − 1) × 100%.</p></details>
    <section class="panel context"><div class="section-heading"><div><p class="eyebrow">Đa khung thời gian</p><h3>Xu hướng trên các khung thời gian</h3></div></div><p>${(report?.summary?.explanations || []).map(text).join(' ') || MISSING}</p>${(report?.summary?.conflicts || []).length ? `<aside class="conflicts" aria-label="Các khung thời gian chưa đồng thuận"><b>Điểm cần lưu ý</b><ul>${report.summary.conflicts.map((item) => `<li>${text(item)}</li>`).join('')}</ul></aside>` : ''}</section>
    ${renderSetups(report?.setups, report?.positioning)}
    ${renderSmallCap(report?.smallCapFundingShort)}
    ${renderPositioning(report?.positioning)}
    <section class="frame-grid">${frames.map((frame) => renderFrame(frame, report?.timeframes?.[frame])).join('')}</section>
    <section class="panel classification"><p class="eyebrow">Đặc điểm diễn biến giá</p><h3>${text(report?.classification?.label)}</h3><p>${text(GROUP_LABELS[report?.classification?.group] || report?.classification?.group)} · ${text(DIRECTION_LABELS[report?.classification?.dir] || report?.classification?.dir, 'Chưa xác định hướng')}</p><ul>${(report?.classification?.traits || []).map((trait) => `<li>${text(trait)}</li>`).join('') || `<li>${MISSING}</li>`}</ul><p class="wait">${text(report?.classification?.wait)}</p>${(report?.classification?.conflicts || []).length ? `<p class="conflict-line">${report.classification.conflicts.map(text).join(' · ')}</p>` : ''}<small>Phân nhóm theo quy tắc của dự án mô tả đặc điểm giá; không phải xác suất thắng hay khuyến nghị giao dịch.</small></section>
    <section class="two-col"><section class="panel"><p class="eyebrow">Vùng gần giá và vùng xa hơn</p><h3>Hỗ trợ</h3>${renderLevels(report?.levels?.supports, 'support')}</section><section class="panel"><p class="eyebrow">Vùng gần giá và vùng xa hơn</p><h3>Kháng cự</h3>${renderLevels(report?.levels?.resistances, 'resistance')}</section></section>
    <section class="two-col"><section class="panel"><p class="eyebrow">Bối cảnh BTC</p><h3>${text(report?.market?.label)}</h3><p>${(report?.market?.explanations || []).map(text).join(' ') || MISSING}</p><div class="metric-list">${(report?.market?.metrics || []).map(metricRow).join('') || `<p class="empty-copy">${MISSING}</p>`}</div></section><section class="panel"><p class="eyebrow">Phái sinh</p><h3>Vị thế mở, phí duy trì và tỷ lệ mua/bán</h3><p>OI là lượng vị thế đang mở. Funding là khoản thanh toán định kỳ giữa bên giữ vị thế Long và Short. Tỷ lệ Long/Short so sánh hai phía theo từng nhóm được ghi bên dưới.</p><div class="metric-list">${(report?.derivatives?.metrics || []).map(metricRow).join('') || `<p class="empty-copy">${MISSING}</p>`}</div><ul class="notes">${(report?.derivatives?.notes || []).map((note) => `<li>${text(note)}</li>`).join('')}</ul></section></section>
    ${renderChart(report?.chart?.candles)}
    <section class="panel data-quality"><p class="eyebrow">Chất lượng dữ liệu</p><h3>Thời điểm cập nhật và dữ liệu còn thiếu</h3><ul class="warnings">${(report?.quality?.warnings || []).map((item) => `<li>${text(item)}</li>`).join('')}${(report?.quality?.missing || []).map((item) => `<li>${missingLabel(item?.key)}: ${text(item?.reason)}</li>`).join('')}</ul><details><summary>Nguồn đã kiểm tra</summary><ul class="sources">${(report?.quality?.sources || []).map(renderSource).join('') || `<li>${MISSING}</li>`}</ul></details></section>
  </section>`;
}

export function createFuturesController({ form, input, output, status, submit, loadAnalysis }) {
  let current = null;
  let requestId = 0;
  const setStatus = (message, state = '') => { status.textContent = message; status.dataset.state = state; };
  async function run(event) {
    event?.preventDefault();
    const coin = input.value.trim();
    if (!coin) { current?.abort(); ++requestId; output.innerHTML=''; output.removeAttribute('aria-busy'); submit.disabled=false; setStatus('Vui lòng nhập mã hợp đồng, ví dụ BTC hoặc BTCUSDT.', 'error'); input.setAttribute('aria-invalid', 'true'); input.focus(); return; }
    input.removeAttribute('aria-invalid');
    current?.abort();
    const controller = new AbortController(); current = controller;
    const mine = ++requestId;
    output.innerHTML = '<section class="panel pending"><h2>Đang kiểm tra hợp đồng Futures…</h2><p>Đang lấy dữ liệu giá, kiểm tra nến đã đóng và tính các chỉ báo.</p></section>';
    output.setAttribute('aria-busy', 'true'); submit.disabled = true; setStatus('Đang chuẩn bị báo cáo phân tích.', 'pending');
    try {
      const report = await loadAnalysis(coin, { signal: controller.signal, onProgress: (message) => { if (mine === requestId) setStatus(String(message), 'pending'); } });
      if (mine !== requestId) return;
      output.innerHTML = renderFuturesReport(report); setStatus(`Đã cập nhật ${report.symbol}.`, 'success');
    } catch (error) {
      if (mine !== requestId || error?.name === 'AbortError') return;
      output.innerHTML = `<section class="panel failed" role="alert"><h2>Không thể tạo báo cáo</h2><p>${escapeHtml(error?.message || 'Không rõ lỗi kết nối.')}</p></section>`;
      setStatus(`Không tải được: ${error?.message || 'lỗi không xác định'}`, 'error');
    } finally {
      if (mine === requestId) { output.removeAttribute('aria-busy'); submit.disabled = false; }
    }
  }
  form.addEventListener('submit', run);
  return { run, abort: () => current?.abort() };
}

if (typeof document !== 'undefined') {
  const form = document.querySelector('#futures-form');
  if (form) {
    const status = document.querySelector('#futures-status');
    import('./futures-lib/futures-data.mjs').then(({ loadFuturesAnalysis }) => createFuturesController({ form, input: document.querySelector('#futures-symbol'), output: document.querySelector('#futures-output'), status, submit: document.querySelector('#futures-submit'), loadAnalysis: loadFuturesAnalysis })).catch((error) => { status.textContent = `Không thể khởi tạo dữ liệu Futures: ${error.message}`; status.dataset.state = 'error'; });
  }
}
