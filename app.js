const localHost = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
const API = (window.STOCKLENS_CONFIG?.apiBaseUrl || (localHost ? 'http://127.0.0.1:8000/api' : '')).replace(/\/+$/, '');
const DEFAULT_WATCH = ['NVDA','AAPL','MSFT','TSLA','00700.HK','600519.SS'];
let quoteErrors = {}, storedQuoteLoad = 0;
const $ = s => document.querySelector(s);
const escapeHTML = value => String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const percent=n=>n==null?'暂无报价':`${n>=0?'+':''}${Number(n).toFixed(2)}%`;
const tone = n => Number(n) >= 0 ? 'positive' : 'negative';
const readList = (key, fallback) => { try { let value=JSON.parse(localStorage.getItem(key));if(Array.isArray(value)){if(['pulse-watchlist','pulse-recent'].includes(key))value=[...new Set(value.filter(s=>typeof s==='string').map(s=>s==='0700.HK'?'00700.HK':s))];if(key==='pulse-trades')value=value.map(t=>({...t,symbol:t.symbol==='0700.HK'?'00700.HK':t.symbol}))}return value && (Array.isArray(fallback)?Array.isArray(value):typeof value==='object'&&!Array.isArray(value))?value:fallback; } catch { return fallback; } };
window.StockLensDefaults={watchlist:DEFAULT_WATCH};
let watchSymbols=readList('pulse-watchlist',DEFAULT_WATCH), recentSymbols=readList('pulse-recent',[]), quoteCache={}, currentSymbol='';
const money=(n,s='USD')=>n==null?'暂无数据':new Intl.NumberFormat('en-US',{style:'currency',currency:s,maximumFractionDigits:2}).format(Number(n));
const saveState=()=>{localStorage.setItem('pulse-watchlist',JSON.stringify(watchSymbols));localStorage.setItem('pulse-recent',JSON.stringify(recentSymbols));};
function notify(msg){const el=$('#toast');if(!el)return;el.textContent=msg;el.classList.add('show');setTimeout(()=>el.classList.remove('show'),2500)}
async function api(path,options={}){if(!API)throw new Error('服务暂不可用，请稍后重试。');const r=await fetch(`${API}${path}`,{...options,signal:AbortSignal.timeout(path.startsWith('/v2/')?45000:20000)});const data=await r.json();if(!r.ok)throw Object.assign(new Error(data.error?.message||`API ${r.status}`),{status:r.status,code:data.error?.code});return data}
function spark(values,up){if(!values||values.length<2)return '<span class="data-note">暂无走势</span>';const a=values;const min=Math.min(...a),span=Math.max(...a)-min||1;return `<svg class="spark" viewBox="0 0 57 23" preserveAspectRatio="none"><polyline stroke="${up?'#34d399':'#fb7185'}" points="${a.map((v,i)=>`${i*57/(a.length-1)},${22-(v-min)/span*19}`).join(' ')}"/></svg>`}
function quoteLabel(s){if(s.market_status==='no_quote')return '暂无成交';if(s.market_status==='suspended')return '停牌';const label=s.mock?'演示':s.stale?`缓存 · ${s.updated_at||s.data_as_of||'时间未知'}`:'公开行情';return escapeHTML(label)}
function renderTickers(items){$('#tickerStrip').innerHTML=items.slice(0,5).map(s=>`<div class="ticker"><span class="ticker-symbol">${s.symbol}</span><span class="ticker-name">${s.market_name} · ${s.name_zh} · ${quoteLabel(s)}</span><span class="ticker-price">${money(s.price,s.currency)}</span><span class="ticker-change ${tone(s.change_percent)}">${percent(s.change_percent)}</span></div>`).join('')}
function renderIndices(indices){$('#indexGrid').innerHTML=indices.map(i=>`<article class="index-card"><div><span>${i.name}</span><small>${i.market} · ${quoteLabel(i)}指数</small></div><strong>${Number(i.price).toLocaleString('en-US',{minimumFractionDigits:2})}</strong><b class="${tone(i.change_percent)}">${i.change_percent>=0?'+':''}${i.change_percent.toFixed(2)}%</b></article>`).join('')}
function renderWatch(items=Object.values(quoteCache)) {
  let available = 0;
  const cards = watchSymbols.map(symbol => {
    const quote = quoteCache[symbol] || items.find(item => item.symbol === symbol);
    if (quote && (quote.price != null || quote.market_status === 'suspended')) { available++; return cardMarkup(quote); }
    return `<article class="stock-card unavailable-quote" data-symbol="${escapeHTML(symbol)}"><div class="card-top"><div class="card-identity"><div class="card-symbol">${escapeHTML(symbol)}</div><div class="card-name">报价暂不可用 · 自选记录仍保留</div></div><button class="card-star is-watched" data-toggle-watch="${escapeHTML(symbol)}" title="移出自选" aria-label="移出自选 ${escapeHTML(symbol)}">★</button></div><p class="data-note">${escapeHTML(quoteErrors[symbol] || '正在等待报价；也可点击重试。')}</p><button class="outline-button" data-retry-quote="${escapeHTML(symbol)}">重试报价</button></article>`;
  });
  $('#watchCount').textContent = watchSymbols.length;
  $('#watchPageCount').textContent = `${watchSymbols.length} 只股票 · ${available} 只已有报价 · ${watchSymbols.length-available} 只待获取`;
  const grid = $('#stockGrid');
  if (grid) grid.innerHTML = cards.length ? cards.join('') : '<div class="loading-card">自选列表为空。去股票探索搜索并收藏股票。</div>';
}
function cardMarkup(s){return `<article class="stock-card" data-symbol="${s.symbol}"><div class="card-top"><span class="company-mark">${s.symbol.slice(0,2)}</span><div class="card-identity"><div class="card-symbol">${s.symbol}</div><div class="card-name">${s.name_zh} · ${s.market_name} · ${s.exchange} · ${quoteLabel(s)}</div></div><button class="card-star is-watched" data-toggle-watch="${s.symbol}" title="移出自选">★</button></div><div class="card-price">${money(s.price??s.reference_price,s.currency)}</div><div class="card-bottom"><span class="card-change ${tone(s.change_percent)}">${percent(s.change_percent)}</span>${spark(s.history,s.change_percent>=0)}</div></article>`}
function renderRecent(){const list=$('#recentList');if(!list)return;const items=recentSymbols.map(s=>quoteCache[s]).filter(Boolean);list.innerHTML=items.length?items.map(s=>`<button class="recent-item" data-open-symbol="${s.symbol}"><span class="recent-mark">${s.symbol.slice(0,2)}</span><span class="recent-identity"><b>${s.symbol}</b><small>${s.name_zh} · ${s.market_name} · ${quoteLabel(s)}</small></span><span class="recent-price">${money(s.price,s.currency)}<small class="${tone(s.change_percent)}">${percent(s.change_percent)}</small></span><span class="recent-arrow">↗</span></button>`).join(''):'<div class="recent-empty">查看任意股票后，记录会显示在这里。</div>'}
function renderExplore(items){const rows=$('#exploreRows');if(!rows)return;$('#resultCount').textContent=`${items.length} 个结果`;rows.innerHTML=items.length?items.map(s=>`<tr><td><button class="table-stock" data-open-symbol="${s.symbol}"><b>${s.name_zh}${s.market_status==='suspended'?' · 停牌':''}</b><small>${s.symbol} · ${s.name}</small></button></td><td><span class="market-tag">${s.market_name} · ${quoteLabel(s)}</span></td><td class="mono">${money(s.price??s.reference_price,s.currency)}${s.market_status==='suspended'?'（昨收参考）':''}</td><td class="mono ${s.change_percent==null?'':tone(s.change_percent)}">${s.market_status==='suspended'?'停牌':s.market_status==='no_quote'?'暂无成交':percent(s.change_percent)}</td><td class="mono">${formatMetric(s.market_cap)}</td><td class="mono">${s.pe_ratio??'暂无数据'}</td><td><div class="stock-row-actions"><button class="outline-button view-stock-button" data-open-symbol="${s.symbol}">查看个股详情 →</button><button class="table-star ${watchSymbols.includes(s.symbol)?'is-watched':''}" data-toggle-watch="${s.symbol}" aria-pressed="${watchSymbols.includes(s.symbol)}" title="${watchSymbols.includes(s.symbol)?'移出自选':'加入自选'}">${watchSymbols.includes(s.symbol)?'★ 已加入自选':'☆ 加入自选'}</button></div></td></tr>`).join(''):'<tr><td colspan="7" class="table-empty">没有找到匹配股票，请检查代码或切换市场。</td></tr>'}
let dashboardRequest=0, exploreRequest=0, marketRequest=0, rankRequest=0, explorePage=1;
function formatMetric(value){if(value==null)return '暂无数据';if(typeof value!=='number')return value;return Math.abs(value)>=1e8?(value/1e8).toFixed(2)+'亿':Math.abs(value)>=1e4?(value/1e4).toFixed(2)+'万':value.toLocaleString('zh-CN')}
let activeRange='20日', activeDetail=null;
function renderChart(s){activeDetail=s;const caption=document.querySelector('#legacyDetailChart .chart-meta span span');if(caption)caption.textContent='/ 前复权日线'+(s.history_as_of?' · 截至 '+s.history_as_of:'')+(s.history_stale?' · 缓存':'');const full=s.history||[];if(full.length<2){$('#chart').textContent='历史行情暂不可用';return}const lengths={'5日':5,'10日':10,'20日':20,'60日':60},a=full.slice(-lengths[activeRange]),w=900,h=105,p=4,min=Math.min(...a),span=Math.max(...a)-min||1,coords=a.map((v,i)=>[p+i*(w-2*p)/Math.max(1,a.length-1),h-p-(v-min)/span*(h-2*p)]),d=coords.map(([x,y],i)=>`${i?'L':'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' '),c=s.change_percent>=0?'#34d399':'#fb7185';$('#chart').innerHTML=`<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"><defs><linearGradient id="fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${c}" stop-opacity=".24"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></linearGradient></defs>${[.25,.5,.75,1].map(y=>`<line x1="0" y1="${h*y}" x2="${w}" y2="${h*y}" stroke="rgba(158,190,229,.075)" stroke-dasharray="3 5"/>`).join('')}<path d="${d} L${w},${h} L0,${h} Z" fill="url(#fill)"/><path d="${d}" fill="none" stroke="${c}" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>`;document.querySelectorAll('.range-tabs button').forEach(b=>b.classList.toggle('selected',b.textContent.trim()===activeRange))}
function updateQuoteFields(s,inline=false){const prefix=inline?'inlineDetail':'detail';$('#'+prefix+'Name').textContent=`${[...new Set([s.name_zh,s.name].filter(Boolean))].join(' · ')}${s.market_status==='suspended'?' · 停牌':''}`;$('#'+prefix+'Symbol').textContent=`${s.symbol} · ${s.market_name} · ${s.exchange}`;$('#'+prefix+'Price').textContent=money(s.price,s.currency);const change=$('#'+prefix+'Change');change.textContent=`${s.change>=0?'+':''}${money(s.change,s.currency)} (${s.change_percent>=0?'+':''}${Number(s.change_percent).toFixed(2)}%)`;change.className=`detail-change ${tone(s.change_percent)}`;if(s.market_status==='no_quote')change.textContent='暂无成交';if(s.market_status==='suspended'){change.textContent='停牌 · 昨收参考价 '+money(s.reference_price??s.previous_close,s.currency);change.className='detail-change suspended-text'}$('#'+prefix+'Exchange').textContent=`${s.currency} · ${s.mock?'样本行情':s.data_source||s.source} · ${s.updated_at} · ${quoteLabel(s)}`;const grid=inline?'inlineStatsGrid':'statsGrid';
if(s.market==='CN'){
  const source=$('#'+prefix+'Exchange');
  if(s.financial_date)source.textContent+=` · 财报截至 ${s.financial_date} · ${s.financial_source}${s.financial_stale?'（缓存）':''}`;
  else if(s.financial_warning)source.textContent+=' · '+s.financial_warning;
}
$('#'+grid).innerHTML=[['今开',money(s.open,s.currency)],['最高',money(s.high,s.currency)],['最低',money(s.low,s.currency)],[s.market==='CN'?'成交量（股）':'成交量',formatMetric(s.volume)],['成交额',formatMetric(s.turnover??s.amount)],['市值',s.market_cap==null?'暂无数据':`${s.currency} ${formatMetric(s.market_cap)}`],['PE',s.pe_ratio??'暂无数据'],['PB',s.pb_ratio??'暂无数据'],...(s.market==='CN'?[['基本 EPS',s.eps==null?'暂无数据':Number(s.eps).toLocaleString('zh-CN',{maximumFractionDigits:4})+' 元'],['加权 ROE',s.roe==null?'暂无数据':Number(s.roe).toFixed(2)+'%'],['营收同比',s.revenue_growth==null?'暂无数据':Number(s.revenue_growth).toFixed(2)+'%']]:[['EPS',s.eps==null?'暂无数据':money(s.eps,s.currency)],['ROE',s.roe==null?'暂无数据':Number(s.roe).toFixed(2)+'%']])].map(([k,v])=>`<div class="stat"><label>${k}</label><b>${v}</b></div>`).join('');if(s.market==='CN'){
  const values=$('#'+grid).querySelectorAll?.('.stat b');
  if(values?.[3]&&Number.isFinite(s.volume))values[3].title=s.volume.toLocaleString('zh-CN')+' 股';
  const total=s.turnover??s.amount;
  if(values?.[4]&&Number.isFinite(total))values[4].title=total.toLocaleString('zh-CN',{maximumFractionDigits:2})+' 元';
}
const watch=$('#'+prefix+'WatchToggle');watch.dataset.toggleWatch=s.symbol;watch.textContent=watchSymbols.includes(s.symbol)?'★ 已加入自选':'☆ 加入自选';syncWatchButtons()}
function updateEmbeddedQuote(s){updateQuoteFields(s,document.body.dataset.page==='overview')}
window.updateEmbeddedQuote=updateEmbeddedQuote;
function activateStockCharts(s){if(!window.StockLensMarket)return;if(s.market==='CN'&&!s.mock){window.StockLensMarket.open(s.symbol).catch(()=>notify('图表暂未加载，请稍后重试'))}else window.StockLensMarket.close()}
function showDetail(s){currentSymbol=s.symbol;$('#emptyDetail').classList.add('hidden');$('#detailBody').classList.remove('hidden');updateQuoteFields(s);const badge=$('#detailDataBadge');if(badge)badge.textContent=s.mock?'样本行情':s.market_name+'公开行情';if(s.market!=='CN'||s.mock||!window.StockLensMarket)renderChart(s);activateStockCharts(s)}
function recordRecent(s){quoteCache[s.symbol]=s;recentSymbols=[s.symbol,...recentSymbols.filter(x=>x!==s.symbol)].slice(0,8);saveState();renderRecent();renderWatch()}
async function loadDetail(symbol){try{const origin=document.body.dataset.page||'explore',request=origin==='overview'?++dashboardRequest:null,code=symbol.trim().toUpperCase();if(origin!=='detail'){const result=await api(`/v2/stocks/search?q=${encodeURIComponent(code)}&market=ALL`);if(request!==null&&request!==dashboardRequest)return;const exact=result.items.filter(x=>[x.symbol,x.name,x.name_zh].some(value=>String(value||'').toUpperCase()===code));if(!exact.length&&result.items.length>1){notify('匹配到多只股票，请输入完整公司名称或股票代码');return}const s=exact[0]||result.items[0];if(!s){notify(`没有找到 ${symbol}，请确认代码和市场`);return}const from=origin;if(from==='overview'){sessionStorage.setItem('pulse-overview-return',JSON.stringify({scrollY:window.scrollY||0,market:$('#marketSelect')?.value||'CN'}));sessionStorage.removeItem('pulse-overview-symbol')}else{sessionStorage.setItem('pulse-explore-filters',JSON.stringify({q:$('#symbolInput')?.value||'',market:$('#exploreMarket')?.value||'CN',sort:$('#sortBy')?.value||'symbol',page:explorePage||1}))}location.href=`./stock.html?symbol=${encodeURIComponent(s.symbol)}&from=${encodeURIComponent(from)}`;return}const s=await api(`/v2/stocks/${encodeURIComponent(code)}`);if(request!==null&&request!==dashboardRequest)return;recordRecent(s);showDetail(s)}catch(e){if(e.status===404){$('#detailName').textContent='未找到该股票';$('#detailBody').classList.add('hidden');$('#emptyDetail').classList.remove('hidden');return}notify('行情加载失败，请稍后刷新页面。')}}
async function loadDashboardDetail(symbol){return loadDetail(symbol)}
let marketLoadError='';
async function loadMarket(market='ALL'){marketLoadError='';const request=++marketRequest;try{const d=await api(`/v2/markets/${market}/overview`);if(request!==marketRequest)return false;quoteCache={...quoteCache,...Object.fromEntries(d.items.map(s=>[s.symbol,s]))};renderIndices(d.indices);renderTickers(d.items);const count=d.breadth.up+d.breadth.down+d.breadth.flat;$('#breadthRow').textContent='';$('#breadthRow').hidden=true;if(d.scope==='all_ashares'){const total=Math.max(1,d.total),parts=[['上涨',d.breadth.up,'positive'],['下跌',d.breadth.down,'negative'],['平盘',d.breadth.flat,'neutral']];$('#industryRows').parentElement.querySelector('h2').textContent='全市场涨跌分布';$('#breadthRow').hidden=false;$('#breadthRow').textContent=`${d.stale?'缓存 · ':''}${d.fetched_at?.slice(0,16).replace('T',' ')||''} · 有效报价 ${d.total} / ${d.universe_total}`;$('#industryRows').innerHTML=!d.total?'<div class="recent-empty">暂无有效成交报价，暂不统计涨跌分布。</div>':parts.map(([name,count,color])=>`<div class="industry-row"><span>${name}</span><span class="industry-bar"><i class="${color}" style="width:${Math.max(count?2:0,count/total*100)}%"></i></span><b>${count} 只 · ${percent(count/total*100)}</b></div>`).join('')}else{const sectors={};d.items.forEach(s=>{const g=sectors[s.market_name]||(sectors[s.market_name]={sum:0,count:0});g.sum+=s.change_percent;g.count++});$('#industryRows').parentElement.querySelector('h2').textContent='各市场样本平均涨跌幅';$('#industryRows').innerHTML=Object.entries(sectors).map(([name,g])=>`<div class="industry-row"><span>${name}</span><span class="industry-bar"><i style="width:${Math.min(100,Math.max(8,Math.abs(g.sum/g.count)*18))}%;background:${g.sum>=0?'#34d399':'#fb7185'}"></i></span><b class="${tone(g.sum)}">${percent(g.sum/g.count)}</b></div>`).join('')}renderWatch(d.items);await loadRankings(market);if(request!==marketRequest)return false;return true}catch(e){if(request!==marketRequest)return false;marketLoadError=e.status===404?'行情服务暂不可用，请稍后重试。':'';$('#indexGrid').innerHTML='<div class="loading-card">市场数据暂不可用，请稍后重试。</div>';$('#rankingRows').innerHTML='<div class="recent-empty">排行榜暂不可用。</div>';return false}}
async function loadRankings(market='ALL'){const request=++rankRequest;const type=$('#rankingType')?.value||'gainers';try{const ranks=await api(`/v2/rankings?market=${market}&type=${type}`);if(request!==rankRequest)return;$('#rankingRows').innerHTML=ranks.items.slice(0,10).map(s=>`<button class="ranking-row" data-open-symbol="${s.symbol}"><span class="rank-symbol"><b>${s.symbol}</b><small>${s.name_zh} · ${s.market_name} · ${quoteLabel(s)}</small></span><span class="${tone(s.change_percent)}">${percent(s.change_percent)}</span></button>`).join('');if($('#rankingStatus'))$('#rankingStatus').textContent=ranks.scope==='all_ashares'?`${ranks.stale?'缓存快照':'全市场'} · 扫描 ${ranks.universe_total} 只沪深京 A 股 · 有效报价 ${ranks.total} 只 · ${ranks.source} · 获取于 ${ranks.fetched_at}`:'美股/港股目录样本榜'}catch(error){if(request!==rankRequest)return;$('#rankingRows').innerHTML='<div class="recent-empty">排行榜暂未更新，请稍后刷新。</div>';if($('#rankingStatus'))$('#rankingStatus').textContent='扫描未完成，当前未显示排名'}}
async function searchExplore(page=1){if(typeof page!=='number')page=1;const request=++exploreRequest;const q=$('#symbolInput').value.trim(),market=$('#exploreMarket').value,sort=$('#sortBy').value;const scanning=market==='CN'||market==='ALL';try{const d=await api(`/v2/stocks/search?q=${encodeURIComponent(q)}&market=${market}${scanning?`&scope=all_ashares&sort=${sort}&page=${page}&page_size=50`:''}`);if(request!==exploreRequest)return;let items=d.items;if(!items.length&&d.errors?.length)throw new Error(d.errors[0].message);if(!scanning){if(sort==='gainers')items.sort((a,b)=>b.change_percent-a.change_percent);if(sort==='losers')items.sort((a,b)=>a.change_percent-b.change_percent)}explorePage=d.page||1;quoteCache={...quoteCache,...Object.fromEntries(items.map(s=>[s.symbol,s]))};renderExplore(items);const status=$('#scanStatus');if(status)status.textContent=scanning?`${d.stale?'缓存快照':'真实全市场扫描'} · 沪深京 ${d.universe_total} 只 · 匹配 ${d.total} 只 · ${d.source} · 获取于 ${d.fetched_at}。分页获取，非同一时刻快照；逐股源时间以列表报价为准。`: '腾讯证券 · 美股/港股目录样本，可能延迟';const pager=$('#explorePager');if(pager)pager.classList.toggle('hidden',!scanning);if($('#explorePageLabel'))$('#explorePageLabel').textContent=`第 ${d.page||1} / ${Math.max(1,d.pages||1)} 页`;if($('#explorePrev'))$('#explorePrev').disabled=explorePage<=1;if($('#exploreNext'))$('#exploreNext').disabled=explorePage>=(d.pages||1);$('#resultCount').textContent=`${d.total??items.length} 个结果`;renderWatch()}catch(e){if(request!==exploreRequest)return;$('#exploreRows').innerHTML='<tr><td colspan="7" class="table-empty">搜索服务暂不可用，请检查服务后再次搜索。</td></tr>';if($('#scanStatus'))$('#scanStatus').textContent='搜索结果暂未更新，请稍后重新搜索。';if($('#explorePrev'))$('#explorePrev').disabled=true;if($('#exploreNext'))$('#exploreNext').disabled=true;notify('搜索服务暂不可用，请重试')}}
function syncWatchButtons(){document.querySelectorAll('[data-toggle-watch]').forEach(button=>{const selected=watchSymbols.includes(button.dataset.toggleWatch);button.classList.toggle('is-watched',selected);button.setAttribute('aria-pressed',String(selected));if(button.matches('#detailWatchToggle, #inlineDetailWatchToggle, .table-star'))button.textContent=selected?'★ 已加入自选':'☆ 加入自选';button.title=selected?'移出自选':'加入自选'})}
function toggleWatch(symbol){if(!symbol)return;watchSymbols=watchSymbols.includes(symbol)?watchSymbols.filter(s=>s!==symbol):[symbol,...watchSymbols];saveState();renderWatch();syncWatchButtons();notify(watchSymbols.includes(symbol)?`${symbol} 已加入自选`:`${symbol} 已从自选移除`)}

function renderPage(name){const valid=['overview','explore','analytics','watchlist','portfolio','news','ai','settings','recent','detail'].includes(name)?name:'overview';document.querySelectorAll('.page-view').forEach(p=>p.classList.toggle('hidden',p.id!==`page-${valid}`));document.querySelectorAll('[data-nav]').forEach(a=>a.classList.toggle('active',a.dataset.nav===valid));const labels={overview:'市场总览',explore:'股票探索',analytics:'数据分析',watchlist:'自选股票',portfolio:'投资组合',news:'市场资讯',ai:'AI 研究助手',settings:'设置',recent:'最近浏览',detail:'个股详情'};$('#breadcrumbPage').textContent=labels[valid];document.title=`${labels[valid]} — StockLens`}
function renderAnalytics(items){const root=$('#compareResults');if(!root)return;if(items.length<2){root.innerHTML='<div class="recent-empty">至少选择 2 只股票进行比较。</div>';return}root.innerHTML=`<div class="explore-table-wrap"><table class="explore-table"><thead><tr><th>股票</th><th>市场</th><th>价格</th><th>涨跌幅</th><th>市值</th><th>PE</th><th>走势</th></tr></thead><tbody>${items.map(s=>`<tr><td><button class="table-stock" data-open-symbol="${s.symbol}" title="查看个股详情"><b>${s.name_zh}</b><small class="table-sub">${s.symbol} · 查看详情 →</small></button></td><td>${s.market_name} · ${s.currency} · ${quoteLabel(s)}</td><td>${money(s.price??s.reference_price,s.currency)}${s.market_status==='suspended'?'（昨收参考）':''}</td><td class="${tone(s.change_percent)}">${s.market_status==='suspended'?'停牌':s.market_status==='no_quote'?'暂无成交':percent(s.change_percent)}</td><td>${formatMetric(s.market_cap)}</td><td>${s.pe_ratio}</td><td>${spark(s.history,s.change_percent>=0)}</td></tr>`).join('')}</tbody></table></div><p class="data-note">跨市场价格按原始币种分别展示，未进行汇率换算。公开报价可能延迟；暂无走势表示未获取历史序列。</p>`}
let compareHistory=readList('pulse-comparison-history',[]), researchHistory=readList('pulse-research-history',[]);
function renderCompareHistory(){const root=$('#compareHistory');root.innerHTML=compareHistory.length?compareHistory.map((item,i)=>`<button class="saved-history-item" data-compare-history="${i}"><b>${escapeHTML(item.symbols.join(' · '))}</b><small>${new Date(item.at).toLocaleString()}</small></button>`).join(''):'<div class="history-empty">还没有对比记录。</div>'}
async function compareSymbols(symbols,save=true){const unique=[...new Set(symbols.map(s=>{const code=s.trim().toUpperCase();return resolveQuote(code)?.symbol||code}).filter(Boolean))];if(unique.length<2||unique.length>5)return notify('请选择 2–5 只股票进行比较');try{const d=await api(`/v2/analytics/compare?symbols=${encodeURIComponent(unique.join(','))}`);quoteCache={...quoteCache,...Object.fromEntries(d.items.map(s=>[s.symbol,s]))};renderAnalytics(d.items);$('#compareSymbols').value=d.items.map(s=>s.symbol).join(',');if(save){compareHistory=[{symbols:unique,at:new Date().toISOString()},...compareHistory].slice(0,10);localStorage.setItem('pulse-comparison-history',JSON.stringify(compareHistory));renderCompareHistory()}}catch(e){notify(e.status===404?'比较列表中包含未支持的股票代码':'比较数据加载失败')}}
function resolveQuote(input){const code=input.trim().toUpperCase().replace(/^0700\.HK$/,'00700.HK');return quoteCache[code]||Object.values(quoteCache).find(s=>s.symbol.split('.')[0]===code)}
async function lookupQuote(input){const cached=resolveQuote(input);if(cached)return cached;try{const quote=await api(`/v2/stocks/${encodeURIComponent(input.trim())}`);quoteCache[quote.symbol]=quote;return quote}catch{return null}}
function validateTrades(trades){const held={};for(const t of trades){if(!t.symbol||!Number.isFinite(t.qty)||!Number.isFinite(t.price)||t.qty<=0||t.price<=0||!['buy','sell'].includes(t.side||'buy'))return false;held[t.symbol]=(held[t.symbol]||0)+(t.side==='sell'?-t.qty:t.qty);if(held[t.symbol]<-1e-8)return false}return true}
function renderPortfolio(){const trades=readList('pulse-trades',[]),positions={};trades.forEach(t=>{const p=positions[t.symbol]||(positions[t.symbol]={qty:0,cost:0,currency:t.currency});if(t.side==='sell'){const sold=Math.min(p.qty,t.qty);p.cost-=p.qty?sold*(p.cost/p.qty):0;p.qty-=sold}else{p.qty+=t.qty;p.cost+=t.qty*t.price}});const items=Object.entries(positions).filter(([,p])=>p.qty>0.000001).map(([symbol,p])=>({symbol,p,s:quoteCache[symbol]}));$('#portfolioSummary').innerHTML=`<article class="index-card"><span>持仓股票</span><strong>${items.length}</strong><small>模拟组合</small></article><article class="index-card"><span>当前持仓成本</span><strong>${Object.entries(items.reduce((tot,x)=>{tot[x.p.currency]=(tot[x.p.currency]||0)+x.p.cost;return tot},{})).map(([c,n])=>`${c} ${n.toFixed(2)}`).join(' · ')||'—'}</strong><small>按币种分别统计</small></article><article class="index-card"><span>模拟记录</span><strong>${trades.length}</strong><small>条买入/卖出流水</small></article>`;$('#portfolioRows').innerHTML=items.length?`<table class="explore-table"><thead><tr><th>股票</th><th>持仓数量（股/份）</th><th>买入均价（币种/股/份）</th><th>当前价（币种/股/份）</th><th>浮动盈亏（币种）</th></tr></thead><tbody>${items.map(({symbol,p,s})=>`<tr><td><button class="table-stock" data-open-symbol="${symbol}"><b>${symbol}</b><small>${s?.market_name||'—'} · ${s?quoteLabel(s):'暂无报价'} · 查看详情 →</small></button></td><td>${p.qty.toFixed(4).replace(/0+$/,'').replace(/\.$/,'')} 股/份</td><td>${money(p.cost/p.qty,p.currency)} / 股/份</td><td>${s?`${money(s.price,s.currency)} / 股/份`:'暂无数据'}</td><td class="${s?tone(s.price*p.qty-p.cost):''}">${s?money(s.price*p.qty-p.cost,s.currency):'暂无数据'}</td></tr>`).join('')}</tbody></table>`:'<div class="recent-empty">暂无模拟持仓。可记录买入，或卖出已有持仓。</div>';$('#tradeHistoryRows').innerHTML=trades.length?`<div class="explore-table-wrap"><table class="explore-table"><thead><tr><th>时间</th><th>股票</th><th>方向</th><th>成交数量（股/份）</th><th>成交价（币种/股/份）</th><th>操作</th></tr></thead><tbody>${[...trades].map((t,i)=>({t,i})).reverse().map(({t,i})=>`<tr><td>${new Date(t.date).toLocaleString()}</td><td>${t.symbol}</td><td>${t.side==='sell'?'模拟卖出':'模拟买入'}</td><td>${t.qty} 股/份</td><td>${money(t.price,t.currency)} / 股/份</td><td><button class="outline-button" data-delete-trade="${i}">删除</button></td></tr>`).join('')}</tbody></table></div>`:'<div class="history-empty">还没有模拟交易记录。</div>'}
function renderResearchSources(sources){const root=$('#aiSources');if(!root)return;root.replaceChildren();for(const source of sources){const link=document.createElement('a');link.href=source.url;link.target='_blank';link.rel='noopener noreferrer';link.textContent=`${source.title} · ${source.published_at}`;root.append(link)}}
function renderResearchHistory(){const root=$('#researchHistory');root.innerHTML=researchHistory.length?researchHistory.map((item,i)=>`<button class="saved-history-item" data-research-history="${i}"><b>${escapeHTML(item.symbol||'金融知识问答')} · ${escapeHTML(item.question)}</b><small>${new Date(item.at).toLocaleString()}</small></button>`).join(''):'<div class="history-empty">还没有研究记录。</div>'}
async function loadStoredQuotes() {
  const generation = ++storedQuoteLoad;
  const trades = readList('pulse-trades', []);
  const symbols = [...new Set([...watchSymbols, ...recentSymbols, ...trades.map(item=>item.symbol), ...compareHistory.flatMap(item=>item.symbols||[])])];
  const missing = symbols.filter(symbol=>!quoteCache[symbol] || quoteCache[symbol].price == null);
  let next = 0;
  const worker = async () => {
    while (next < missing.length && generation === storedQuoteLoad) {
      const symbol = missing[next++];
      try {
        const item = await api(`/v2/stocks/${encodeURIComponent(symbol)}`);
        if (generation !== storedQuoteLoad) return;
        quoteCache[item.symbol] = item; quoteCache[symbol] = item;
        delete quoteErrors[symbol];
      } catch (error) {
        if (generation !== storedQuoteLoad) return;
        quoteErrors[symbol] = error.status === 404 ? '未找到此股票；可移除该记录或核对代码。' : '数据源暂不可用，请稍后重试。';
      }
      renderWatch(); renderRecent(); renderPortfolio();
    }
  };
  renderWatch();
  await Promise.all(Array.from({length:Math.min(6, missing.length)}, worker));
}
function configureDetailBack(){const params=new URLSearchParams(location.search),from=params.get('from')||'explore',routes={overview:'index.html',explore:'explore.html',watchlist:'watchlist.html',analytics:'analytics.html',recent:'recent.html',portfolio:'portfolio.html'},labels={overview:'市场总览',explore:'股票探索',watchlist:'自选股票',analytics:'数据分析',recent:'最近浏览',portfolio:'投资组合'};const back=$('#detailBack');if(back){back.href=`./${routes[from]||'explore.html'}`;back.textContent=`← 返回${labels[from]||'股票探索'}`}}
function needsPageQuotes(){return !['settings','news','ai','detail'].includes(document.body.dataset.page)}
async function init(){renderCompareHistory();renderResearchHistory();const page=document.body.dataset.page;if(page==='detail')configureDetailBack();if(!needsPageQuotes()){if(page==='detail'){const symbol=new URLSearchParams(location.search).get('symbol');if(symbol)await loadDetail(symbol);else{$('#detailName').textContent='尚未选择股票';$('#emptyDetail').textContent='请从股票探索、自选或最近浏览中选择股票。';$('#emptyDetail').classList.remove('hidden')}}if(page==='news'){const query=new URLSearchParams(location.search).get('query');if(query)$('#intelQuery').value=query;await loadIntel()}return}if(page==='explore'){let restorePage=1;try{const filters=JSON.parse(sessionStorage.getItem('pulse-explore-filters')||'null');if(filters){$('#symbolInput').value=filters.q||'';$('#exploreMarket').value=['CN','US','HK'].includes(filters.market)?filters.market:'CN';$('#sortBy').value=filters.sort||'symbol';restorePage=Math.max(1,Number(filters.page)||1)}}catch{}await searchExplore(restorePage);return}if(page==='overview'){
    loadIntel();
    await loadMarket($('#marketSelect')?.value||'CN');
    const previous=sessionStorage.getItem('pulse-overview-symbol');
    if(previous){$('#dashboardSymbolInput').value=previous;loadDashboardDetail(previous)}
    return;
  }
  try{
    const d=await api('/v2/stocks/search?q=&market=ALL');
    quoteCache={...quoteCache,...Object.fromEntries(d.items.map(s=>[s.symbol,s]))};
    renderWatch(d.items);renderRecent();renderExplore(d.items);
    if(page==='analytics'&&compareHistory.length){$('#compareSymbols').value=compareHistory[0].symbols.join(',');compareSymbols(compareHistory[0].symbols,false)}renderPortfolio()}catch(e){
    const message=e.status===404?'行情服务暂不可用，请稍后重试。':'行情暂不可用，请稍后重试。';
    $('#stockGrid').textContent=message;
    renderPortfolio();notify(message);
  }
}
function installExperienceRepairs() {
  const originalMarket = loadMarket;
  const originalRanking = loadRankings;
  const originalSearch = searchExplore;
  const setText = (selector, text) => { const node = $(selector); if (node) node.textContent = text; };
  const setBusy = (selector, busy) => {
    const node = $(selector);
    if (node) { node.setAttribute('aria-busy', String(busy)); node.classList.toggle('is-loading', busy); }
  };
  const marketName = market => ({ALL:'全球市场',CN:'A股',US:'美股',HK:'港股'}[market] || market);
  const describeDistribution = market => {
    const panel = $('#industryRows')?.closest('section');
    if (!panel) return;
    const title = panel.querySelector('h2'), caption = panel.querySelector('.panel-title small');
    if (title) title.textContent = market === 'CN' ? '全市场涨跌分布' : '各市场样本平均涨跌幅';
    if (caption) caption.textContent = market === 'CN' ? '沪深京全扫描 · 仅统计有效报价，暂无有效报价的证券不计入涨跌家数' : '按目录样本聚合 · 不代表全市场';
  };
  loadMarket = async function(market='ALL') {
    // Invalidate the old ranking as soon as its parent market starts changing.
    ++rankRequest;
    const expected = marketRequest + 1;
    let overviewReturn=null;
    if(document.body.dataset.page==='overview'){try{overviewReturn=JSON.parse(sessionStorage.getItem('pulse-overview-return')||'null')}catch{}if(overviewReturn?.market){market=overviewReturn.market;const select=$('#marketSelect');if(select)select.value=market}}
    const label = marketName(market);
    for (const selector of ['#indexGrid','#tickerStrip','#industryRows','#rankingRows']) {
      const node = $(selector);
      if (node) node.innerHTML = `<div class="loading-card">正在加载${label}…</div>`;
      setBusy(selector, true);
    }
    if($('#breadthRow'))$('#breadthRow').hidden=true;
    setText('#rankingStatus', '正在读取排行榜…');
    describeDistribution(market);
    try {
      const ok = await originalMarket(market);
      if(overviewReturn){sessionStorage.removeItem('pulse-overview-return');requestAnimationFrame(()=>window.scrollTo({top:Math.max(0,Number(overviewReturn.scrollY)||0),behavior:'instant'}))}
      if (marketRequest !== expected) return false;
      if (!ok) {
        for (const selector of ['#indexGrid','#tickerStrip','#industryRows','#rankingRows']) {
          const node = $(selector);
          if (node) node.innerHTML = `<div class="recent-empty">${typeof marketLoadError==='string' && marketLoadError || label+'加载失败，请点击刷新重试。'}</div>`;
        }
        if($('#breadthRow'))$('#breadthRow').hidden=true;
        setText('#rankingStatus', '排行榜尚未加载，请刷新重试。');
      }
      return ok;
    } finally {
      if (marketRequest === expected) {
        for (const selector of ['#indexGrid','#tickerStrip','#industryRows','#rankingRows']) setBusy(selector, false);
      }
    }
  };
  loadRankings = async function(market='ALL') {
    const owner = marketRequest;
    const aShares = market === 'CN' || market === 'ALL';
    const panel = $('#rankingRows')?.closest('section');
    if (panel) {
      const title = panel.querySelector('h2'), caption = panel.querySelector('.panel-title small');
      if (title) title.textContent = aShares ? 'A股全市场涨跌榜' : `${marketName(market)}样本排行榜`;
      if (caption) caption.textContent = aShares ? '独立口径：沪深京 A 股全集，不包含美股、港股' : '目录样本排序，不代表全市场';
    }
    setText('#rankingStatus', `正在加载${aShares?'沪深京 A 股':marketName(market)}排行榜…`);
    setBusy('#rankingRows', true);
    const expected = rankRequest + 1;
    try { await originalRanking(market); }
    finally { if (owner === marketRequest && expected === rankRequest) setBusy('#rankingRows', false); }
  };
  searchExplore = async function(page=1) {
    const expected = exploreRequest + 1;
    setBusy('#exploreRows', true);
    setText('#scanStatus', '正在搜索和扫描行情，下面的结果正在更新，请稍候…');
    for (const selector of ['#explorePrev','#exploreNext']) { const node=$(selector); if(node)node.disabled=true; }
    try { return await originalSearch(page); }
    finally { if (expected === exploreRequest) setBusy('#exploreRows', false); }
  };
  document.addEventListener('click', async event => {
    const button = event.target.closest('[data-retry-quote]');
    if (!button) return;
    event.preventDefault(); event.stopImmediatePropagation();
    const symbol = button.dataset.retryQuote;
    button.disabled = true; button.textContent = '正在重试…';
    try {
      const item = await api(`/v2/stocks/${encodeURIComponent(symbol)}`);
      quoteCache[item.symbol] = item; quoteCache[symbol] = item;
      delete quoteErrors[symbol];
    } catch (error) {
      quoteErrors[symbol] = error.status === 404 ? '未找到此股票，可核对代码或移出自选。' : '重试未成功，数据源暂不可用，请稍后再试。';
    } finally { renderWatch(); renderRecent(); renderPortfolio(); }
  }, true);
}
installExperienceRepairs();
renderPage(document.body.dataset.page||'overview');
$('#searchForm').addEventListener('submit',e=>{e.preventDefault();searchExplore()});
$('#dashboardSearchForm').addEventListener('submit',e=>{e.preventDefault();const q=$('#dashboardSymbolInput').value.trim();if(!q)return notify('请输入股票代码或公司名称');loadDashboardDetail(q)});
document.querySelectorAll('[data-dashboard-symbol]').forEach(b=>b.addEventListener('click',()=>{$('#dashboardSymbolInput').value=b.dataset.dashboardSymbol;loadDashboardDetail(b.dataset.dashboardSymbol)}));
$('#explorePrev')?.addEventListener('click',()=>searchExplore(explorePage-1));$('#exploreNext')?.addEventListener('click',()=>searchExplore(explorePage+1));
$('#exploreMarket').addEventListener('change',searchExplore);$('#sortBy').addEventListener('change',searchExplore);$('#clearSearch').addEventListener('click',()=>{sessionStorage.removeItem('pulse-explore-filters');$('#symbolInput').value='';$('#exploreMarket').value='CN';$('#sortBy').value='symbol';searchExplore(1)});
$('#rankingType')?.addEventListener('change',()=>loadRankings($('#marketSelect').value));
$('#marketSelect').addEventListener('change',e=>loadMarket(e.target.value));$('#refreshBtn').addEventListener('click',async()=>{const ok=await loadMarket($('#marketSelect').value);notify(ok?'行情已刷新':'刷新失败，请稍后重试')});
document.addEventListener('click',e=>{const star=e.target.closest('[data-toggle-watch]');if(star){e.stopPropagation();toggleWatch(star.dataset.toggleWatch);return}const open=e.target.closest('[data-open-symbol]');if(open){loadDetail(open.dataset.openSymbol);return}const card=e.target.closest('.stock-card');if(card)loadDetail(card.dataset.symbol)});
document.querySelectorAll('.quick-picks button[data-market]').forEach(button => {
  button.addEventListener('click', () => {
    $('#symbolInput').value = button.textContent.trim();
    $('#exploreMarket').value = button.dataset.market;
    searchExplore();
  });
});
$('#clearRecent').addEventListener('click',()=>{recentSymbols=[];saveState();renderRecent();notify('最近浏览记录已清空')});
document.querySelectorAll('.range-tabs button').forEach(b=>b.addEventListener('click',()=>{activeRange=b.textContent.trim();if(activeDetail)renderChart(activeDetail)}));
$('#compareBtn').addEventListener('click',()=>compareSymbols($('#compareSymbols').value.split(',')));$('#compareWatchBtn').addEventListener('click',()=>compareSymbols(watchSymbols.slice(0,5)));
$('#compareHistory').addEventListener('click',e=>{const b=e.target.closest('[data-compare-history]');if(b){const item=compareHistory[Number(b.dataset.compareHistory)];if(item)compareSymbols(item.symbols,false)}});
$('#tradeSymbol').addEventListener('input',()=>{const input=$('#tradeSymbol').value.trim().toUpperCase(),s=resolveQuote(input);$('#tradeCurrencyHint').textContent=s?`计价币种：${s.currency} · 单价按每股/份填写`:'输入代码后显示对应股票币种；数量单位为股/份'});
$('#tradeForm').addEventListener('submit',async e=>{e.preventDefault();const input=$('#tradeSymbol').value.trim().toUpperCase(),qty=Number($('#tradeQuantity').value),price=Number($('#tradePrice').value),s=await lookupQuote(input);if(!s)return notify('未找到这只股票，请检查代码或名称');if(!Number.isFinite(qty)||!Number.isFinite(price)||qty<=0||price<=0)return notify('成交数量和价格必须是大于零的有效数字');const trades=readList('pulse-trades',[]);const side=$('#tradeSide').value;const held=trades.reduce((n,t)=>n+(t.symbol===s.symbol?(t.side==='sell'?-t.qty:t.qty):0),0);if(side==='sell'&&qty>held+1e-8)return notify(`卖出数量超过当前持仓（${Math.max(0,held)} 股/份）`);trades.push({symbol:s.symbol,qty,price,currency:s.currency,side,date:new Date().toISOString()});localStorage.setItem('pulse-trades',JSON.stringify(trades));e.target.reset();$('#tradeCurrencyHint').textContent='输入代码后显示对应股票币种；数量单位为股/份';quoteCache[s.symbol]=s;renderPortfolio();notify(side==='sell'?'模拟卖出记录已保存':'模拟买入记录已保存')});
$('#tradeHistoryRows').addEventListener('click',e=>{const b=e.target.closest('[data-delete-trade]');if(!b)return;const trades=readList('pulse-trades',[]);const remaining=trades.filter((_,i)=>i!==Number(b.dataset.deleteTrade));if(!validateTrades(remaining))return notify('无法删除：后续卖出依赖这笔买入，请先删除相关卖出记录');trades.splice(Number(b.dataset.deleteTrade),1);localStorage.setItem('pulse-trades',JSON.stringify(trades));renderPortfolio();notify('模拟流水已删除')});
$('#researchHistory').addEventListener('click',e=>{const b=e.target.closest('[data-research-history]');if(!b)return;const item=researchHistory[Number(b.dataset.researchHistory)];if(item){$('#aiSymbol').value=item.symbol;$('#aiQuestion').value=item.question;$('#aiAnswer').textContent=item.answer;renderResearchSources(item.sources||[])}});
$('#aiForm').addEventListener('submit',async e=>{e.preventDefault();const out=$('#aiAnswer'),symbol=$('#aiSymbol').value.trim(),question=$('#aiQuestion').value.trim();if(!question)return notify('请输入研究问题');const button=e.target.querySelector('button');button.disabled=true;out.textContent='正在检索行情和相关资料…';renderResearchSources([]);try{const data=await api('/v2/research/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({symbol,question})});const answer=[data.answer,data.missing_fields?.length ? '暂缺资料：'+data.missing_fields.join('、') : ''].filter(Boolean).join('\n\n');out.textContent=answer;renderResearchSources(data.sources||[]);researchHistory=[{symbol,question,answer,sources:data.sources||[],at:new Date().toISOString()},...researchHistory].slice(0,20);localStorage.setItem('pulse-research-history',JSON.stringify(researchHistory));renderResearchHistory()}catch(error){out.textContent=error.status===404?'未找到关联股票，请检查股票代码后重新提交。':error.status===400?'请检查股票代码和问题内容后重新提交。':'研究服务暂不可用，请稍后重试。'}finally{button.disabled=false}});
$('#saveSettings').addEventListener('click',()=>{const settings={market:$('#settingMarket').value,currency:$('#settingCurrency').value};localStorage.setItem('pulse-settings',JSON.stringify(settings));$('#marketSelect').value=settings.market;if(document.body.dataset.page==='overview')loadMarket(settings.market);notify('偏好已保存，下次打开市场总览时生效')});$('#resetSettings').addEventListener('click',()=>{localStorage.removeItem('pulse-settings');$('#settingMarket').value='CN';$('#settingCurrency').value='按股票原始币种';$('#marketSelect').value='CN';if(document.body.dataset.page==='overview')loadMarket('CN');notify('已恢复默认偏好')});
const intelSourceNames={cninfo_notice:'巨潮资讯公告',eastmoney_notice:'东方财富公告',eastmoney_news:'东方财富新闻',eastmoney_research:'东方财富研报'};
let intelItems=[],intelLoaded=false,intelFetching=false,intelReadRequest=0;
function renderIntel(items){const root=$('#newsList');if(!root)return;const raw=$('#intelShowRaw')?.checked;root.replaceChildren();if(!items.length){const empty=document.createElement('div');empty.className='recent-empty';empty.textContent='暂无已存资讯。输入股票代码或关键词后点击“立即抓取并入库”。';root.append(empty);renderIntelPreview([]);return}for(const item of items){const card=document.createElement('article');card.className='news-card intel-card';const badge=document.createElement('span');badge.className='mock-badge';badge.textContent=`${intelSourceNames[item.source]||item.source} · ${item.stock_code}`;const title=document.createElement('h3');title.textContent=item.title;const body=document.createElement('p');body.className='intel-body';body.textContent=raw?item.raw_content:(item.full_content||item.clean_content);const summary=document.createElement('p');summary.className='data-note';summary.textContent=item.summary?`原文摘要：${item.summary}`:'';const meta=document.createElement('small');const rankLabel=$('#intelSort')?.value==='hot'?'热度估算':'相关性',rankText=item.rank_score==null?'':` · ${rankLabel} ${item.rank_score}`;meta.textContent=`${item.report_date?'研报日期 '+item.report_date+' · ':''}平台发布 ${(item.published_at || '时间未提供').replace(/ 00:00(?::00)?$/,'')} · 入库 ${item.fetched_at.slice(0,16).replace('T',' ')}${rankText}`;const link=document.createElement('a');link.href=item.url;link.target='_blank';link.rel='noopener noreferrer';link.textContent='查看原文 ↗';const contentButton=document.createElement('button');contentButton.className='outline-button';contentButton.type='button';contentButton.textContent=item.full_content?'重新提取正文':'获取原文正文';contentButton.addEventListener('click',()=>loadIntelContent(item.id,contentButton));const textStatus=item.text_status==='full_text'?'已提取正文':item.text_status==='partial_text'?'正文已截取':item.source==='eastmoney_news'?'搜索片段':'标题/元数据';badge.textContent+=` · ${textStatus}`;if(item.text_error)summary.textContent+=` ${item.text_error}`;card.append(badge,title,summary,body,meta,link,contentButton);root.append(card)}renderIntelPreview(items)}
async function loadIntelContent(id,button){button.disabled=true;const status=$('#intelFetchStatus');try{const job=await api('/intel/content',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id})});const result=await awaitIntelJob(job,status);if(status)status.textContent=`原文已提取：${result.characters} 字符 · ${result.text_status==='partial_text'?'长文已截取':'正文'}`;await loadIntel()}catch(error){if(status)status.textContent='正文暂未提取完成，可通过原文链接查看。'}finally{button.disabled=false}}
function renderIntelPreview(items){const root=$('#newsPreview');if(!root)return;root.replaceChildren();for(const item of items.slice(0,2)){const entry=document.createElement('article'),tag=document.createElement('span'),title=document.createElement('b'),meta=document.createElement('small');tag.className='market-tag';tag.textContent=`A股 · ${item.stock_code}`;title.textContent=item.title;meta.textContent=`${intelSourceNames[item.source]||item.source} · ${item.published_at || '时间未提供'}`;entry.append(tag,title,meta);root.append(entry)}if(!items.length){const empty=document.createElement('div');empty.className='recent-empty';empty.textContent='抓取资讯后显示最新动态。';root.append(empty)}}
async function loadIntel(query=$('#intelQuery')?.value.trim()||''){const request=++intelReadRequest,sort=$('#intelSort')?.value||'time';try{const d=await api(`/intel?query=${encodeURIComponent(query)}&source=all&sort=${sort}`);if(request!==intelReadRequest)return false;intelItems=d.items;intelLoaded=true;renderIntel(intelItems);const status=$('#intelStatus');if(status){const sources=[...new Set(d.items.map(item=>intelSourceNames[item.source]||item.source))].join('、'),sortNames={time:'最新入库',relevance:'相关性',hot:'热度估算'};status.textContent=`数据库中匹配 ${d.total} 条资讯 · 排序：${sortNames[sort]} · 来源：${sources||'暂无'} · 已保存`}return true}catch(error){if(request!==intelReadRequest)return false;const status=$('#intelStatus');if(status)status.textContent='资讯暂未加载，请点击“查看已存数据”重试。';return false}}
async function awaitIntelJob(job,status){let failures=0;while(job.job_id){if(job.state==='succeeded')return job.result;if(job.state==='failed')throw Object.assign(new Error(job.error?.message||'抓取任务失败'),{jobFinished:true});if(!['queued','running'].includes(job.state))throw new Error('抓取任务状态异常，请刷新后重试');if(status)status.textContent=job.state==='queued'?'抓取任务已排队，正在等待执行…':'正在后台获取公告、财经新闻与研报；刷新页面后可继续查看进度。';await new Promise(resolve=>setTimeout(resolve,1500));try{job=await api(`/intel/jobs/${encodeURIComponent(job.job_id)}`);failures=0}catch(error){if(error.status===404)throw Object.assign(error,{jobFinished:true});if(++failures>=3)throw error;if(status)status.textContent='进度查询暂时失败，后台抓取仍在继续，正在重新连接…'}}return job}
async function fetchIntel(query,resume=null){if(intelFetching)return;intelFetching=true;const status=$('#intelFetchStatus'),button=$('#intelFetch');if(status)status.textContent=resume?'正在恢复抓取任务进度…':'正在提交后台抓取任务…';if(button)button.disabled=true;try{const job=resume?await api(`/intel/jobs/${encodeURIComponent(resume.job_id)}`):await api('/intel/fetch?async=1&fulltext=1',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({query})});if(job.job_id)sessionStorage.setItem('pulse-intel-job',JSON.stringify({job_id:job.job_id,query}));const result=await awaitIntelJob(job,status);sessionStorage.removeItem('pulse-intel-job');const breakdown=Object.entries(result.source_counts||{}).map(([source,count])=>`${intelSourceNames[source]||source} ${count} 条`).join('，');const errors=[...(result.source_errors||[]),...(result.content_errors||[])];const warning=errors.length?'；部分来源暂未更新或正文尚未完整提取，可稍后重试或查看原文':'';if(status)status.textContent=`“${query}”抓取完成：抓取 ${result.fetched} 条，新增 ${result.inserted} 条，去重跳过 ${result.skipped} 条 · ${breakdown||result.source||'无结果'}${warning}`;await loadIntel(query)}catch(error){if(error.jobFinished||error.status===404)sessionStorage.removeItem('pulse-intel-job');const pending=sessionStorage.getItem('pulse-intel-job');if(status)status.textContent=pending?'进度暂未更新，任务可能仍在后台执行。刷新本页可继续查询，或点击“查看已存数据”。':'本次资讯更新未完成，请稍后重试，也可点击“查看已存数据”。'}finally{intelFetching=false;if(button)button.disabled=false}}
function resumeIntelFetch(){if(!$('#intelFetch'))return;try{const job=JSON.parse(sessionStorage.getItem('pulse-intel-job')||'null');if(job&&/^[a-f0-9]{32}$/.test(job.job_id)&&typeof job.query==='string'){const input=$('#intelQuery');if(input)input.value=job.query;fetchIntel(job.query,job)}}catch{sessionStorage.removeItem('pulse-intel-job')}}
$('#clock').textContent=new Date().toLocaleTimeString('en-US',{timeZone:'Asia/Shanghai',hour12:false});setInterval(()=>$('#clock').textContent=new Date().toLocaleTimeString('en-US',{timeZone:'Asia/Shanghai',hour12:false}),1000);
const savedSettings=readList('pulse-settings',{market:'CN'});const preferredMarket=['ALL','US','CN','HK'].includes(savedSettings?.market)?savedSettings.market:'CN';$('#settingMarket').value=preferredMarket;$('#marketSelect').value=preferredMarket;
renderIntel([]);$('#intelForm')?.addEventListener('submit',e=>{e.preventDefault();const query=$('#intelQuery').value.trim();if(query)fetchIntel(query)});$('#intelRefresh')?.addEventListener('click',()=>loadIntel());$('#intelShowRaw')?.addEventListener('change',()=>renderIntel(intelItems));$('#intelSort')?.addEventListener('change',()=>{if(intelLoaded)loadIntel()});init().then(()=>{if(needsPageQuotes())return loadStoredQuotes()});resumeIntelFetch();

document.querySelector('.icon-button[aria-label="通知"]')?.addEventListener('click',()=>notify('暂无新通知'));
function syncLocalState(){watchSymbols=readList('pulse-watchlist',DEFAULT_WATCH);recentSymbols=readList('pulse-recent',[]);compareHistory=readList('pulse-comparison-history',[]);researchHistory=readList('pulse-research-history',[]);renderWatch();syncWatchButtons();renderRecent();renderCompareHistory();renderResearchHistory();renderPortfolio()}
window.addEventListener('storage',event=>{if(!event.key||['pulse-watchlist','pulse-trades','pulse-recent','pulse-comparison-history','pulse-research-history'].includes(event.key))syncLocalState()});
window.addEventListener('pageshow',event=>{if(event.persisted)syncLocalState()});
