// Public market data only. Shared by Node verification and the no-login browser page.
import { buildFuturesReport } from './futures-analysis.mjs';
import { buildFuturesCatalog, describeFuturesAsset, resolveFuturesInput } from './futures-catalog.mjs';

const HOSTS = ['https://www.binance.com', 'https://fapi.binance.com'];
const SPOT_HOSTS = ['https://api.binance.com', 'https://www.binance.com'];
const FRAMES = ['15m', '1h', '4h', '1d'];
const object = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const positive = v => (typeof v === 'string' && v.trim() !== '' || typeof v === 'number') && Number.isFinite(Number(v)) && Number(v) > 0;
const abortError = () => new DOMException('Đã hủy yêu cầu phân tích.', 'AbortError');
const checkAbort = signal => { if (signal?.aborted) throw abortError(); };

export function normalizeFuturesSymbol(input) {
  if (typeof input !== 'string') throw new Error('Nhập mã hợp đồng Futures USDT, ví dụ BTC hoặc AGT.');
  let s = input.trim().normalize('NFKC').toUpperCase().replace(/^\$/, '');
  if (s.endsWith('/USDT')) s = s.slice(0, -5);
  else if (s.endsWith('USDT')) s = s.slice(0, -4);
  if (!/^[\p{L}\p{N}]{1,25}$/u.test(s) || s === 'USDT' || /USDC$/.test(s)) throw new Error('Mã hợp đồng không hợp lệ. Chỉ hỗ trợ hợp đồng vĩnh cửu USDT.');
  return `${s}USDT`;
}

function describeError(e) {
  return e?.name === 'AbortError' ? 'Hết thời gian chờ dữ liệu.' : String(e?.message || 'Không đọc được dữ liệu.');
}

async function requestJson(path, validate, { fetchImpl, signal, timeoutMs = 12000 }) {
  let reason = 'Không có dữ liệu.';
  // The www /futures/data route lacks browser CORS; use the public Futures host first.
  const hosts = path.startsWith('/api/v3/') ? SPOT_HOSTS : path.startsWith('/futures/data/') ? [...HOSTS].reverse() : HOSTS;
  for (const host of hosts) {
    checkAbort(signal);
    const controller = new AbortController();
    const cancel = () => controller.abort();
    signal?.addEventListener('abort', cancel, { once: true });
    const timer = setTimeout(cancel, timeoutMs);
    try {
      const url = host + path;
      const response = await fetchImpl(url, { method: 'GET', signal: controller.signal, cache: 'no-store' });
      checkAbort(signal);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      checkAbort(signal);
      if (object(data) && Number(data.code) < 0) throw new Error('API trả về lỗi dữ liệu.');
      if (!validate(data)) throw new Error('Cấu trúc dữ liệu API không hợp lệ.');
      return { data, url, fetchedAt: new Date().toISOString() };
    } catch (e) {
      checkAbort(signal);
      reason = describeError(e);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
    }
  }
  throw new Error(reason);
}

async function bounded(tasks, run, width = 5) {
  let cursor = 0;
  await Promise.all(Array.from({ length: Math.min(width, tasks.length) }, async () => {
    while (cursor < tasks.length) {
      const task = tasks[cursor++];
      await run(task);
    }
  }));
}

export async function loadFuturesCatalog({ fetchImpl = globalThis.fetch, signal } = {}) {
  const result = await requestJson('/fapi/v1/exchangeInfo', d => object(d) && Array.isArray(d.symbols), { fetchImpl, signal });
  return buildFuturesCatalog(result.data);
}

export async function fetchFuturesSnapshot(input, { fetchImpl = globalThis.fetch, signal, onProgress = () => {} } = {}) {
  checkAbort(signal);
  // Validate syntax before network access, while allowing names resolved against live listings below.
  if (typeof input !== 'string' || !input.trim() || /[<>;?\\/]/.test(input.replace(/\/USDT$/i, ''))) normalizeFuturesSymbol(input);
  let symbol;
  const sources = [], missing = [];
  const notify = text => { checkAbort(signal); onProgress(text); };
  const params = p => new URLSearchParams(p).toString();
  const read = async (key, path, valid, required = false) => {
    try {
      const r = await requestJson(path, valid, { fetchImpl, signal });
      sources.push({ key, url: r.url, fetchedAt: r.fetchedAt, status: 'ok' });
      return r.data;
    } catch (e) {
      checkAbort(signal);
      if (required) throw new Error(`Không lấy được ${key === 'serverTime' ? 'thời gian sàn' : key}: ${describeError(e)}`);
      const reason = describeError(e);
      sources.push({ key, url: HOSTS[0] + path, fetchedAt: new Date().toISOString(), status: 'missing', reason });
      missing.push({ key, reason });
      return null;
    }
  };
  notify('Đang kiểm tra danh mục hợp đồng trên Binance Futures…');
  const [exchange, clock] = await Promise.all([
    read('exchangeInfo', '/fapi/v1/exchangeInfo', d => object(d) && Array.isArray(d.symbols), true),
    read('serverTime', '/fapi/v1/time', d => object(d) && positive(d.serverTime), true),
  ]);
  checkAbort(signal);
  symbol = normalizeFuturesSymbol(resolveFuturesInput(input, buildFuturesCatalog(exchange)));
  const contract = exchange.symbols.find(s => s.symbol === symbol && s.status === 'TRADING' && ['PERPETUAL', 'TRADIFI_PERPETUAL'].includes(s.contractType) && s.quoteAsset === 'USDT');
  if (!contract) throw new Error(`Không có hợp đồng Futures vĩnh cửu USDT đang giao dịch cho ${symbol}. Không dùng giá Spot hoặc Alpha thay thế.`);
  const ticker = await read('ticker', '/fapi/v1/ticker/24hr?' + params({ symbol }), d => object(d) && d.symbol === symbol && positive(d.lastPrice) && positive(d.closeTime) && Number(d.closeTime) <= Number(clock.serverTime) + 60000 && Number(clock.serverTime) - Number(d.closeTime) <= 5 * 60000, true);
  const asset = describeFuturesAsset(contract);
  const snapshot = { symbol, contract, asset, serverTime: Number(clock.serverTime), fetchedAt: new Date().toISOString(), ticker, candles: {}, btcCandles: {}, sources, missing };
  notify('Đang lấy nến đã đóng, vị thế mở, phí duy trì vị thế và sổ lệnh…');
  const tasks = FRAMES.map(frame => ({ key: `candles.${frame}`, path: '/fapi/v1/klines?' + params({ symbol, interval: frame, limit: 500 }), valid: Array.isArray, put: d => { snapshot.candles[frame] = d || []; } }));
  if (!asset.isTradFi && symbol !== 'BTCUSDT') for (const frame of ['1h', '4h', '1d']) tasks.push({ key: `btcCandles.${frame}`, path: '/fapi/v1/klines?' + params({ symbol: 'BTCUSDT', interval: frame, limit: 500 }), valid: Array.isArray, put: d => { snapshot.btcCandles[frame] = d || []; } });
  const definitions = [
    ['premiumIndex', '/fapi/v1/premiumIndex', { symbol }, d => object(d) && d.symbol === symbol && positive(d.markPrice) && positive(d.indexPrice)],
    ['openInterest', '/fapi/v1/openInterest', { symbol }, d => object(d) && d.symbol === symbol && Number.isFinite(Number(d.openInterest)) && d.openInterest !== null && d.openInterest !== ''],
    ['oiHistory', '/futures/data/openInterestHist', { symbol, period: '1h', limit: 30 }, Array.isArray],
    ['oiFastHistory', '/futures/data/openInterestHist', { symbol, period: '5m', limit: 30 }, Array.isArray],
    ['fundingHistory', '/fapi/v1/fundingRate', { symbol, limit: 100 }, Array.isArray],
    ['fundingInfo', '/fapi/v1/fundingInfo', {}, Array.isArray],
    ['topPositionRatio', '/futures/data/topLongShortPositionRatio', { symbol, period: '1h', limit: 1 }, Array.isArray],
    ['topAccountRatio', '/futures/data/topLongShortAccountRatio', { symbol, period: '1h', limit: 1 }, Array.isArray],
    ['globalAccountRatio', '/futures/data/globalLongShortAccountRatio', { symbol, period: '1h', limit: 1 }, Array.isArray],
    ['depth', '/fapi/v1/depth', { symbol, limit: 1000 }, d => object(d) && Array.isArray(d.bids) && Array.isArray(d.asks)],
  ];
  for (const [key, endpoint, query, valid] of definitions) tasks.push({ key, path: endpoint + (Object.keys(query).length ? '?' + params(query) : ''), valid, put: d => { snapshot[key] = d; } });
  await bounded(tasks, async task => { checkAbort(signal); const data = await read(task.key, task.path, task.valid); task.put(data); });
  checkAbort(signal);
  // Supplementary native Spot evidence is never a substitute for Futures candles.
  snapshot.spotContract = null;
  snapshot.spotCandles1h = [];
  if (!asset.isTradFi && typeof contract.baseAsset === 'string' && /^[A-Z][A-Z0-9]*$/.test(contract.baseAsset)) {
    const sameSpot = s => s && s.symbol === symbol && s.baseAsset === contract.baseAsset && s.quoteAsset === 'USDT' && s.status === 'TRADING' && s.isSpotTradingAllowed !== false;
    const info = await read('spotContract', '/api/v3/exchangeInfo?' + params({ symbol }), d => object(d) && Array.isArray(d.symbols) && d.symbols.some(sameSpot));
    if (info) {
      snapshot.spotContract = info.symbols.find(sameSpot);
      snapshot.spotCandles1h = await read('spotCandles1h', '/api/v3/klines?' + params({ symbol, interval: '1h', limit: 500 }), Array.isArray) || [];
    }
  }
  checkAbort(signal);
  if (symbol === 'BTCUSDT') for (const frame of ['1h', '4h', '1d']) {
    snapshot.btcCandles[frame] = snapshot.candles[frame];
    const source = sources.find(s => s.key === `candles.${frame}`);
    if (source) sources.push({ ...source, key: `btcCandles.${frame}` });
  }
  snapshot.fetchedAt = new Date().toISOString();
  notify('Đang tính chỉ báo và đối chiếu vùng giá theo nến đã đóng…');
  return snapshot;
}

export async function loadFuturesAnalysis(input, options = {}) {
  const snapshot = await fetchFuturesSnapshot(input, options);
  checkAbort(options.signal);
  return buildFuturesReport(snapshot);
}
