/* Versioned local backup format. No network requests or account data service. */
(function (root, factory) {
  const transfer = factory();
  if (typeof module === 'object' && module.exports) module.exports = transfer;
  else root.StockLensTransfer = transfer;
  if (typeof document !== 'undefined') document.addEventListener('DOMContentLoaded', () => transfer.bind());
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';
  const KEYS = ['pulse-watchlist', 'pulse-recent', 'pulse-trades', 'pulse-comparison-history', 'pulse-research-history', 'pulse-settings'];
  const MAX_BYTES = 5 * 1024 * 1024;
  const fail = message => { throw new Error(message); };
  const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  function text(value, max, label) {
    if (typeof value !== 'string' || value.length > max) fail(`${label}格式或长度不正确`);
    return value;
  }
  function symbol(value) {
    value = text(value, 20, '股票代码').trim().toUpperCase();
    if (!/^[A-Z0-9][A-Z0-9.-]{0,19}$/.test(value)) fail('备份包含无效股票代码');
    return value === '0700.HK' ? '00700.HK' : value;
  }
  function date(value) {
    text(value, 40, '时间');
    if (!Number.isFinite(Date.parse(value))) fail('备份包含无效时间');
    return value;
  }
  function array(value, max, label) {
    if (!Array.isArray(value) || value.length > max) fail(`${label}必须为数组，且不超过${max}条`);
    return value;
  }
  function validate(payload) {
    if (!object(payload) || payload.format !== 'stocklens-local-backup' || payload.version !== 1 || !object(payload.data)) fail('不是支持的 StockLens v1 备份');
    if (!Object.keys(payload.data).length || Object.keys(payload.data).some(key => !KEYS.includes(key))) fail('备份包含未知或空的数据分区');
    const data = {};
    for (const [key, value] of Object.entries(payload.data)) {
      if (key === 'pulse-watchlist' || key === 'pulse-recent') {
        data[key] = [...new Set(array(value, 500, '股票列表').map(symbol))];
      } else if (key === 'pulse-trades') {
        const holdings = {};
        data[key] = array(value, 10000, '交易流水').map(item => {
          if (!object(item)) fail('交易流水格式不正确');
          const code = symbol(item.symbol), side = item.side || 'buy';
          if (!['buy', 'sell'].includes(side) || !Number.isFinite(item.qty) || !Number.isFinite(item.price) || item.qty <= 0 || item.price <= 0 || !Number.isFinite(item.qty * item.price)) fail('交易数量、价格或方向无效');
          if (!['USD', 'CNY', 'HKD'].includes(item.currency)) fail('交易币种无效');
          holdings[code] = (holdings[code] || 0) + (side === 'sell' ? -item.qty : item.qty);
          if (holdings[code] < -1e-8 || !Number.isFinite(holdings[code])) fail('交易流水存在超额卖出或无效持仓');
          return {symbol: code, side, qty: item.qty, price: item.price, currency: item.currency, date: date(item.date)};
        });
      } else if (key === 'pulse-comparison-history') {
        data[key] = array(value, 100, '对比历史').map(item => {
          if (!object(item)) fail('对比历史格式不正确');
          const symbols = array(item.symbols, 5, '对比股票').map(symbol);
          if (symbols.length < 2 || new Set(symbols).size !== symbols.length) fail('对比记录至少包含两只不同股票');
          return {symbols, at: date(item.at)};
        });
      } else if (key === 'pulse-research-history') {
        data[key] = array(value, 100, '研究历史').map(item => {
          if (!object(item)) fail('研究历史格式不正确');
          const sources = array(item.sources || [], 20, '研究来源').map(source => {
            if (!object(source)) fail('研究来源格式不正确');
            const url = new URL(text(source.url, 4096, '来源链接'));
            if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) fail('研究来源链接不受支持');
            return {title: text(source.title, 2000, '来源标题'), url: url.href, published_at: text(source.published_at || '', 100, '发布时间')};
          });
          return {symbol: item.symbol ? symbol(item.symbol) : '', question: text(item.question, 2000, '研究问题'), answer: text(item.answer, 100000, '研究答复'), at: date(item.at), sources};
        });
      } else {
        if (!object(value) || !['ALL', 'CN', 'US', 'HK'].includes(value.market) || (value.currency && value.currency !== '按股票原始币种')) fail('偏好设置格式不正确');
        data[key] = {market: value.market, currency: '按股票原始币种'};
      }
    }
    return {format: 'stocklens-local-backup', version: 1, exported_at: payload.exported_at || '', data};
  }
  function parse(content) {
    if (typeof content !== 'string' || new TextEncoder().encode(content).length > MAX_BYTES) fail('备份文件不能超过5MB');
    let payload;
    try { payload = JSON.parse(content); } catch { fail('文件不是有效的JSON'); }
    return validate(payload);
  }
  function snapshot(storage, defaults = {}) {
    const data = {};
    for (const key of KEYS) {
      const value = storage.getItem(key);
      if (value !== null) {
        try { data[key] = JSON.parse(value); } catch { fail(`本地${key}数据损坏，请先修复或移除该项`); }
      }
    }
    // A fresh browser still exports a usable empty backup.
    if (!Object.hasOwn(data, 'pulse-watchlist')) data['pulse-watchlist'] = defaults.watchlist || [];
    return parse(JSON.stringify({format: 'stocklens-local-backup', version: 1, exported_at: new Date().toISOString(), data}));
  }
  function restore(storage, payload) {
    payload = validate(payload);
    const entries = Object.entries(payload.data), previous = new Map(entries.map(([key]) => [key, storage.getItem(key)]));
    try {
      for (const [key, value] of entries) storage.setItem(key, JSON.stringify(value));
    } catch {
      let restored = true;
      for (const [key, value] of previous) {
        try { if (value === null) storage.removeItem(key); else storage.setItem(key, value); } catch { restored = false; }
      }
      fail(restored ? '保存失败，已还原原有记录；请检查浏览器存储空间' : '保存失败，部分记录未能还原，请保留备份文件并检查浏览器存储');
    }
    return entries.length;
  }
  function bind() {
    const input = document.querySelector('#backupFile'), apply = document.querySelector('#importBackup'), status = document.querySelector('#backupStatus');
    if (!input || !apply || !status) return;
    let pending = null, readVersion = 0;
    document.querySelector('#exportBackup').addEventListener('click', () => {
      try {
        const content = JSON.stringify(snapshot(localStorage, window.StockLensDefaults), null, 2), url = URL.createObjectURL(new Blob([content], {type: 'application/json'}));
        const link = document.createElement('a');
        link.href = url; link.download = `StockLens-backup-${new Date().toISOString().slice(0, 10)}.json`;
        document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
        status.textContent = '已生成本地备份文件，可在另一浏览器的设置页导入。';
      } catch (error) { status.textContent = `导出失败：${error.message}`; }
    });
    input.addEventListener('change', async () => {
      const version = ++readVersion; pending = null; apply.disabled = true;
      const file = input.files[0];
      if (!file) { status.textContent = '尚未选择备份文件。'; return; }
      try {
        if (file.size > MAX_BYTES) fail('备份文件不能超过5MB');
        const value = parse(await file.text());
        if (version !== readVersion) return;
        pending = value;
        const labels = ['自选', '最近浏览', '模拟交易', '对比历史', '研究历史', '偏好'];
        status.textContent = `文件已检查：${Object.entries(value.data).map(([key, data]) => `${labels[KEYS.indexOf(key)]} ${Array.isArray(data) ? data.length + '条' : '1组'}`).join('、')}。导入将替换这些分区的当前记录，其他分区保留。`;
        apply.disabled = false;
      } catch (error) { if (version === readVersion) status.textContent = `无法导入：${error.message}`; }
    });
    apply.addEventListener('click', () => {
      if (!pending) return;
      try {
        const count = restore(localStorage, pending);
        pending = null; apply.disabled = true;
        if (typeof window.syncLocalState === 'function') window.syncLocalState();
        const settings = JSON.parse(localStorage.getItem('pulse-settings') || '{}');
        if (settings.market) document.querySelector('#settingMarket').value = settings.market;
        status.textContent = `已导入${count}个数据分区；打开对应页面即可查看。`;
      } catch (error) { status.textContent = `导入失败：${error.message}`; }
    });
  }
  return {parse, validate, snapshot, restore, bind, KEYS, MAX_BYTES};
});
