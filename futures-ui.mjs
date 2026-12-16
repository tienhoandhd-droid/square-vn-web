const MISSING = 'Thiếu dữ liệu';
const ALLOWED_SOURCE_HOSTS = new Set(['fapi.binance.com', 'www.binance.com', 'api.binance.com']);
const FRAME_LABELS = { '15m': '15 phút', '1h': '1 giờ', '4h': '4 giờ', '1d': '1 ngày' };
const GROUP_LABELS = { khong_ro: 'Chưa xác định', xu_huong: 'Theo xu hướng', dao_chieu: 'Đảo chiều', pha_vo: 'Phá vỡ vùng giá', vung_gia: 'Dao động trong vùng giá' };
const DIRECTION_LABELS = { long: 'Hướng tăng', short: 'Hướng giảm', tang: 'Hướng tăng', giam: 'Hướng giảm' };
const CATEGORY_LABELS = { metal: 'Kim loại', commodity: 'Hàng hóa', stock: 'Cổ phiếu', index: 'Chỉ số / ETF', crypto: 'Tiền mã hóa', other: 'Tài sản khác' };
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
  const formula = metric?.formula ? `<details class="formula"><summary>Chi tiết công thức</summary><p>${text(metric.formula)}</p><p>C: đóng cửa; H/L: cao/thấp; SMA/EMA: trung bình đơn/hàm mũ; Wilder: hệ số 1/số kỳ.</p></details>` : '';
  return `<article class="metric ${metric?.status === 'missing' ? 'is-missing' : ''}"><div><h4>${text(metric?.label)}</h4><details><summary>Giải thích</summary><p>${text(metric?.explanation)}</p>${formula}</details></div><strong>${metricValue(metric)}</strong></article>`;
}

// Also protect readers whose browser still holds the older analysis module.
function checkedEntryView(scenario) {
  if (scenario?.status === 'weak_zone' || scenario?.type === 'trend' && finite(scenario.zone?.touches) && scenario.zone.touches < 2) {
    return { ...scenario, status: 'weak_zone', entry: null, stop: null, target: null, rewardRisk: null, reason: 'Vùng mới có 1 đỉnh/đáy xác nhận; chưa đủ bằng chứng để tính điểm vào.' };
  }
  return scenario;
}

function renderTiming(timing) {
  if (!timing) return '';
  const scenarios = (timing.scenarios || []).map(checkedEntryView);
  const guarded = scenarios.some(s => s.status === 'weak_zone');
  const ready = scenarios.find(s => s.status === 'ready');
  const summary = guarded ? (ready?.reason || (ready ? 'Có kịch bản đủ điều kiện tham khảo; xem bên dưới.' : 'Chưa có điểm vào được xác nhận; vùng 1 đỉnh/đáy còn yếu.')) : timing.summary;
  const labels = { weak_zone: 'Vùng còn yếu', ready: 'Đủ điều kiện tham khảo', wait_trend: 'Chờ xu hướng đồng thuận', wait_confirmation: 'Chờ nến xác nhận', wait_retest: 'Chờ giá về vùng vào', wait_room: 'Chưa đủ lợi nhuận/rủi ro', invalidated: 'Kịch bản đã vô hiệu', missing: 'Chưa đủ dữ liệu' };
  const types = { trend: 'Thuận xu hướng', breakout: 'Phá vỡ', reversal: 'Đảo chiều' };
  const cards = scenarios.map(s => {
    const hasLevels = finite(s.entry?.low) && finite(s.entry?.high) && finite(s.stop);
    return `<article class="setup-card timing-card ${s.status === 'ready' ? 'timing-ready' : ''}"><h4>${text(types[s.type] || s.type)} · ${s.side === 'long' ? 'Long' : 'Short'}</h4><p class="setup-status">${text(labels[s.status] || labels.missing)}</p><p><b>Cấu trúc khớp:</b> ${s.entry ? text(s.pattern) : 'Chưa xác nhận cấu trúc; theo dõi điều kiện bên dưới.'}</p><p>${text(s.reason)}</p>
    ${hasLevels ? `<dl class="setup-levels"><div><dt>Vùng vào sau xác nhận</dt><dd>${number(s.entry.low)} – ${number(s.entry.high)} USDT</dd></div><div><dt>Cắt lỗ theo giá</dt><dd>${number(s.stop)} USDT</dd></div><div><dt>Mục tiêu / lợi nhuận:rủi ro</dt><dd>${finite(s.target?.price) ? `${number(s.target.price)} USDT` : MISSING} / ${finite(s.rewardRisk) ? `${number(s.rewardRisk, 2)} lần` : MISSING}</dd></div></dl>` : ''}
    <details><summary>Khi nào mới vào vùng lệnh?</summary><ol class="condition-flow">${(s.steps || []).map(step => `<li>${text(step)}</li>`).join('')}</ol>${s.breakTime ? `<p>Nến phá vùng 1 giờ đóng lúc ${time(s.breakTime)}. Vùng được xác nhận trước nến phá.</p>` : ''}${s.confirmation ? `<p>Nến xác nhận 1 giờ: ${s.confirmation.confirmed ? 'đã đóng và đạt điều kiện' : 'chưa đạt điều kiện'}, lúc ${time(s.confirmation.closeTime)}.</p>` : ''}<p>Chỉ chạm vùng chưa phải tín hiệu vào. Giá vượt cắt lỗ hoặc nến 1 giờ đóng xuyên vùng làm kịch bản vô hiệu; không chờ nến đóng nếu đã vượt cắt lỗ.</p></details></article>`;
  }).join('');
  return `<section class="panel timing" aria-label="Thời điểm vào lệnh"><p class="eyebrow">Cấu trúc · Chỉ báo · Điều kiện</p><h3>Thời điểm vào lệnh</h3><p class="timing-summary">${text(summary)}</p><p>${timing.preferredSide ? `Hướng ưu tiên: <b>${timing.preferredSide === 'long' ? 'Long — tăng' : 'Short — giảm'}</b>.` : 'Chưa có hướng ưu tiên.'} Đánh giá tại lần tra cứu; bấm Phân tích để làm mới.</p>
    <details><summary>Chỉ báo nào đang hỗ trợ nhận định?</summary><ul class="notes">${(timing.evidence || []).map(e => `<li>${text(e)}</li>`).join('') || '<li>Chưa đủ chỉ báo hợp lệ.</li>'}</ul><p>Xu hướng tăng: giá đóng &gt; EMA20 &gt; EMA50; xu hướng giảm là thứ tự ngược lại. RSI và MACD bổ trợ đọc động lượng, không thay điều kiện cấu trúc và nến đóng.</p></details><div class="timing-grid">${cards}</div><p class="setup-basis">Vùng vào là khoảng giá chỉ cân nhắc <b>sau nến xác nhận đã đóng</b>, khi giá hiện tại vẫn trong khoảng đó; chưa xác nhận thì tiếp tục chờ.</p><details><summary>Giới hạn của nhận định</summary><ul class="notes">${(timing.notes || []).map(note => `<li>${text(note)}</li>`).join('')}</ul></details></section>`;
}

export function renderCatalogSuggestions(entries) {
  return entries.length ? `<ul class="asset-options">${entries.map(asset => `<li><button type="button" data-symbol="${text(asset.symbol)}"><b>${text(asset.symbol)}</b><span>${text(asset.name)} · ${text(CATEGORY_LABELS[asset.category] || CATEGORY_LABELS.other)}</span></button></li>`).join('')}</ul>` : '';
}

export function createFuturesLookup({ input, suggestions, catalogStatus, loadCatalog, searchCatalog, onSelect }) {
  let catalog = [];
  const update = () => {
    const entries = input.value.trim() ? searchCatalog(catalog, input.value) : ['BTCUSDT', 'ETHUSDT', 'XAUUSDT', 'XAGUSDT', 'NVDAUSDT', 'SPYUSDT'].map(symbol => catalog.find(asset => asset.symbol === symbol)).filter(Boolean);
    suggestions.innerHTML = renderCatalogSuggestions(entries);
    if (input.value.trim() && catalog.length && !entries.length) suggestions.innerHTML = '<p>Không tìm thấy tên phù hợp. Thử mã hợp đồng Binance đầy đủ.</p>';
  };
  input.addEventListener('input', update);
  suggestions.addEventListener('click', event => {
    const button = event.target.closest('button[data-symbol]');
    const asset = catalog.find(asset => asset.symbol === button?.dataset.symbol);
    if (!asset) return;
    input.value = asset.symbol;
    suggestions.innerHTML = '';
    onSelect(asset.symbol);
  });
  catalogStatus.textContent = 'Đang tải danh mục Binance…';
  const ready = Promise.resolve().then(loadCatalog).then(entries => {
    catalog = entries;
    if (!catalog.length) throw new Error('Danh mục trống');
    catalogStatus.textContent = `${catalog.length} mã đang giao dịch.`;
    catalogStatus.dataset.state = 'success'; update();
  }).catch(() => {
    catalogStatus.textContent = 'Chưa tải được danh mục. Bạn vẫn có thể nhập mã trực tiếp, ví dụ XAUUSDT, rồi bấm Phân tích.';
    catalogStatus.dataset.state = 'error';
  });
  return { ready };
}

function renderSetupCard(scenario, side, assessment = []) {
  scenario = checkedEntryView({ ...scenario, type: 'trend' });
  const up = side === 'long';
  const labels = { weak_zone: 'Vùng còn yếu', ready: 'Đủ điều kiện tham khảo', wait_trend: 'Chờ xu hướng đồng thuận', wait_confirmation: 'Chờ nến xác nhận', wait_retest: 'Chờ giá về vùng vào', wait_room: 'Chưa đủ lợi nhuận/rủi ro', invalidated: 'Kịch bản đã vô hiệu', missing: 'Chưa đủ dữ liệu' };
  const hasLevels = finite(scenario?.entry?.low) && finite(scenario?.entry?.high) && finite(scenario?.stop);
  const c = scenario?.confirmation;
  return `<article class="setup-card ${up ? 'support' : 'resistance'}"><h4>${up ? 'Long — Kỳ vọng tăng' : 'Short — Kỳ vọng giảm'}</h4>
    <p class="setup-status">${text(labels[scenario?.status] || labels.missing)}</p>
    <p>${up ? 'Chờ giá về hỗ trợ rồi có nến 1 giờ bật lại.' : 'Chờ giá hồi lên kháng cự rồi có nến 1 giờ giảm lại.'}</p>
    ${hasLevels ? `<dl class="setup-levels"><div><dt>Vùng vào dự kiến</dt><dd>${number(scenario.entry.low)} – ${number(scenario.entry.high)} USDT</dd></div><div><dt>Cắt lỗ tham khảo</dt><dd>${number(scenario.stop)} USDT</dd></div><div><dt>Lợi nhuận/rủi ro (R:R)</dt><dd>${finite(scenario.rewardRisk) ? `${number(scenario.rewardRisk, 2)} lần` : 'Chưa đánh giá được'}</dd></div></dl>` : '<p class="empty-copy">Chưa có vùng vào và cắt lỗ.</p>'}
    <details><summary>Xem chi tiết kịch bản</summary><p>${text(scenario?.reason, 'Chưa đủ dữ liệu để lập kịch bản.')}</p>
    ${hasLevels ? `<p>Khoảng cắt lỗ: ${percent(scenario.riskPct?.min)} – ${percent(scenario.riskPct?.max)} giá vào, chưa tính đòn bẩy. Vùng ${up ? 'hỗ trợ' : 'kháng cự'} ${number(scenario.zone?.low)} – ${number(scenario.zone?.high)} USDT, khung ${frameLabel(scenario.zone?.timeframe)}; ${number(scenario.zone?.touches, 0)} đỉnh/đáy. ATR: ${number(scenario.atr)} USDT. ${scenario.zone?.touches === 1 ? 'Một đỉnh/đáy: bằng chứng yếu.' : ''}</p>${scenario.target ? `<p>Vùng cản đối diện: ${number(scenario.target.price)} USDT, khung ${frameLabel(scenario.target.timeframe)}.</p>` : ''}` : ''}
    ${c ? `<p>Nến 1 giờ: ${c.confirmed ? 'đã xác nhận' : 'chưa xác nhận'}, đóng lúc ${time(c.closeTime)}. Mở ${number(c.open)}, cao ${number(c.high)}, thấp ${number(c.low)}, đóng ${number(c.close)} USDT.</p><p>${up ? 'Giá chạm hỗ trợ, nến đóng trên biên trên và cao hơn mở cửa; nến trước đóng trên hoặc bằng biên trên.' : 'Giá chạm kháng cự, nến đóng dưới biên dưới và thấp hơn mở cửa; nến trước đóng dưới hoặc bằng biên dưới.'} Vùng phải có trước nến xác nhận.</p>` : ''}
    ${assessment.length ? `<ul class="notes">${assessment.map(line => `<li>${text(line)}</li>`).join('')}</ul>` : ''}</details></article>`;
}

function renderSetups(setups, positioning) {
  return `<section class="panel setups" aria-label="Kịch bản vào lệnh và cắt lỗ"><h3>Kịch bản vào lệnh và cắt lỗ</h3>
    <div class="two-col">${renderSetupCard(setups?.long, 'long', positioning?.assessments?.long)}${renderSetupCard(setups?.short, 'short', positioning?.assessments?.short)}</div>
    <p class="setup-basis">Chỉ cân nhắc khi đủ điều kiện và giá còn trong vùng vào. Cắt lỗ theo giá, không chờ nến đóng.</p>
    <details class="candle-guide"><summary>Nến xác nhận bật lại là gì?</summary>
    <p><b>Long:</b> giá chạm hỗ trợ, nến 1 giờ đóng trên vùng và cao hơn mở cửa. <b>Short:</b> giá chạm kháng cự, nến đóng dưới vùng và thấp hơn mở cửa. Nến trước nằm ở phía giá tiếp cận.</p>
    <p><b>Ví dụ minh họa Long:</b> hỗ trợ 100–102; nến trước đóng 103. Nến sau mở 102,5, xuống 101 rồi đóng 103: đạt điều kiện nến. Chỉ là nến xanh hoặc nến chưa đóng thì chưa đủ.</p><p>Nến xác nhận không bảo đảm giá tiếp tục đúng hướng.</p></details>
    <details><summary>Cách tính vùng vào và cắt lỗ</summary><p>Vùng vào: từ biên vùng giá ra ngoài 0,25 ATR. Cắt lỗ: qua biên đối diện thêm 0,25 ATR của khung tạo vùng. ATR đo biên độ dao động.</p><p>R:R dùng biên vào bất lợi, chưa gồm phí, funding và trượt giá. Khoảng cắt lỗ theo giá không phải mức lỗ tài khoản khi dùng đòn bẩy. Trang không tự đặt lệnh.</p><ul class="notes">${(setups?.notes || []).map(note => `<li>${text(note)}</li>`).join('')}</ul></details></section>`;
}

function renderPositioning(data, isTradFi = false) {
  if (!data) return '';
  const funding = data.funding || {}, cap = data.capitalization || {};
  const payment = cost => !finite(cost) ? MISSING : cost === 0 ? '0 USDT / kỳ' : `${cost > 0 ? 'Trả' : 'Nhận'} ${number(Math.abs(cost), 4)} USDT / kỳ`;
  const candidates = data.reversals || [];
  return `<section class="panel"><h3>Funding âm nghĩa là gì?</h3><p><b>Funding âm: Short trả Long.</b> Dương: Long trả Short. Chỉ thu/trả khi giữ vị thế qua kỳ thanh toán.</p>
    <div class="price-grid funding-grid"><article><span>Funding hiện tại</span><b>${percent(funding.ratePct)} / kỳ</b></article><article><span>Long trị giá 1.000 USDT</span><b>${payment(funding.longCostPer1000)}</b></article><article><span>Short trị giá 1.000 USDT</span><b>${payment(funding.shortCostPer1000)}</b></article></div>
    <p class="setup-basis">Kỳ tiếp theo: ${time(funding.nextAt)}. Tỷ lệ có thể thay đổi.</p>
    <details><summary>Xem chi tiết funding</summary><p>Phí = giá trị vị thế × tỷ lệ funding, không tính riêng trên tiền ký quỹ. Ví dụ Short 1.000 USDT, funding −0,01%: trả khoảng 0,10 USDT/kỳ.</p><p>Quan sát: ${time(funding.observedAt)}. Kỳ đã thanh toán: ${percent(funding.lastSettledRatePct)}, lúc ${time(funding.lastSettledAt)}.</p><p>Funding không tự xác định điểm vào. Âm sâu kèm giá, OI và lực mua tăng: lưu ý rủi ro ép Short.</p><p><a href="https://www.binance.com/en/support/faq/detail/360033525031" target="_blank" rel="noopener noreferrer">Cơ chế funding Binance</a></p></details></section>
    <section class="panel"><h3>Giá, OI và khối lượng theo mốc</h3><p>OI là lượng vị thế đang mở. OI tăng chưa cho biết bên Long hay Short chủ động.</p>
    <div class="evidence-grid">${(data.windows || []).map(w => `<article class="setup-card"><h4>${number(w.hours, 0)} giờ</h4><dl class="setup-levels"><div><dt>Giá / OI thay đổi</dt><dd>${percent(w.priceChangePct)} / ${percent(w.oiChangePct)}</dd></div><div><dt>Giá trị giao dịch</dt><dd>${finite(w.quoteVolume) ? `${number(w.quoteVolume, 2)} USDT` : MISSING}</dd></div><div><dt>So với kỳ trước cùng độ dài</dt><dd>${finite(w.volumeVsPrevious) ? `${number(w.volumeVsPrevious, 2)} lần` : MISSING}</dd></div><div><dt>Mua chủ động</dt><dd>${percent(w.takerBuyPct)}</dd></div></dl><details><summary>Xem diễn giải và thời gian</summary><p>${time(w.startTime)} → ${time(w.endTime)}</p><p>${text(w.interpretation)}</p></details></article>`).join('')}</div>
    <details><summary>Cách đọc OI và khối lượng</summary><p>Giá tăng + OI tăng: nhịp tăng có thêm vị thế. Giá tăng + OI giảm: có thể là đóng Short. Giá giảm + OI tăng: nhịp giảm có thêm vị thế. Giá giảm + OI giảm: có thể là đóng Long.</p><p>Đây là quan hệ tham khảo, không xác định chắc bên mở lệnh. OI cần đúng hai mốc; thiếu mẫu thì để trống. Khối lượng gồm cả mở, đóng và giao dịch lặp, không phải tiền nạp thực.</p></details></section>
    ${isTradFi ? '' : `<section class="panel"><h3>Vốn hóa coin ước tính</h3><div class="price-grid"><article><span>Nguồn cung lưu hành</span><b>${number(cap.supply)}</b></article><article><span>Vốn hóa theo giá chỉ số</span><b>${finite(cap.estimateUSDT) ? `${number(cap.estimateUSDT, 2)} USDT` : MISSING}</b></article><article><span>Futures 24 giờ / vốn hóa</span><b>${percent(cap.volumeToCapPct)}</b></article></div>
    <details><summary>Nguồn và cách tính vốn hóa</summary><p>${text(cap.reason)}</p><p>Nguồn cung: CMC qua Binance, lúc ${time(cap.supplyAsOf)}. Giá chỉ số: ${time(cap.priceAsOf)}. Hợp đồng hệ số nhân chưa xác minh sẽ không được tính.</p><p>Vốn hóa = giá × nguồn cung lưu hành; không phải thanh khoản hay tiền thực vào coin. Tỷ lệ Futures/vốn hóa gồm đòn bẩy và giao dịch lặp.</p></details></section>`}
    <section class="panel"><h3>Theo dõi đảo chiều</h3><p><b>Long:</b> đáy cao hơn → đóng vượt đỉnh hồi. <b>Short:</b> đỉnh thấp hơn → đóng thủng đáy hồi.</p>
    ${candidates.length ? `<div class="two-col">${candidates.map(c => `<article class="setup-card ${c.side === 'long' ? 'support' : 'resistance'}"><h4>${c.side === 'long' ? 'Đảo chiều tăng — Long' : 'Đảo chiều giảm — Short'} · ${frameLabel(c.timeframe)}</h4><p class="setup-status">${c.status === 'invalidated' ? 'Kịch bản đã vô hiệu' : 'Theo dõi, chưa phải tín hiệu vào ngay'}</p><dl class="setup-levels"><div><dt>Vùng chờ kiểm tra lại</dt><dd>${number(c.entry?.low)} – ${number(c.entry?.high)} USDT</dd></div><div><dt>Cắt lỗ cấu trúc</dt><dd>${number(c.stop)} USDT</dd></div></dl><details><summary>Xem bằng chứng đảo chiều</summary><p>${text(c.reason)}</p><p>Mốc phá: ${number(c.breakLevel)} USDT, ${time(c.breakTime)}; cách ${number(c.ageBars, 0)} nến.</p><p>${c.side === 'long' ? 'Đáy' : 'Đỉnh'} đầu/sau: ${number(c.firstExtreme)} / ${number(c.secondExtreme)} USDT. Khối lượng nến phá/20 nến trước: ${finite(c.volumeAtBreakVs20) ? `${number(c.volumeAtBreakVs20, 2)} lần` : MISSING}. Xu hướng ngày: ${text(c.dailyTrend)}.</p></details></article>`).join('')}</div>` : '<p class="empty-copy">Chưa có cấu trúc đảo chiều đủ điều kiện.</p>'}
    <details><summary>Điều kiện xác nhận đảo chiều</summary><p>Phải có xu hướng trước đó. Chờ kiểm tra lại mốc phá và nến xác nhận mới; khung nhỏ có thể chỉ là nhịp hồi của khung lớn.</p><p>Vùng theo dõi: từ mốc phá ra ngoài 0,25 ATR. Cắt lỗ Long dưới đáy cao hơn, Short trên đỉnh thấp hơn, thêm 0,25 ATR. Cần đối chiếu R:R và vùng cản; chưa đủ cơ sở để vào ngay.</p></details></section>`;
}

function renderSmallCap(data) {
  if (!data) return '';
  const labels = { missing: 'Chưa đủ dữ liệu', excluded: 'Không thuộc bộ lọc', watch_rebound: 'Chờ nhịp hồi suy yếu', wait_flow: 'Lực mua chưa yếu', avoid_squeeze: 'Nguy cơ ép Short — chờ', wait_trend: 'Chờ khung 1 giờ giảm', wait_break: 'Chờ nến 15 phút mất hỗ trợ', wait_room: 'R:R chưa đủ', invalidated: 'Kịch bản đã vô hiệu', watch_retest: 'Chờ kiểm tra lại vùng đã mất' };
  const e = data.evidence || {}, f = e.funding || {}, rebound = e.rebound, cost = data.costScenario, rules = data.rules || {};
  const hint = data.status === 'excluded' ? (data.filters?.smallCap === false ? 'Vốn hóa vượt ngưỡng bộ lọc.' : 'Funding chưa đủ bất thường.') : data.status === 'avoid_squeeze' ? 'Giá, OI và lực mua tăng dù funding âm sâu.' : data.status === 'missing' ? (!finite(e.capUSDT) ? 'Thiếu vốn hóa đáng tin cậy.' : !f.sufficient ? 'Thiếu funding mới, chu kỳ hoặc đủ lịch sử.' : 'Thiếu dữ liệu giá, Spot hoặc OI; mở chi tiết để xem.') : 'Khung 1 giờ đọc nhịp hồi; nến 15 phút xác nhận. Không bán đuổi.';
  const flow = (title, item) => `<article class="setup-card"><h4>${title}</h4><p>Mua chủ động: <b>${percent(item?.buySharePct)}</b><br>Khối lượng so trước đáy: <b>${finite(item?.volumeVsBefore) ? `${number(item.volumeVsBefore, 2)} lần` : MISSING}</b></p></article>`;
  return `<section class="panel smallcap-panel" aria-label="Coin nhỏ và funding bất thường"><p class="eyebrow">Funding bất thường · Coin nhỏ</p><h3>Theo dõi Short trong phiên</h3><p class="setup-status">${text(labels[data.status] || labels.missing)}</p><p>${hint}</p>
    ${finite(f.ratePct) ? `<p><b>Funding:</b> ${percent(f.ratePct)} / ${number(f.intervalHours, 0)} giờ. <b>Âm: Short trả. Dương: Short nhận.</b></p>` : ''}
    ${data.entry && finite(data.stop) ? `<dl class="setup-levels"><div><dt>Vùng chờ kiểm tra lại</dt><dd>${number(data.entry.low)} – ${number(data.entry.high)} USDT</dd></div><div><dt>Cắt lỗ</dt><dd>${number(data.stop)} USDT</dd></div><div><dt>Hỗ trợ mục tiêu / R:R</dt><dd>${finite(data.target) ? `${number(data.target)} USDT` : MISSING} / ${finite(data.rewardRisk) ? `${number(data.rewardRisk, 2)} lần` : MISSING}</dd></div></dl><p class="setup-basis">Chỉ theo dõi sau nến mất hỗ trợ; chờ kiểm tra lại và xác nhận giảm. Cắt lỗ theo giá.</p>` : ''}
    ${e.spot || e.futures ? `<div class="two-col">${flow('Giao ngay (Spot)', e.spot)}${flow('Futures', e.futures)}</div>` : ''}
    ${e.oi15m ? `<p>15 phút: giá <b>${percent(e.oi15m.priceChangePct)}</b> · OI <b>${percent(e.oi15m.oiChangePct)}</b>.</p>` : ''}
    ${cost ? `<p>Short 1.000 USDT: ${cost.perSettlementUSDTPer1000 > 0 ? 'trả' : cost.perSettlementUSDTPer1000 < 0 ? 'nhận' : 'thu/trả'} khoảng <b>${number(Math.abs(cost.perSettlementUSDTPer1000), 4)} USDT/kỳ</b>. Kỳ thanh toán tiếp: ${time(cost.nextAt)}.</p>` : ''}
    <details><summary>Xem chi tiết và điều kiện lọc</summary><p>${text(data.reason)}</p>
    <p>Vốn hóa ≤ ${number(rules.maxCapUSDT, 0)} USDT; độ lớn funding quy đổi 8 giờ từ ${percent(rules.fundingFloor8hPct)}, thuộc nhóm ${number(100 - (rules.fundingPercentile || 0), 0)}% có độ lớn cao nhất lịch sử. Cần ${number(rules.minFundingSamples, 0)} khoảng liên tiếp khớp chu kỳ sàn công bố.</p><p>Vốn hóa coin ước tính: ${finite(e.capUSDT) ? `${number(e.capUSDT, 2)} USDT` : MISSING}. Funding quy đổi 8 giờ: ${percent(f.normalized8hPct)}; phân vị ${finite(f.absolutePercentile) ? `${number(f.absolutePercentile, 1)}/100` : MISSING}, ${number(f.historicalSamples, 0)} khoảng hợp lệ. Quy đổi chỉ để so sánh, không dự báo phí.</p>
    ${f.shrinking ? '<p>Funding đang thu hẹp so kỳ trước; chưa thể kết luận chỉ tạm thời hay giá sắp giảm.</p>' : ''}
    ${rebound ? `<p>Đáy ${number(rebound.low)} → đỉnh ${number(rebound.high)} USDT (${percent(rebound.gainPct)}), từ ${time(rebound.startTime)} đến ${time(rebound.endTime)}.</p>` : ''}
    <p>Hồi ≥ ${percent(rules.minReboundPct)}, mua chủ động ≤ ${percent(rules.maxBuySharePct)}, giá trị giao dịch trung bình ≤ ${number(rules.maxVolumeRatio, 1)} lần 20 nến 1 giờ trước đáy, trên cả Spot/Futures. Yếu ở Binance không có nghĩa là không có người mua trên toàn thị trường.</p>
    ${e.oi15m ? `<p>OI lấy mẫu 5 phút, ghép đúng ${time(e.oi15m.startTime)} → ${time(e.oi15m.endTime)}. OI tăng chưa xác định bên mở lệnh.</p>` : ''}
    <p>Vùng vào từ hỗ trợ đã mất xuống 0,25 ATR1h; cắt lỗ trên đỉnh hồi thêm 0,25 ATR1h. R:R chưa trừ phí, funding, trượt giá. Funding âm sâu kèm lực mua/giá/OI tăng: lưu ý ép Short.</p>
    ${cost ? `<p>${text(cost.assumption)}</p>` : ''}<p>Ngưỡng dự án chưa được kiểm định lợi nhuận. Dữ liệu theo lần nhấn Phân tích; cần cập nhật khi giá đổi nhanh.</p></details></section>`;
}
function renderLevels(zones, kind) {
  if (!zones?.length) return `<p class="empty-copy">Chưa có vùng ${kind === 'support' ? 'hỗ trợ' : 'kháng cự'} được xác nhận từ dữ liệu.</p>`;
  return zones.map((zone) => `<article class="zone ${kind}">
    <div class="zone-head"><h4>${kind === 'support' ? 'Hỗ trợ' : 'Kháng cự'} · ${frameLabel(zone.timeframe)}</h4><strong>${number(zone.low)} – ${number(zone.high)} USDT</strong></div>
    <dl><div><dt>Số đỉnh/đáy tạo vùng</dt><dd>${finite(zone.touches) ? `${number(zone.touches, 0)} lần chạm` : MISSING}</dd></div><div><dt>Khoảng cách</dt><dd>${percent(zone.distancePct)}</dd></div><div><dt>Mất hiệu lực khi</dt><dd>Nến ${frameLabel(zone.timeframe)} đóng ${kind === 'support' ? 'dưới' : 'trên'} ${number(kind === 'support' ? zone.low : zone.high)}</dd></div></dl>
    <details><summary>Xem bằng chứng vùng giá</summary><p>${text(zone.explanation)}</p><p>${text(zone.invalidation)}</p><ul>${(zone.pivots || []).map((pivot) => `<li>${pivot.type==='low'?'Đáy':pivot.type==='high'?'Đỉnh':text(pivot.type)} ${number(pivot.price)} · hình thành ${time(pivot.time)} · xác nhận ${time(pivot.confirmedAt)}</li>`).join('') || `<li>${MISSING}</li>`}</ul></details>
  </article>`).join('');
}
function renderFrame(frame, data) {
  const date = new Date(data?.lastCloseTime);
  const stamp = data?.lastCloseTime && !Number.isNaN(date.valueOf()) ? new Intl.DateTimeFormat('vi-VN', { hour:'2-digit', minute:'2-digit', day:'2-digit', month:'2-digit', timeZone:'Asia/Ho_Chi_Minh' }).format(date) : MISSING;
  const unhealthy = !data || data.trend === 'không rõ' || (data.warnings || []).some(w => /đã cũ|thiếu nến|nến trùng|không hợp lệ|không có nến/i.test(w));
  return `<article class="frame quick-frame" aria-label="Khung ${frameLabel(frame)}"><header><h3>${frameLabel(frame)}</h3><span class="frame-trend">${text(data?.trend, 'Chưa rõ')}</span></header>
    <p class="frame-close"><span>Giá đóng gần nhất</span><b>${finite(data?.lastClose) ? `${compactPrice(data.lastClose)} USDT` : MISSING}</b><small title="${text(time(data?.lastCloseTime))}">${text(stamp)}</small></p>${unhealthy ? '<small class="frame-health">Dữ liệu thiếu/cũ</small>' : ''}
    <details class="frame-indicators"><summary>Chi tiết</summary><p>${finite(data?.candleCount) ? `${number(data.candleCount, 0)} nến đã đóng` : MISSING} · ${time(data?.lastCloseTime)}</p><p>${(data?.indicators || []).length} chỉ báo và giải thích</p><div class="metric-list">${(data?.indicators || []).map(metricRow).join('') || `<p class="empty-copy">${MISSING}</p>`}</div>${(data?.warnings || []).length ? `<ul class="warnings">${data.warnings.map(w => `<li>${text(w)}</li>`).join('')}</ul>` : ''}</details></article>`;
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

function compactPrice(value, precision = null) {
  if (!finite(value)) return MISSING;
  return new Intl.NumberFormat('vi-VN', precision === null ? (Math.abs(value) >= 1 ? { maximumFractionDigits: 8 } : { maximumSignificantDigits: 8 }) : { maximumFractionDigits: precision }).format(value);
}

function levelPrecision(values) {
  const ordered = [...new Set(values.filter(v => finite(v) && v > 0))].sort((a,b) => a-b);
  const gap = ordered.length > 1 ? Math.min(...ordered.slice(1).map((v,i) => v-ordered[i])) : null;
  const base = Math.max(2, ...ordered.map(v => v >= 100 ? 2 : v >= 1 ? 4 : 5-Math.floor(Math.log10(v))));
  return Math.min(20, Math.max(base, gap > 0 ? Math.ceil(-Math.log10(gap))+1 : 0));
}

function compactRange(zone, precision = null) {
  const digits = precision ?? levelPrecision([zone?.low, zone?.high]);
  return zone ? `${compactPrice(zone.low, digits)}${zone.low === zone.high ? '' : ` – ${compactPrice(zone.high, digits)}`} USDT` : MISSING;
}

function nearestZone(zones, current, support) {
  if (!finite(current) || current <= 0) return null;
  return (zones || []).filter(z => finite(z.low) && finite(z.high) && z.low > 0 && z.low <= z.high && (support ? z.high <= current : z.low >= current))
    .sort((a,b) => support ? b.high - a.high : a.low - b.low)[0] || null;
}

function renderCompactEntry(report, side) {
  const up = side === 'long';
  const rank = { ready: 0, wait_retest: 1, wait_confirmation: 2, wait_room: 3 };
  const candidates = report?.timing?.scenarios || (report?.setups ? ['long','short'].map(s => ({ ...report.setups[s], side: s, type: 'trend' })) : []);
  const sameSide = candidates.filter(s => s.side === side).map(checkedEntryView);
  const current = report?.price?.last;
  const candidate = finite(current) && current > 0 ? sameSide.filter(s => rank[s.status] !== undefined && finite(s.entry?.low) && finite(s.entry?.high) && finite(s.stop))
    .sort((a,b) => rank[a.status] - rank[b.status])[0] : null;
  const roomMissing = candidate && (!finite(candidate.target?.price) || (finite(candidate.rewardRisk) && candidate.rewardRisk < 1.5));
  const status = roomMissing ? 'wait_room' : candidate?.status || (sameSide.some(s => s.status === 'weak_zone') ? 'weak_zone' : sameSide.some(s => s.status === 'invalidated') ? 'invalidated' : 'missing');
  const labels = { weak_zone: 'Vùng còn yếu', ready: 'Đủ điều kiện', wait_retest: 'Chờ giá về vùng', wait_confirmation: 'Chờ xác nhận', wait_room: 'Mục tiêu chưa phù hợp', invalidated: 'Đã vô hiệu', missing: 'Chưa có điểm vào' };
  const types = { trend: 'Thuận xu hướng', breakout: 'Phá vỡ', reversal: 'Đảo chiều' };
  const precision = levelPrecision([candidate?.entry?.low, candidate?.entry?.high, candidate?.stop, candidate?.target?.price]);
  const advice = status === 'ready' ? 'Nến 1 giờ đã xác nhận; chỉ cân nhắc khi giá còn trong vùng.'
    : status === 'wait_confirmation' ? `Chờ nến 1 giờ ${candidate.type === 'trend' ? `chạm ${up ? 'hỗ trợ' : 'kháng cự'}` : 'kiểm tra lại vùng'} rồi đóng ${up ? 'tăng' : 'giảm'}.`
    : status === 'wait_retest' ? 'Đã xác nhận; chờ giá về vùng, không đuổi giá.'
    : status === 'wait_room' ? 'Chưa đủ lợi nhuận/rủi ro; tiếp tục chờ.'
    : status === 'invalidated' ? 'Kịch bản đã vô hiệu; chờ vùng mới.'
    : status === 'weak_zone' ? 'Mới có 1 đỉnh/đáy xác nhận; chưa có điểm vào.'
    : !finite(current) || current <= 0 ? 'Thiếu dữ liệu giá hiện tại.' : `Chờ cấu trúc ${up ? 'tăng' : 'giảm'} rõ hơn.`;
  return `<article class="entry-brief ${status === 'ready' ? 'entry-ready' : ''}" aria-label="Điểm vào ${up ? 'Long' : 'Short'}"><header><h3>${up ? 'Long' : 'Short'}${candidate ? `<small>${text(types[candidate.type] || 'Kịch bản')}</small>` : ''}</h3><span class="entry-state">${text(labels[status])}</span></header>
    ${candidate ? `<dl><div><dt>Vùng vào</dt><dd>${compactRange(candidate.entry, precision)}</dd></div><div><dt>Cắt lỗ</dt><dd>${compactPrice(candidate.stop, precision)} USDT</dd></div><div><dt>Mục tiêu</dt><dd>${finite(candidate.target?.price) ? `${compactPrice(candidate.target.price, precision)} USDT` : MISSING}</dd></div></dl>` : ''}<p>${text(advice)}</p></article>`;
}

export function renderFuturesReport(report) {
  const price = report?.price || {};
  const support = nearestZone(report?.levels?.supports, price.last, true);
  const resistance = nearestZone(report?.levels?.resistances, price.last, false);
  const daily = report?.timeframes?.['1d']?.trend, four = report?.timeframes?.['4h']?.trend;
  const trend = daily && four && daily !== four ? 'Chưa đồng thuận' : daily || four || report?.summary?.trend || 'Chưa rõ';
  return `<section class="report compact-report" aria-label="Tra cứu ${text(report?.symbol)}"><header class="compact-head"><div><h2>${text(report?.symbol)}</h2>${report?.asset?.name ? `<span>${text(report.asset.name)}</span>` : ''}</div><p>Cập nhật ${time(report?.asOf)}</p></header>
    <section class="current-price" aria-label="Giá hiện tại"><div><h3>Giá hiện tại</h3><strong>${finite(price.last) && price.last > 0 ? `${compactPrice(price.last)} USDT` : MISSING}</strong></div>${finite(price.change24hPct) ? `<small>24 giờ: ${percent(price.change24hPct)}</small>` : ''}</section>
    <section class="frame-grid quick-frames" aria-label="Xu hướng theo khung">${['15m','1h','4h','1d'].map(frame => renderFrame(frame, report?.timeframes?.[frame])).join('')}</section>
    <section class="entry-section" aria-label="Điểm vào lệnh"><h2>Xu hướng và điểm vào</h2><div class="overview-grid market-levels" aria-label="Xu hướng và vùng giá"><article><h3>Xu hướng</h3><strong>${text(trend)}</strong><small>Ngày: ${text(daily, 'Chưa rõ')} · 4 giờ: ${text(four, 'Chưa rõ')}</small></article><article><h3>Hỗ trợ</h3><strong>${compactRange(support)}</strong>${support ? `<small>${frameLabel(support.timeframe)}</small>` : ''}</article><article><h3>Kháng cự</h3><strong>${compactRange(resistance)}</strong>${resistance ? `<small>${frameLabel(resistance.timeframe)}</small>` : ''}</article></div><div class="entry-grid">${renderCompactEntry(report, 'long')}${renderCompactEntry(report, 'short')}</div></section>
    <details class="analysis-details"><summary>Xem chi tiết phân tích</summary>${renderDetailedFuturesReport(report)}</details></section>`;
}

function renderDetailedFuturesReport(report) {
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
    <header class="report-head"><div><p class="eyebrow">Hợp đồng vĩnh cửu ký quỹ USDT · ${text(report?.venue)}</p><h2>${text(report?.symbol)}</h2>${report?.asset ? `<p>${text(report.asset.name)} · ${text(CATEGORY_LABELS[report.asset.category] || CATEGORY_LABELS.other)}${report.asset.isTradFi ? ' · Hợp đồng theo giá tài sản, không phải sở hữu tài sản cơ sở.' : ''}</p>` : ''}<p class="asof">Cập nhật: ${time(report?.asOf)} · Bấm Phân tích để làm mới.</p></div><div class="trend-pill">${text(report?.summary?.trend)}<small>${text(report?.summary?.label)}</small></div></header>
    ${renderTiming(report?.timing)}
    <section class="price-grid" aria-label="Giá Futures"><article><span>Giá khớp gần nhất</span><b>${finite(price.last) ? `${number(price.last)} USDT` : MISSING}</b></article><article><span>Giá đánh dấu</span><b>${finite(price.mark) ? `${number(price.mark)} USDT` : MISSING}</b></article><article><span>Giá chỉ số</span><b>${finite(price.index) ? `${number(price.index)} USDT` : MISSING}</b></article><article><span>Thay đổi giá trong 24 giờ</span><b>${percent(price.change24hPct)}</b></article><article><span>Giá trị giao dịch 24 giờ</span><b>${finite(price.volume24hUSDT) ? `${number(price.volume24hUSDT, 2)} USDT` : MISSING}</b></article><article><span>Chênh giá đánh dấu / chỉ số</span><b>${percent(price.basisPct)}</b></article></section>
    <details class="panel price-guide"><summary>Các loại giá khác nhau thế nào?</summary><p>Giá khớp: giao dịch gần nhất. Giá đánh dấu: sàn dùng tính lãi/lỗ và thanh lý. Giá chỉ số: tổng hợp thị trường tham chiếu. Chênh lệch = (đánh dấu / chỉ số − 1) × 100%.</p></details>
    <section class="panel context"><div class="section-heading"><div><p class="eyebrow">Đa khung thời gian</p><h3>Xu hướng trên các khung thời gian</h3></div></div><p>Ngày: <b>${text(report?.timeframes?.['1d']?.trend)}</b> · 4 giờ: <b>${text(report?.timeframes?.['4h']?.trend)}</b>.</p><details><summary>Xem diễn giải xu hướng</summary><p>${(report?.summary?.explanations || []).map(text).join(' ') || MISSING}</p></details>${(report?.summary?.conflicts || []).length ? `<aside class="conflicts" aria-label="Các khung thời gian chưa đồng thuận"><details><summary>${report.summary.conflicts.length} điểm chưa đồng thuận</summary><ul>${report.summary.conflicts.map((item) => `<li>${text(item)}</li>`).join('')}</ul></details></aside>` : ''}</section>
    ${report?.timing ? `<details class="panel"><summary>Chi tiết kịch bản hồi theo xu hướng</summary>${renderSetups(report?.setups, report?.positioning)}</details>` : renderSetups(report?.setups, report?.positioning)}
    ${report?.asset?.isTradFi ? '' : renderSmallCap(report?.smallCapFundingShort)}
    ${renderPositioning(report?.positioning, report?.asset?.isTradFi)}
    <section class="panel classification"><p class="eyebrow">Đặc điểm diễn biến giá</p><h3>${text(report?.classification?.label)}</h3><p>${text(GROUP_LABELS[report?.classification?.group] || report?.classification?.group)} · ${text(DIRECTION_LABELS[report?.classification?.dir] || report?.classification?.dir, 'Chưa xác định hướng')}</p><details><summary>Xem điều kiện phân nhóm</summary><ul>${(report?.classification?.traits || []).map((trait) => `<li>${text(trait)}</li>`).join('') || `<li>${MISSING}</li>`}</ul><p class="wait">${text(report?.classification?.wait)}</p>${(report?.classification?.conflicts || []).length ? `<p class="conflict-line">${report.classification.conflicts.map(text).join(' · ')}</p>` : ''}<small>Phân nhóm mô tả giá, không phải xác suất thắng.</small></details></section>
    <section class="two-col"><section class="panel"><p class="eyebrow">Vùng gần giá và vùng xa hơn</p><h3>Hỗ trợ</h3>${renderLevels(report?.levels?.supports, 'support')}</section><section class="panel"><p class="eyebrow">Vùng gần giá và vùng xa hơn</p><h3>Kháng cự</h3>${renderLevels(report?.levels?.resistances, 'resistance')}</section></section>
    <section class="two-col">${report?.asset?.isTradFi ? '' : `<section class="panel"><p class="eyebrow">Bối cảnh BTC</p><h3>${text(report?.market?.label)}</h3><p>${(report?.market?.explanations || []).map(text).join(' ') || MISSING}</p><div class="metric-list">${(report?.market?.metrics || []).map(metricRow).join('') || `<p class="empty-copy">${MISSING}</p>`}</div></section>`}<section class="panel"><p class="eyebrow">Phái sinh</p><h3>Vị thế mở, phí duy trì và tỷ lệ mua/bán</h3><p>OI: vị thế đang mở. Long/Short: tỷ lệ hai phía theo từng nhóm.</p><div class="metric-list">${(report?.derivatives?.metrics || []).map(metricRow).join('') || `<p class="empty-copy">${MISSING}</p>`}</div><details><summary>Lưu ý về dữ liệu phái sinh</summary><ul class="notes">${(report?.derivatives?.notes || []).map((note) => `<li>${text(note)}</li>`).join('')}</ul></details></section></section>
    ${renderChart(report?.chart?.candles)}
    <section class="panel data-quality"><p class="eyebrow">Chất lượng dữ liệu</p><h3>Chất lượng dữ liệu</h3><p>${(report?.quality?.missing || []).length} mục thiếu · Giờ sàn: ${time(report?.serverTime)}</p><details><summary>Xem cảnh báo và dữ liệu thiếu</summary><ul class="warnings">${(report?.quality?.warnings || []).map((item) => `<li>${text(item)}</li>`).join('')}${(report?.quality?.missing || []).map((item) => `<li>${missingLabel(item?.key)}: ${text(item?.reason)}</li>`).join('')}</ul></details><details><summary>Nguồn đã kiểm tra</summary><ul class="sources">${(report?.quality?.sources || []).map(renderSource).join('') || `<li>${MISSING}</li>`}</ul></details></section>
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
    output.innerHTML = '<section class="panel pending"><h2>Đang tải dữ liệu…</h2></section>';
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
    const requestedSymbol=new URLSearchParams(location.search).get('symbol');
    if(requestedSymbol&&/^[A-Z0-9]{2,15}$/.test(requestedSymbol))document.querySelector('#futures-symbol').value=requestedSymbol;
    const status = document.querySelector('#futures-status');
    Promise.all([import('./futures-lib/futures-data.mjs'), import('./futures-lib/futures-catalog.mjs')]).then(([{ loadFuturesAnalysis, loadFuturesCatalog }, { searchFuturesCatalog }]) => {
      const input = document.querySelector('#futures-symbol');
      const controller = createFuturesController({ form, input, output: document.querySelector('#futures-output'), status, submit: document.querySelector('#futures-submit'), loadAnalysis: loadFuturesAnalysis });
      createFuturesLookup({ input, suggestions: document.querySelector('#futures-suggestions'), catalogStatus: document.querySelector('#futures-catalog-status'), loadCatalog: loadFuturesCatalog, searchCatalog: searchFuturesCatalog, onSelect: () => controller.run() });
    }).catch((error) => { status.textContent = `Không thể khởi tạo dữ liệu Futures: ${error.message}`; status.dataset.state = 'error'; });
  }
}
