const VERIFIED = Object.freeze({
  XAU: { name: 'Vàng', category: 'metal', aliases: ['Vàng', 'Gold'] },
  XAG: { name: 'Bạc', category: 'metal', aliases: ['Bạc', 'Silver'] },
  AAPL: { name: 'Apple', category: 'stock', aliases: ['Apple'] },
  NVDA: { name: 'NVIDIA', category: 'stock', aliases: ['NVIDIA'] },
  MSFT: { name: 'Microsoft', category: 'stock', aliases: ['Microsoft'] },
  TSLA: { name: 'Tesla', category: 'stock', aliases: ['Tesla'] },
  SPY: { name: 'S&P 500 ETF', category: 'index', aliases: ['S&P500', 'S&P 500 ETF'] },
  QQQ: { name: 'Nasdaq 100 ETF', category: 'index', aliases: ['Nasdaq100', 'Nasdaq 100 ETF'] },
});

const CATEGORIES = new Set(['metal', 'stock', 'index', 'commodity', 'crypto', 'other']);

function fold(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLocaleLowerCase('en-US')
    .trim();
}
function metadataCategory(contract) {
  const type = fold(contract?.underlyingType);
  const subtype = fold(Array.isArray(contract?.underlyingSubType)
    ? contract.underlyingSubType.join(' ')
    : contract?.underlyingSubType);
  if (/metal|precious|gold|silver/.test(type)) return 'metal';
  if (/equity|stock|share/.test(type)) return 'stock';
  if (/index|etf/.test(type)) return 'index';
  if (/commodity/.test(type)) return 'commodity';
  if (!/tradfi/.test(subtype) && /crypto|coin|token|pow/.test(`${type} ${subtype}`)) return 'crypto';
  return 'other';
}

function cleanAliases(values) {
  const seen = new Set();
  return values.filter(value => {
    const key = fold(value);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function describeFuturesAsset(contract = {}) {
  const symbol = String(contract.symbol ?? '').toUpperCase();
  const baseAsset = String(contract.baseAsset ?? symbol.replace(/USDT$/, '')).toUpperCase();
  const verified = VERIFIED[baseAsset];
  const category = verified?.category ?? metadataCategory(contract);
  const name = verified?.name ?? String(contract.name ?? baseAsset);
  const aliases = cleanAliases([
    ...(verified?.aliases ?? []),
    ...(Array.isArray(contract.aliases) ? contract.aliases : []),
  ]);
  const asset = {
    symbol,
    baseAsset,
    name,
    category: CATEGORIES.has(category) ? category : 'other',
    isTradFi: contract.contractType === 'TRADIFI_PERPETUAL'
      || ['metal', 'stock', 'index', 'commodity'].includes(category)
      || /tradfi/i.test(Array.isArray(contract.underlyingSubType)
        ? contract.underlyingSubType.join(' ')
        : String(contract.underlyingSubType ?? '')),
    aliases,
  };
  if (contract.underlyingType != null) asset.underlyingType = String(contract.underlyingType);
  if (contract.underlyingSubType != null) asset.underlyingSubType = String(contract.underlyingSubType);
  return asset;
}

export function buildFuturesCatalog(exchangeInfo = {}) {
  const symbols = Array.isArray(exchangeInfo) ? exchangeInfo : exchangeInfo.symbols;
  if (!Array.isArray(symbols)) return [];
  const seen = new Set();
  return symbols
    .filter(contract => {
      const symbol = String(contract?.symbol ?? '').toUpperCase();
      return contract?.status === 'TRADING'
        && ['PERPETUAL', 'TRADIFI_PERPETUAL'].includes(contract?.contractType)
        && String(contract?.quoteAsset ?? '').toUpperCase() === 'USDT'
        && (!contract.baseAsset || symbol === `${String(contract.baseAsset).toUpperCase()}USDT`)
        && symbol && !seen.has(symbol) && seen.add(symbol);
    })
    .map(describeFuturesAsset);
}

function labels(asset) {
  return [asset.symbol, asset.baseAsset, asset.name, ...(asset.aliases ?? [])];
}

export function searchFuturesCatalog(catalog = [], query, limit = 12) {
  const needle = fold(query);
  const max = Number.isFinite(Number(limit)) ? Math.max(0, Number(limit)) : 12;
  if (!needle || max === 0) return [];
  const exactCode = [];
  const exactText = [];
  const partial = [];
  for (const asset of catalog) {
    const code = labels(asset).slice(0, 2).some(label => fold(label) === needle);
    const exact = labels(asset).some(label => fold(label) === needle);
    const match = labels(asset).some(label => fold(label).includes(needle));
    if (code) exactCode.push(asset);
    else if (exact) exactText.push(asset);
    else if (match) partial.push(asset);
  }
  return [...exactCode, ...exactText, ...partial].slice(0, max);
}

export function resolveFuturesInput(input, catalog = []) {
  const original = input;
  const needle = fold(input);
  if (!needle) return original;
  const codeMatches = catalog.filter(asset => [asset.symbol, asset.baseAsset].some(label => fold(label) === needle));
  if (codeMatches.length) return codeMatches[0].symbol;
  const matches = catalog.filter(asset => labels(asset).some(label => fold(label) === needle));
  const unique = [...new Map(matches.map(asset => [asset.symbol, asset])).values()];
  if (unique.length === 1) return unique[0].symbol;
  if (unique.length > 1) {
    throw new Error(`Tên hoặc bí danh “${String(input)}” trùng nhiều hợp đồng: ${unique.map(asset => asset.symbol).join(', ')}`);
  }
  return original;
}
