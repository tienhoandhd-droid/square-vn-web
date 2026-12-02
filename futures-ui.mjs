const MISSING = 'Thiếu dữ liệu';
const ALLOWED_SOURCE_HOSTS = new Set(['fapi.binance.com', 'www.binance.com']);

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
  const formula = metric?.formula ? `<details class="formula"><summary>Chi tiết công thức</summary><p>${text(metric.formula)}</p></details>` : '';
  return `<article class="metric ${metric?.status === 'missing' ? 'is-missing' : ''}"><div><h4>${text(metric?.label)}</h4><p>${text(metric?.explanation)}</p>${formula}</div><strong>${metricValue(metric)}</strong></article>`;
}
function renderLevels(zones, kind) {
  if (!zones?.length) return `<p class="empty-copy">Chưa có vùng ${kind === 'support' ? 'hỗ trợ' : 'kháng cự'} được xác nhận từ dữ liệu.</p>`;
  return zones.map((zone) => `<article class="zone ${kind}">
    <div class="zone-head"><h4>${kind === 'support' ? 'Hỗ trợ' : 'Kháng cự'} · ${text(zone.timeframe)}</h4><strong>${number(zone.low)} – ${number(zone.high)} USDT</strong></div>
    <p>${text(zone.explanation)}</p>
    <dl><div><dt>Lần chạm</dt><dd>${finite(zone.touches) ? `${number(zone.touches, 0)} lần chạm` : MISSING}</dd></div><div><dt>Khoảng cách</dt><dd>${percent(zone.distancePct)}</dd></div><div><dt>Vô hiệu</dt><dd>${text(zone.invalidation)}</dd></div></dl>
    <details><summary>Bằng chứng pivot</summary><ul>${(zone.pivots || []).map((pivot) => `<li>${pivot.type==='low'?'Đáy':pivot.type==='high'?'Đỉnh':text(pivot.type)} ${number(pivot.price)} · hình thành ${time(pivot.time)} · xác nhận ${time(pivot.confirmedAt)}</li>`).join('') || `<li>${MISSING}</li>`}</ul></details>
  </article>`).join('');
}
function renderFrame(frame, data) {
  return `<article class="frame"><header><div><p class="eyebrow">${escapeHtml(frame)}</p><h3>${text(data?.trend)}</h3></div><span>${finite(data?.candleCount) ? `${number(data.candleCount, 0)} nến đóng` : MISSING}</span></header>
  <p class="frame-close">Đóng gần nhất: <b>${finite(data?.lastClose) ? `${number(data.lastClose)} USDT` : MISSING}</b><br><small>${time(data?.lastCloseTime)}</small></p>
  <details class="frame-indicators"><summary>${(data?.indicators || []).length} chỉ báo và giải thích</summary><div class="metric-list">${(data?.indicators || []).map(metricRow).join('') || `<p class="empty-copy">${MISSING}</p>`}</div></details>
  ${(data?.warnings || []).length ? `<ul class="warnings">${data.warnings.map((warning) => `<li>${text(warning)}</li>`).join('')}</ul>` : ''}</article>`;
}
function renderSource(source) {
  const href = safeUrl(source?.url);
  const key = text(source?.key);
  return `<li><b>${key}</b> · ${source?.status==='ok'?'Đã nhận':'Thiếu dữ liệu'} · ${time(source?.fetchedAt)}${href ? ` · <a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">Nguồn Binance</a>` : ''}${source?.reason ? ` · ${text(source.reason)}` : ''}</li>`;
}

function renderChart(candles) {
  const values=(Array.isArray(candles)?candles:[]).slice(-60).map(c=>Array.isArray(c)?c[4]:c?.close).filter(v=>finite(v)&&v>0);
  if(values.length<2) return '';
  const lo=Math.min(...values),hi=Math.max(...values);
  const points=values.map((v,i)=>`${i*100/(values.length-1)},${hi===lo?50:(hi-v)*100/(hi-lo)}`).join(' ');
  return `<section class="panel"><p class="eyebrow">${values.length} nến 4h đã đóng</p><h3>Diễn biến giá đóng</h3><div class="chart-scale"><span>${number(lo)} USDT</span><span>${number(hi)} USDT</span></div><svg class="price-line" viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="Đường giá đóng 4 giờ; thấp nhất ${number(lo)}, cao nhất ${number(hi)} USDT"><polyline points="${points}" fill="none" stroke="currentColor" stroke-width="1.2" vector-effect="non-scaling-stroke"/></svg></section>`;
}

export function renderFuturesReport(report) {
  const price = report?.price || {};
  const frames = ['15m', '1h', '4h', '1d'];

  return `<section class="report" aria-label="Báo cáo Futures ${text(report?.symbol)}">
    <header class="report-head"><div><p class="eyebrow">Futures USDT perpetual · ${text(report?.venue)}</p><h2>${text(report?.symbol)}</h2><p class="asof">Lần lấy dữ liệu: ${time(report?.asOf)} · Giờ sàn: ${time(report?.serverTime)}<br>Ảnh chụp dữ liệu theo yêu cầu; nhấn Phân tích để làm mới.</p></div><div class="trend-pill">${text(report?.summary?.trend)}<small>${text(report?.summary?.label)}</small></div></header>
    <section class="price-grid" aria-label="Giá Futures"><article><span>Giá cuối</span><b>${finite(price.last) ? `${number(price.last)} USDT` : MISSING}</b></article><article><span>Mark price</span><b>${finite(price.mark) ? `${number(price.mark)} USDT` : MISSING}</b></article><article><span>Index price</span><b>${finite(price.index) ? `${number(price.index)} USDT` : MISSING}</b></article><article><span>24h</span><b>${percent(price.change24hPct)}</b></article><article><span>Khối lượng 24h</span><b>${finite(price.volume24hUSDT) ? `${number(price.volume24hUSDT, 2)} USDT` : MISSING}</b></article><article><span>Basis</span><b>${percent(price.basisPct)}</b></article></section>
    <section class="panel context"><div class="section-heading"><div><p class="eyebrow">Đa khung thời gian</p><h3>Xu hướng và xung đột</h3></div></div><p>${(report?.summary?.explanations || []).map(text).join(' ') || MISSING}</p>${(report?.summary?.conflicts || []).length ? `<aside class="conflicts" aria-label="Xung đột khung thời gian"><b>Điểm cần lưu ý</b><ul>${report.summary.conflicts.map((item) => `<li>${text(item)}</li>`).join('')}</ul></aside>` : ''}</section>
    <section class="frame-grid">${frames.map((frame) => renderFrame(frame, report?.timeframes?.[frame])).join('')}</section>
    <section class="panel classification"><p class="eyebrow">Nhóm theo giáo trình</p><h3>${text(report?.classification?.label)}</h3><p>${text(report?.classification?.group)} · ${text(report?.classification?.dir)}</p><ul>${(report?.classification?.traits || []).map((trait) => `<li>${text(trait)}</li>`).join('') || `<li>${MISSING}</li>`}</ul><p class="wait">${text(report?.classification?.wait)}</p>${(report?.classification?.conflicts || []).length ? `<p class="conflict-line">${report.classification.conflicts.map(text).join(' · ')}</p>` : ''}<small>Phân nhóm giáo trình mô tả đặc điểm; không phải xác suất thắng hay khuyến nghị giao dịch.</small></section>
    <section class="two-col"><section class="panel"><p class="eyebrow">Gần và sâu hơn</p><h3>Hỗ trợ</h3>${renderLevels(report?.levels?.supports, 'support')}</section><section class="panel"><p class="eyebrow">Gần và sâu hơn</p><h3>Kháng cự</h3>${renderLevels(report?.levels?.resistances, 'resistance')}</section></section>
    <section class="two-col"><section class="panel"><p class="eyebrow">Bối cảnh BTC</p><h3>${text(report?.market?.label)}</h3><p>${(report?.market?.explanations || []).map(text).join(' ') || MISSING}</p><div class="metric-list">${(report?.market?.metrics || []).map(metricRow).join('') || `<p class="empty-copy">${MISSING}</p>`}</div></section><section class="panel"><p class="eyebrow">Phái sinh</p><h3>OI, funding &amp; long/short</h3><div class="metric-list">${(report?.derivatives?.metrics || []).map(metricRow).join('') || `<p class="empty-copy">${MISSING}</p>`}</div><ul class="notes">${(report?.derivatives?.notes || []).map((note) => `<li>${text(note)}</li>`).join('')}</ul></section></section>
    ${renderChart(report?.chart?.candles)}
    <section class="panel data-quality"><p class="eyebrow">Chất lượng dữ liệu</p><h3>Nguồn, độ tuổi và phần còn thiếu</h3><ul class="warnings">${(report?.quality?.warnings || []).map((item) => `<li>${text(item)}</li>`).join('')}${(report?.quality?.missing || []).map((item) => `<li>${text(item?.key)}: ${text(item?.reason)}</li>`).join('')}</ul><details><summary>Nguồn đã kiểm tra</summary><ul class="sources">${(report?.quality?.sources || []).map(renderSource).join('') || `<li>${MISSING}</li>`}</ul></details></section>
  </section>`;
}

export function createFuturesController({ form, input, output, status, submit, loadAnalysis }) {
  let current = null;
  let requestId = 0;
  const setStatus = (message, state = '') => { status.textContent = message; status.dataset.state = state; };
  async function run(event) {
    event?.preventDefault();
    const coin = input.value.trim();
    if (!coin) { current?.abort(); ++requestId; output.innerHTML=''; output.removeAttribute('aria-busy'); submit.disabled=false; setStatus('Nhập mã coin Futures, ví dụ BTC hoặc BTCUSDT.', 'error'); input.setAttribute('aria-invalid', 'true'); input.focus(); return; }
    input.removeAttribute('aria-invalid');
    current?.abort();
    const controller = new AbortController(); current = controller;
    const mine = ++requestId;
    output.innerHTML = '<section class="panel pending"><h2>Đang kiểm tra hợp đồng Futures…</h2><p>Đang lấy nến đóng, chỉ báo và dữ liệu phái sinh.</p></section>';
    output.setAttribute('aria-busy', 'true'); submit.disabled = true; setStatus('Đang tải phân tích Futures.', 'pending');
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
