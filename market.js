/* Shared A-share charts embedded in existing stock detail areas. ECharts is served locally; no CDN dependency at runtime. */
(() => {
  'use strict';
  const root = document.querySelector('#realMarket');
  if (!root) return;
  const el = id => document.getElementById(id);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  const base = (window.STOCKLENS_CONFIG?.apiBaseUrl || (local ? 'http://127.0.0.1:8000/api' : '')).replace(/\/+$/, '');
  const palette = window.StockLensTheme?.palette || {rise:'#fb7185',fall:'#34d399',gold:'#fbbf24',emerald:'#34d399',blue:'#60a5fa',violet:'#a78bfa'};
  const red = palette.rise, green = palette.fall, gold = palette.gold;
  const charts = new Map();
  let current = '', generation = 0, historyRequest = 0, compareRequest = 0;
  let boardSelection = 0, flowAttempt = 0;
  let historyData = null, busy = null, quoteTimer = null, auto = false, loading = false, latestQuote = null;
  const fmt = (v, digits = 2) => v == null ? '—' : Number(v).toLocaleString('zh-CN', {maximumFractionDigits: digits});
  const signed = v => v == null ? '—' : `${v >= 0 ? '+' : ''}${fmt(v)}%`;
  const amount = v => v == null ? '—' : Math.abs(v) >= 1e8 ? `${fmt(v / 1e8)} 亿` : `${fmt(v / 1e4)} 万`;
  const text = (id, value) => { el(id).textContent = value; };
  const status = (id, message, error = false) => { text(id, message); el(id).classList.toggle('is-error', error); };

  async function request(path, signal) {
    if (!base) throw Error('行情服务暂不可用，请稍后重试。');
    const timeout = AbortSignal.timeout(60000);
    const response = await fetch(base + '/v1/ashares' + path, {signal: signal ? AbortSignal.any([signal, timeout]) : timeout});
    const data = await response.json();
    if (!response.ok) throw Object.assign(Error(data.error?.message || `HTTP ${response.status}`),
      {status:response.status, retryAfter:data.error?.retry_after});
    if (data.mock !== false) throw Error('暂时无法确认行情来源，请稍后刷新。');
    return data;
  }

  function chart(id) {
    if (!window.echarts) throw Error('图表库加载失败，请刷新页面');
    if (!charts.has(id)) charts.set(id, echarts.init(el(id), null, {renderer: 'canvas'}));
    charts.get(id).resize();
    return charts.get(id);
  }

  function provenance(data) {
    const source = (data.source || '公开行情').replace(/（备用源）/g, '');
    return `${source} · 行情截至 ${data.data_as_of || '—'}${data.stale || data.component_stale ? ' · 上次更新数据' : ''}`;
  }

  function clearChart(id) {
    if (charts.has(id)) charts.get(id).clear();
  }

  const axis = typeof window !== 'undefined' && window.StockLensTheme ? window.StockLensTheme.charts.axis : {
    axisLine: {lineStyle: {color: 'rgba(158,190,229,.18)'}}, axisLabel: {color: '#8fa2bc', fontSize: 10},
    splitLine: {lineStyle: {color: 'rgba(158,190,229,.075)', type: 'dashed'}}, axisTick: {show: false}
  };
  const common = typeof window !== 'undefined' && window.StockLensTheme ? window.StockLensTheme.charts.common : {
    backgroundColor: '#090f19', animation: false, textStyle: {color: '#b1c1d6', fontFamily: 'system-ui'},
    tooltip: {trigger: 'axis', axisPointer: {type: 'cross'}, backgroundColor: 'rgba(13,23,37,.91)', borderColor: 'rgba(195,218,248,.15)',
      textStyle: {color: '#e9f1fc', fontSize: 12}, confine: true, renderMode: 'html', className: 'terminal-chart-tooltip'},
    legend: {textStyle: {color: '#8fa2bc'}, top: 8, inactiveColor: '#40536b'},
    toolbox: {right: 10, iconStyle: {borderColor: '#8fa2bc'}, feature: {restore: {}, saveAsImage: {pixelRatio: 2, backgroundColor: '#090f19'}}}
  };

  function candleOption(data, controls = {}) {
    const bars = data.items, dates = bars.map(b => b.time);
    const ma = controls.ma ?? el('realMA').checked, boll = controls.boll ?? el('realBOLL').checked;
    const oscillator = controls.oscillator || el('realOscillator').value;
    const line = (name, field, color, yAxisIndex = 0, xAxisIndex = 0) => ({name, type: 'line', data: bars.map(b => b[field]),
      xAxisIndex, yAxisIndex, symbol: 'none', connectNulls: false, lineStyle: {width: 1.3, color}, itemStyle: {color}});
    const markers = [];
    for (const bar of bars) for (const signal of bar.signals || []) {
      markers.push({name: signal, coord: [bar.time, bar.high], value: signal === '异常放量' ? '量' : signal.includes('涨') ? '涨?' : '跌?',
        itemStyle: {color: signal === '异常放量' ? gold : signal.includes('涨') ? red : green}});
    }
    const series = [{name: 'K线', type: 'candlestick', data: bars.map(b => [b.open, b.close, b.low, b.high]),
      itemStyle: {color: red, color0: green, borderColor: red, borderColor0: green},
      markPoint: {symbol: 'pin', symbolSize: 32, label: {fontSize: 10, color: '#111827'}, data: markers}},
    {name: '成交量(股)', type: 'bar', xAxisIndex: 1, yAxisIndex: 1,
      data: bars.map(b => ({value: b.volume, itemStyle: {color: b.close >= b.open ? red : green}}))}];
    if (ma) [[5, gold], [10, palette.blue], [20, palette.violet], [60, palette.emerald]].forEach(([n, c]) => series.push(line(`MA${n}`, `ma${n}`, c)));
    if (boll) [['BOLL中轨', 'boll_mid', '#a3b6d4'], ['BOLL上轨', 'boll_upper', '#e8a4ca'], ['BOLL下轨', 'boll_lower', '#a4c7e8']].forEach(a => series.push(line(...a)));
    if (oscillator === 'macd') {
      series.push({name: 'MACD柱', type: 'bar', xAxisIndex: 2, yAxisIndex: 2,
        data: bars.map(b => ({value: b.macd, itemStyle: {color: b.macd >= 0 ? red : green}}))},
      line('DIF', 'dif', gold, 2, 2), line('DEA', 'dea', palette.blue, 2, 2));
    } else {
      series.push({...line('RSI14', 'rsi14', palette.violet, 2, 2), markLine: {silent: true, symbol: 'none',
        data: [{yAxis: 30}, {yAxis: 70}], lineStyle: {color: 'rgba(158,190,229,.3)', type: 'dashed'}}});
    }
    return {...common,
      legend: {...common.legend, type: 'scroll', right: 96},
      axisPointer: {link: [{xAxisIndex: 'all'}], label: {backgroundColor: '#183b35', color: '#d9fff0'}},
      grid: [{left: 65, right: 30, top: 46, height: '46%'}, {left: 65, right: 30, top: '58%', height: '13%'},
        {left: 65, right: 30, top: '76%', height: '14%'}],
      xAxis: [0, 1, 2].map(i => ({...axis, type: 'category', gridIndex: i, data: dates, boundaryGap: true,
        axisLabel: {...axis.axisLabel, show: i === 2, hideOverlap: true}, splitLine: {show: false}})),
      yAxis: [0, 1, 2].map(i => ({...axis, type: 'value', gridIndex: i, scale: i === 0, splitNumber: i === 0 ? 5 : 2,
        name: i === 0 ? '价格 / CNY' : i === 1 ? '成交量 / 股' : oscillator.toUpperCase(),
        nameTextStyle: {color: '#8fa2bc', fontSize: 10},
        ...(i === 2 && oscillator === 'rsi' ? {min: 0, max: 100} : {}),
        axisLabel: {...axis.axisLabel, formatter: value => i === 1 ? (value >= 1e8 ? `${fmt(value / 1e8, 1)}亿` : `${fmt(value / 1e4, 1)}万`) : fmt(value)}})),
      dataZoom: [{type: 'inside', xAxisIndex: [0, 1, 2], start: data.period === '1' ? 0 : 65, end: 100},
        {type: 'slider', xAxisIndex: [0, 1, 2], bottom: 0, height: 21, start: data.period === '1' ? 0 : 65,
          borderColor: 'rgba(195,218,248,.1)', textStyle: {color: '#8fa2bc'}, fillerColor: 'rgba(52,211,153,.09)', backgroundColor: '#080e17', dataBackground: {lineStyle: {color: '#40536b'}, areaStyle: {color: 'rgba(96,165,250,.04)'}}, selectedDataBackground: {lineStyle: {color: palette.emerald}, areaStyle: {color: 'rgba(52,211,153,.08)'}}, handleStyle: {color: '#142c2a', borderColor: 'rgba(52,211,153,.4)'}}], series};
  }

  function renderHistory(data, preserveZoom = false) {
    const c = chart('realCandle');
    const zoom = preserveZoom ? c.getOption()?.dataZoom : null;
    c.setOption(candleOption(data), true);
    if (zoom?.length) c.dispatchAction({type: 'dataZoom', start: zoom[0].start, end: zoom[0].end});
    status('realChartStatus', provenance(data));
    text('realDataDetails', [
      `数据来源：${data.source || '公开行情'}`,
      `行情截至：${data.data_as_of || '—'}`,
      `本次获取：${data.fetched_at || '—'}`,
      '公开行情可能存在延迟，请以行情时间为准。',
      data.stale || data.component_stale ? '当前展示上次成功更新的数据。' : '',
      data.fallback ? `多源行情已自动接续。本次图表使用${data.source}。` : '',
      data.cache_warning ? '本次行情已加载，本地缓存暂未保存。' : ''
    ].filter(Boolean).join('\n'));
    text('realSignalNote', data.signal_note);
    const last = data.items.at(-1);
    text('realFeatureSummary', `MA5 ${fmt(last.ma5)} · MA20 ${fmt(last.ma20)} · RSI14 ${fmt(last.rsi14)} · 20日量比 ${data.period === 'day' ? fmt(last.volume_ratio20) : '仅日线统计'}`);
    const signals = data.items.flatMap(b => (b.signals || []).map(s => `${b.time} ${s}`)).reverse().slice(0, 8);
    const noSignalText = data.period !== 'day'
      ? '分时K线不标注异常放量或涨跌停；切换日K可查看这些信号。'
      : data.adjust !== 'none'
        ? '本窗口未见异常放量；涨跌停标注仅支持不复权日K。'
        : '本窗口未见异常放量、疑似涨停或疑似跌停。';
    text('realSignals', signals.length ? signals.join('　 /　 ') : noSignalText);
    text('realExportStatus', `${data.items.length} 根 · ${data.adjust === 'none' ? '不复权' : data.adjust === 'qfq' ? '前复权' : '后复权'} · 红涨绿跌`);
    c.resize();
  }

  async function loadHistory(token, preserve = false) {
    const id = ++historyRequest, symbol = current;
    let period = el('realPeriod').value, adjust = el('realAdjust').value;
    const intraday = period !== 'day';
    if (intraday) { adjust = 'none'; el('realAdjust').value = 'none'; }
    el('realAdjust').disabled = intraday;
    [...el('realAdjust').options].forEach(option => { option.disabled = intraday && option.value !== 'none'; });
    status('realChartStatus', '正在加载行情和技术指标…');
    text('realDataDetails', '正在更新行情数据说明…');
    if (!preserve) { historyData = null; clearChart('realCandle'); text('realSignals', ''); text('realFeatureSummary', ''); }
    try {
      const data = await request(`/${symbol}/history?period=${period}&adjust=${adjust}&limit=320`, busy.signal);
      if (token !== generation || id !== historyRequest) return;
      historyData = data; renderHistory(data, preserve);

    } catch (error) {
      if (token !== generation || id !== historyRequest) return;
      if (historyData && historyData.period !== 'day' && Date.now() - Date.parse(historyData.fetched_at) > 300000) {
        historyData = null; clearChart('realCandle'); text('realSignals', ''); text('realFeatureSummary', ''); text('realExportStatus', '');
      }
      text('realDataDetails', preserve && historyData ? `当前保留行情截至 ${historyData.data_as_of || '—'} 的数据，请稍后刷新。` : '当前暂无可用行情，请稍后刷新。');
      status('realChartStatus', preserve && historyData ? '行情暂未更新，当前保留上次行情，请核对日期后使用。' : '行情暂未加载，请稍后点击“刷新行情”重试。', true);
    }
  }

  async function loadQuote(token) {
    try {
      const data = await request(`/${current}/quote`, busy.signal);
      if (token !== generation) return;
      const suffix = data.code.startsWith('6') ? '.SS' : /^(4|8|92)/.test(data.code) ? '.BJ' : '.SZ';
      latestQuote = {...data, symbol:data.symbol || data.code+suffix, name_zh:data.name, market:'CN', market_name:'A股', currency:'CNY',
        turnover:data.amount, history:historyData?.items.map(b=>b.close)||[], updated_at:data.data_as_of, data_status:'real', data_source:data.source};
      if (typeof window.updateEmbeddedQuote === 'function') window.updateEmbeddedQuote(latestQuote);
      if (typeof window.recordRecent === 'function') window.recordRecent(latestQuote);
      status('realQuoteStatus', `${provenance(data)} · ${data.note || ''}`);
    } catch (error) {
      if (token === generation) status('realQuoteStatus', '最新报价暂未更新，请稍后点击“刷新行情”重试。', true);
    }
  }

  async function loadSnapshot(token, attempt) {
    try {
      const data = await request(`/${current}/flow-snapshot`, busy.signal);
      if (token !== generation || attempt !== flowAttempt) return;
      if (!Number.isFinite(data.net)) throw Error('缺少净流入');
      text('realFlowSnapshot', `${data.name} · 新浪资金净流入 ${amount(data.net)}元 · 抓取于 ${data.fetched_at.slice(0,16).replace('T',' ')}（与日线主力口径不同）`);
    } catch {
      if (token === generation && attempt === flowAttempt) text('realFlowSnapshot', '');
    }
  }

  async function loadFund(token, retry = true) {
    const attempt = ++flowAttempt;
    void loadSnapshot(token, attempt);
    status('realFlowStatus', '正在加载资金流向…');
    try {
      const data = await request(`/${current}/fund-flow`, busy.signal);
      if (token !== generation || attempt !== flowAttempt) return;
      const items = data.items.filter(row => Number.isFinite(row.main));
      if (!items.length) throw Error('暂无有效资金数据');
      chart('realFlow').setOption({...common, grid: {left: 60, right: 20, top: 45, bottom: 45},
        xAxis: {...axis, type: 'category', data: items.map(b => b.time)},
        yAxis: {...axis, type: 'value', name: '净流入 / 万元'},
        dataZoom: [{type: 'inside', start: 50, end: 100}],
        series: [{name: '主力净流入', type: 'bar', data: items.map(b => ({value: b.main == null ? null : b.main / 1e4, itemStyle: {color: b.main >= 0 ? red : green}}))},
          ...[['超大单', 'super_large', gold], ['大单', 'large', palette.blue], ['中单', 'medium', palette.violet], ['小单', 'small', palette.emerald]]
            .filter(([, key]) => items.some(b => Number.isFinite(b[key]))).map(([name, key, color]) =>
            ({name, type: 'line', symbol: 'none', data: items.map(b => b[key] == null ? null : b[key] / 1e4), lineStyle: {color, width: 1}, itemStyle: {color}}))]}, true);
      text('realFlowLatest', `${items.at(-1).time} · ${data.fallback ? '同花顺大单' : '主力'}净流入 ${amount(items.at(-1).main)}元`);
      status('realFlowStatus', `${provenance(data)} · ${data.note}`);
    } catch (error) {
      if (token !== generation || attempt !== flowAttempt) return;
      clearChart('realFlow'); text('realFlowLatest', '');
      status('realFlowStatus', '日资金明细暂不可用，可点击“刷新行情”重试。', true);
      if (retry && (!error.status || error.status === 429 || error.status >= 500) && error.name !== 'AbortError' && typeof setTimeout === 'function') {
        const delay = Math.min(40, Math.max(1, Number(error.retryAfter) || 5));
        status('realFlowStatus', `日资金源连接中断，${delay} 秒后自动重试。`);
        setTimeout(() => {
          if (token === generation && attempt === flowAttempt) loadFund(token, false);
        }, delay * 1000 + 200);
      }
    }
  }

  async function loadComparison(token) {
    const id = ++compareRequest, board = el('realBoard').value;
    clearChart('realCompare');
    status('realCompareStatus', '正在按共同交易日对齐个股、沪深300及所选行业…');
    try {
      const data = await request(`/${current}/comparison?board=${encodeURIComponent(board)}&limit=320`, busy.signal);
      if (token !== generation || id !== compareRequest) return;
      let warning = '';
      if (board && !data.series.some(series => series.key === 'sector')) {
        const select = el('realBoard');
        const name = select.selectedOptions?.[0]?.textContent || board;
        warning = `“${name}”行业指数暂不可用，仅显示个股与沪深300。 `;
      }
      chart('realCompare').setOption({...common, grid: {left: 58, right: 20, top: 45, bottom: 45},
        xAxis: {...axis, type: 'category', data: data.dates}, yAxis: {...axis, type: 'value', name: '累计涨跌 / %'},
        dataZoom: [{type: 'inside'}],
        series: data.series.map((s, i) => ({name: s.name, type: 'line', symbol: 'none', data: s.items,
          lineStyle: {width: 1.8, color: [palette.emerald, palette.blue, palette.violet][i]}, itemStyle: {color: [palette.emerald, palette.blue, palette.violet][i]}, areaStyle: i === 0 && window.StockLensTheme ? {color: window.StockLensTheme.areaGradient(palette.emerald)} : undefined}))}, true);
      status('realCompareStatus', warning + `${provenance(data)} · 对比：${data.series.map(series => series.name).join(' / ')} · ${data.note}`, !!warning);
    } catch (error) {
      if (token === generation && id === compareRequest) status('realCompareStatus', '相对表现暂未更新，请稍后点击“刷新行情”重试。', true);
    }
  }

  async function loadBoards() {
    try {
      const data = await request('/boards');
      for (const board of data.items.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))) {
        if (Array.from(el('realBoard').options).some(option => option.value === board.code)) continue;
        const option = document.createElement('option'); option.value = board.code; option.textContent = board.name;
        el('realBoard').append(option);
      }
      el('realBoard').disabled = false;
    } catch (error) { el('realBoard').options[0].textContent = '行业列表不可用（可刷新重试）'; }
  }

  async function matchIndustry(token) {
    const selection = boardSelection;
    status('realIndustryStatus', '正在匹配所属行业…');
    try {
      const data = await request(`/${current}/industry`, busy.signal);
      if (token !== generation || selection !== boardSelection) return false;
      if (data.matched && data.board) {
        const select = el('realBoard');
        if (!Array.from(select.options).some(option => option.value === data.board)) {
          const option = document.createElement('option');
          option.value = data.board; option.textContent = data.name; select.append(option);
        }
        select.value = data.board; select.disabled = false;
        status('realIndustryStatus', `所属行业：${data.name} · 已自动选择 · ${data.source}${data.stale ? ' · 上次更新的分类' : ''}`);
      } else {
        status('realIndustryStatus', '暂无明确行业归属，当前仅对比沪深300；可手动选择行业。');
      }
    } catch {
      if (token !== generation || selection !== boardSelection) return false;
      status('realIndustryStatus', '所属行业暂未匹配，当前仅对比沪深300；可手动选择行业。');
    }
    return token === generation && selection === boardSelection;
  }

  function validCode(symbol) {
    return /^(?:SH|SZ|BJ)?(?:6\d{5}|00\d{4}|30\d{4}|[48]\d{5}|92\d{4})(?:\.(?:SS|SH|SZ|BJ))?$/i.test(symbol);
  }

  function showEmbeddedCharts() {
    root.classList.remove('hidden');
    const legacy = el(document.body?.dataset.page === 'overview' ? 'legacyInlineChart' : 'legacyDetailChart');
    legacy?.classList.add('hidden');
    for (const c of charts.values()) c.resize();
  }

  let newsRequest = 0, displayedReport = null;
  async function loadNews(token) {
    const symbol = current, id = ++newsRequest, signal = busy.signal;
    const active = () => token === generation && id === newsRequest && !signal.aborted;
    const panel = el('fusionDays');
    if (displayedReport?.symbol !== symbol) {
      displayedReport = null;
      window.FusionLab?.reset();
      window.ForecastView?.reset();
      panel.replaceChildren();
      text('fusionSummary','正在匹配资讯与已收盘日线…');
    }
    let revision = 0;
    async function forecast(version) {
      if (!window.ForecastView) return;
      try {
        const data = await request('/'+symbol+'/forecast',signal);
        if (active() && revision === version) window.ForecastView.show(data);
      } catch {
        if (active() && revision === version) window.ForecastView.unavailable();
      }
    }
    async function analyze() {
      const version = ++revision;
      void forecast(version);
      try {
        const data = await request('/'+symbol+'/report',signal);
        if (!active() || version !== revision) return;
        const previous = displayedReport;
        const rowRevisions = data.rows.map(row => row.revision).join(',');
        const summary = data.summary + (data.stale ? ` · 行情源暂不可用，使用截至 ${data.data_as_of || '未知日期'} 的缓存` : '');
        text('fusionSummary',summary);
        displayedReport = {symbol, rowRevisions, summary};
        if (previous && rowRevisions === previous.rowRevisions) return;
        window.FusionLab?.render(data.rows, symbol, base);
        panel.replaceChildren();
        for (const row of data.rows) {
          const group = document.createElement('details');
          const heading = document.createElement('summary');
          heading.style.cursor = 'pointer';
          heading.textContent = `${row.day}　情绪 ${row.sentiment}　涨跌 ${row.change}%　距 MA5 ${row.gap == null ? '—' : row.gap+'%'}　· ${row.events.length} 条`;
          group.append(heading);
          for (const event of row.events) {
            const link = document.createElement('a');
            if (/^https?:\/\//i.test(event.url)) link.href = event.url;
            link.target = '_blank'; link.rel = 'noopener noreferrer';
            link.style.cssText = 'display:block;font-size:13px;padding:4px 12px;color:inherit';
            link.textContent = `${event.published} · ${event.title}　${event.score > 0 ? '+' : ''}${event.score} 分 · ${event.hits.join('、') || '无命中'}`;
            group.append(link);
          }
          panel.append(group);
        }
      } catch {
        if (!active() || version !== revision) return;
        text('fusionSummary', displayedReport
          ? displayedReport.summary + ' · 更新失败，保留上次研判。'
          : '研判暂不可用，请稍后刷新行情。');
      }
    }
    void analyze();
    const list = el('stockNewsItems');
    const labels = {eastmoney_news:'新闻',eastmoney_research:'研报',eastmoney_notice:'公告',cninfo_notice:'公告'};
    const show = items => {
      if (!active()) return;
      list.replaceChildren();
      for (const item of items) {
        if (!/^https?:\/\//i.test(item.url)) continue;
        const link = document.createElement('a');
        link.href = item.url; link.target = '_blank'; link.rel = 'noopener noreferrer';
        const date = (item.published_at || '时间未提供').replace(/ 00:00(?::00)?$/, '');
        link.textContent = `【${labels[item.source] || '公告'}】${item.title}${item.report_date ? ' · 研报日期 ' + item.report_date : ''} · 平台发布 ${date}`;
        list.append(link);
      }
    };
    const report = (message, error=false) => {
      if (active()) status('stockNewsStatus', message, error);
    };
    const read = async (path, options={}) => {
      const response = await fetch(base + path, {...options, signal:AbortSignal.any([signal, AbortSignal.timeout(15000)])});
      const data = await response.json();
      if (!response.ok && !(path === '/intel/detail' && Array.isArray(data.items))) throw Error('资讯服务暂不可用');
      return response.ok ? data : {...data, statusCode:response.status};
    };
    el('stockNewsLink').href = './news.html?query=' + symbol;
    list.replaceChildren();
    report('正在读取公告、新闻和研报…');
    let stored = [];
    try {
      const initial = await read('/intel/detail', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({query:symbol})});
      if (!active()) return;
      stored = initial.items || [];
      show(stored);
      let job = initial.job;
      if (!job) {
        if (initial.error) {
          const reason = initial.statusCode === 429 ? '资讯更新繁忙' : '暂时无法更新资讯';
          const fallback = stored.length ? '当前显示上次获取的资讯。' : '请稍后刷新。';
          return report(reason + '，' + fallback, true);
        }
        throw Error('未提交');
      }
      if (job.cached) return report('近 15 分钟已更新 · 点击标题查看原文');
      report('正在更新公告、新闻和研报…');
      for (let i=0; i<60 && ['queued','running'].includes(job.state); i++) {
        await new Promise(resolve => setTimeout(resolve, Math.min(1000+i*500,5000)));
        if (!active()) return;
        job = await read('/intel/jobs/' + job.job_id);
      }
      if (!active()) return;
      if (job.state === 'failed') throw Error('更新失败');
      if (job.state !== 'succeeded') return report('资讯仍在更新，请稍后刷新。');
      void analyze();
      const result = await read('/intel/detail?query=' + symbol);
      if (!active()) return;
      if (!result.items.length) return report('暂无相关资讯，请稍后刷新。');
      show(result.items);
      const partial = job.result.source_errors?.length || job.result.content_errors?.length;
      const persistence = job.persistence_warning ? ' · 本次更新暂未保存' : '';
      report(`共 ${result.items.length} 条资讯${partial ? ' · 部分来源或正文未获取' : ''}${persistence} · 点击标题查看原文`);
    } catch {
      if (!active()) return;
      if (stored.length) return report('更新暂未完成，当前显示上次获取的资讯。',true);
      try {
        const data = await request('/'+symbol+'/notices',signal);
        show(data.items);
        report(data.items.length ? '部分来源暂不可用，当前仅显示公告。' : '暂无相关资讯。',true);
      } catch { report('资讯暂未加载，请稍后刷新。',true); }
    }
  }

  function close() {
    window.FusionLab?.reset();
    displayedReport = null;
    generation++;
    busy?.abort(); clearInterval(quoteTimer); auto = false;
    el('realAuto').checked = false;
    root.classList.add('hidden');
    const legacy = el(document.body?.dataset.page === 'overview' ? 'legacyInlineChart' : 'legacyDetailChart');
    legacy?.classList.remove('hidden');
    current = ''; latestQuote = null; historyData = null; loading = false;
    for (const c of charts.values()) c.clear();
  }

  async function open(symbol, options = {}) {
    if (!validCode(symbol)) throw Error('请输入有效的六位沪深京 A 股代码');
    const code = symbol.match(/\d{6}/)[0];
    showEmbeddedCharts();
    if (code === current && options.reuseLoaded && (loading || historyData)) return;
    current = code;
    busy?.abort(); busy = new AbortController();
    const token = ++generation;
    boardSelection++;
    el('realBoard').value = '';
    loading = true; historyData = null; latestQuote = null;
    for (const c of charts.values()) c.clear();
    text('realFlowLatest', '');
    text('realFlowSnapshot', '');
    text('realQuoteStatus', '正在读取最新报价…'); text('realFeatureSummary', '');
    status('realCompareStatus', '正在匹配股票所属行业…');
    void loadNews(token);
    await Promise.allSettled([loadQuote(token), loadHistory(token), loadFund(token),
      matchIndustry(token).then(matched => { if (matched) return loadComparison(token); })]);
    if (token === generation) loading = false;
  }

  async function refresh(event) {
    if (!current || el('realRefresh').disabled) return;
    const token = generation;
    if (event) void loadNews(token);
    el('realRefresh').disabled = true;
    try { await Promise.allSettled([loadQuote(token), loadHistory(token, true), loadFund(token), loadComparison(token)]); }
    finally { el('realRefresh').disabled = false; }
  }

  el('realPeriod').addEventListener('change', () => loadHistory(generation));
  el('realAdjust').addEventListener('change', () => loadHistory(generation));
  for (const id of ['realMA', 'realBOLL', 'realOscillator']) el(id).addEventListener('change', () => { if (historyData) renderHistory(historyData, true); });
  el('realBoard').addEventListener('change', () => {
    boardSelection++;
    status('realIndustryStatus', el('realBoard').value ? '当前为手动选择的行业对比。' : '当前仅对比沪深300。');
    if (current) return loadComparison(generation);
  });
  el('realRefresh').addEventListener('click', refresh);
  el('realAuto').addEventListener('change', () => {
    auto = el('realAuto').checked; clearInterval(quoteTimer);
    if (auto) quoteTimer = setInterval(() => { if (!document.hidden) refresh(); }, 30000);
  });
  el('realFullscreen').addEventListener('click', async () => {
    try { if (document.fullscreenElement) await document.exitFullscreen(); else await el('realChartPanel').requestFullscreen(); }
    catch { status('realChartStatus', '浏览器暂不支持全屏，可使用图表缩放和图片导出'); }
  });
  el('realCSV').addEventListener('click', () => {
    if (!historyData) return;
    const keys = ['time', 'open', 'close', 'high', 'low', 'volume', 'amount', 'ma5', 'ma10', 'ma20', 'ma60', 'boll_upper', 'boll_mid', 'boll_lower', 'dif', 'dea', 'macd', 'rsi14', 'volume_ratio20'];
    const rows = [keys.join(','), ...historyData.items.map(b => keys.map(k => b[k] ?? '').join(','))];
    const blob = new Blob(['\ufeff' + rows.join('\r\n')], {type: 'text/csv;charset=utf-8;'});
    const url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = `${current}_${historyData.period}_${historyData.adjust}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  new ResizeObserver(() => { for (const c of charts.values()) c.resize(); }).observe(root);
  document.addEventListener('fullscreenchange', () => { for (const c of charts.values()) c.resize(); });
  window.addEventListener('pagehide', () => { clearInterval(quoteTimer); busy?.abort(); });
  window.addEventListener('pageshow', event => { if (event.persisted && current) { busy = new AbortController(); if (auto) quoteTimer = setInterval(() => { if (!document.hidden) refresh(); }, 30000); refresh(); } });
  window.StockLensMarket = {open, close, validCode, candleOption, get latestQuote(){return latestQuote}};
  loadBoards();
})();
