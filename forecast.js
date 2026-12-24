/* The forecast always uses the latest closed bar. Only the event study follows the date selector. */
(() => {
  const panel = document.getElementById('forecastContent');
  if (!panel) return;
  let selectedDay, result, failed;
  const node = (tag, text = '', cls = '') => {
    const item = document.createElement(tag);
    item.className = cls;
    item.textContent = text;
    return item;
  };
  const percent = value => value.toFixed(1) + '%';
  const signed = value => (value > 0 ? '+' : '') + value.toFixed(2);
  function metric(label, value, cls = '') {
    const box = node('div', '', 'fc-value');
    box.append(node('span', label), node('strong', value, cls));
    return box;
  }

  function selectDay(day) {
    selectedDay = day;
    const host = document.getElementById('eventEffect');
    if (!host) return;
    host.replaceChildren();
    const study = result?.studies?.[day];
    const title = node('h4', '事件影响估计');
    host.append(title);
    if (!study || study.reason) {
      const note = result || failed ? '该交易日缺少可用对照。' : '正在匹配历史交易日…';
      host.append(node('p', study?.reason || note));
      return;
    }
    const caption = study.delayed ? '含盘中消息，观察下一交易日的延续效应' : '观察消息发布后的首个交易日';
    const metrics = node('div', '', 'fc-metrics');
    metrics.append(metric('实际超额收益', signed(study.observed) + '%'),
      metric('相似日平均超额收益', signed(study.expected) + '%'),
      metric('估计影响', signed(study.effect) + ' 个百分点', 'fc-highlight'));
    const details = node('details');
    details.append(node('summary', `对照方法与 ${study.count} 个相似交易日`),
      node('p', '个股涨跌幅减去同期沪深 300 涨跌幅，得到超额收益。从此前 180 个交易日内按事前涨跌、均线偏离、动量、量比及波动率匹配未记录事件的日期，以相似日均值估计无事件时的表现。'),
      node('p', '估计依赖可比交易日和资讯覆盖，未观测因素可能影响结果。多条消息合并评估，无法单独归因。'),
      node('p', study.controls.map(item => item.day + '　' + signed(item.excess) + '%').join('　 /　 ')));
    host.append(node('p', `${caption} · ${study.day} · 共 ${study.events} 条记录（含补充公告）`), metrics);
    host.append(node('p', `对照日超额收益范围 ${signed(study.control_low)}% 至 ${signed(study.control_high)}%。结果是基于可比条件的估计，其他同期事件也可能影响涨跌。`));
    if (study.concurrent) host.append(node('p', '观察日另有资讯，估计可能受到其他事件影响。'));
    host.append(details);
  }

  function backtest(data) {
    const box = node('div', '', 'fc-test');
    box.append(node('h4', '历史回测'));
    if (!data) {
      box.append(node('p', '暂无满足训练条件且已有次日结果的预测记录。'));
      return box;
    }
    box.append(node('p', `${data.start} 至 ${data.end} · 命中 ${data.hits} / ${data.count} 次 · 其中 ${data.text_count} 次有近期资讯`));
    const scores = [['融合模型（全样本）', data.accuracy], ['仅用量价', data.price_accuracy], ['历史多数方向', data.majority_accuracy]];
    for (const [label, value] of scores) {
      const line = node('div', '', 'fc-score');
      const rail = node('div', '', 'fc-rail');
      const bar = node('div');
      bar.style.width = value + '%';
      rail.append(bar);
      line.append(node('span', label), rail, node('strong', percent(value)));
      box.append(line);
    }
    const diff = data.accuracy - data.price_accuracy;
    const comparison = Math.abs(diff) < 0.01 ? '与纯量价模型持平' :
      `比纯量价模型${diff > 0 ? '高' : '低'} ${Math.abs(diff).toFixed(1)} 个百分点`;
    box.append(node('p', `融合模型方向准确率${comparison}。概率误差（Brier 分数）${data.brier.toFixed(4)}，越低越好。`));
    if (Number.isFinite(data.directional_accuracy)) {
      box.append(node('p', `提高方向门槛后，明确方向样本准确率 ${percent(data.directional_accuracy)}，覆盖 ${percent(data.directional_coverage)}（${data.directional_count}/${data.count} 次）。接近 50% 的预测标记为“暂不判断”，不会计入该准确率。`));
    }
    const details = node('details');
    const scroll = node('div', '', 'fc-scroll');
    const table = node('table');
    const headings = node('tr');
    for (const label of ['预测基准日','验证日','上涨概率','预测方向','实际涨跌','结果']) headings.append(node('th', label));
    const head = node('thead');
    head.append(headings);
    const body = node('tbody');
    for (const r of data.records) {
      const tr = node('tr');
      const direction = r.direction_decisive ? (r.predicted_up ? '上涨' : '未上涨') : '暂不判断';
      const outcome = r.direction_decisive ? (r.direction_correct ? '命中' : '未命中') : '未计入';
      const values = [r.as_of, r.target, r.probability.toFixed(2)+'%', direction,
                      signed(r.change)+'%', outcome];
      for (const value of values) tr.append(node('td', value));
      body.append(tr);
    }
    table.append(head, body);
    scroll.append(table);
    details.append(node('summary', '逐日回测明细'), scroll);
    box.append(details);
    return box;
  }

  function show(data) {
    result = data;
    failed = false;
    panel.replaceChildren();
    const grid = node('div', '', 'fc-grid');
    const prediction = node('div', '', 'fc-prediction');
    prediction.append(node('h4', '下一交易日方向'), node('p', `基准日 ${data.as_of || '暂无'} · ${data.source}${data.stale ? ' · 上次更新' : ''}`));
    if (data.probability == null) {
      prediction.append(node('p', data.reason));
    } else {
      const odds = node('div', '', 'fc-odds');
      odds.append(metric('上涨概率', percent(data.probability), 'fc-up'),
                  metric('持平或下跌概率', percent(100-data.probability), 'fc-down'));
      const track = node('div', '', 'fc-rail');
      const rise = node('div');
      rise.style.width = data.probability + '%';
      track.append(rise);
      const directionText = data.direction === 'uncertain'
        ? `当前方向信号较弱（距 50% 不足 ${data.decision_margin} 个百分点），暂不判断。`
        : `模型方向为${data.direction === 'up' ? '上涨' : '持平或下跌'}。`;
      prediction.append(odds, track, node('p', directionText), node('p', data.recent_titles
        ? `近 5 个交易日纳入 ${data.recent_titles} 条资讯标题。`
        : '近 5 个交易日没有符合预测条件的个股标题，本次仅用量价数据。'));
    }
    prediction.append(node('p', `训练样本 ${data.trained} 个 · 有资讯的交易日 ${data.text_days} 天`));
    if (Number.isFinite(data.fusion_weight)) prediction.append(node('p',
      `本次预测权重 · 融合模型 ${percent(100*data.fusion_weight)} · 量价模型 ${percent(100*(1-data.fusion_weight))}`));
    if (data.partial) prediction.append(node('p', '历史公告获取不完整，已使用可用记录。'));
    grid.append(prediction, backtest(data.backtest));
    const method = node('details');
    method.append(node('summary', '模型、数据范围与回测规则'),
      node('p', '根据此前最多 60 个有近期资讯且结果已知的样本，比较两个模型的概率平方误差，误差较小的模型权重较高。近 5 个交易日没有资讯时仅用量价模型。回测采用相同规则。'),
      node('p', '在线逻辑回归使用最近最多 320 根已收盘日线。输入包括日涨跌、5 日动量、距 MA5 的偏离、20 日量比，以及当日和近 5 日的标题数量与情绪。新闻标题需明确提及公司简称或代码。仅在正文提及个股的报道可供综合研判参考，不参与标题预测。另纳入个股研报和公告，并补充最多 150 条历史公告。'),
      node('p', '以收盘为界，盘后或时间不明的消息顺延。每次只使用当时及此前的特征，观察到次日结果后再更新模型。至少 80 个训练样本、5 个资讯日且两类结果均出现后开始评估，展示最近最多 120 次样本外预测。'),
      node('p', '全样本方向准确率以 50% 为分类边界，并与同样本的纯量价模型、此前较常见的方向对比。另将距 50% 至少 7.5 个百分点作为明确方向，单独报告该子集准确率和覆盖率。采用不复权行情，优先使用行情源涨跌幅。历史回测按现有资料的发布时间重建，可能受资料缺漏、修订和除权影响。'));
    panel.append(grid, method);
    selectDay(selectedDay);
  }
  function reset() {
    result = selectedDay = null;
    failed = false;
    panel.replaceChildren(node('p', '正在计算次日概率和历史回测…'));
  }
  function unavailable() {
    failed = true;
    if (!result) panel.replaceChildren(node('p', '暂时无法完成预测，请稍后刷新行情。'));
    else if (!panel.querySelector('.fc-warning')) panel.append(node('p','更新失败，当前显示上次计算结果。','fc-warning'));
    selectDay(selectedDay);
  }
  window.ForecastView = {show, selectDay, reset, unavailable};
})();
