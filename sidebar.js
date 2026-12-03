// All pages share the same navigation and utility positions.
const sidebar = document.querySelector('.sidebar');
if (sidebar) sidebar.innerHTML = `
      <a class="brand" href="./index.html"><span class="brand-icon"><svg viewBox="0 0 24 24"><path d="M3 17.5 9 11l4 3 8-8M15 6h6v6"/></svg></span><span>Stock<span class="brand-dot">Lens</span></span></a>
      <div class="workspace"><span class="avatar">P</span><span><b>Personal workspace</b><small>个人工作区</small></span><span class="chevron">⌄</span></div>
      <div class="nav-label">WORKSPACE</div>
      <nav class="primary-nav"><a class="nav-item" href="./index.html" data-nav="overview"><span class="nav-icon">◫</span> 市场总览</a><a class="nav-item" href="./explore.html" data-nav="explore"><span class="nav-icon">⌕</span> 股票探索</a><a class="nav-item" href="./analytics.html" data-nav="analytics"><span class="nav-icon">▥</span> 数据分析</a><a class="nav-item" href="./watchlist.html" data-nav="watchlist"><span class="nav-icon">☆</span> 自选股票 <span class="nav-count" id="watchCount">5</span></a><a class="nav-item" href="./portfolio.html" data-nav="portfolio"><span class="nav-icon">◈</span> 投资组合</a><a class="nav-item" href="./news.html" data-nav="news"><span class="nav-icon">▤</span> 市场资讯</a><a class="nav-item" href="./ai-research.html" data-nav="ai"><span class="nav-icon">✳</span> AI 研究助手</a></nav>
      
      <nav class="sidebar-utility" aria-label="浏览记录与设置"><a class="nav-item" href="./recent.html" data-nav="recent"><span class="nav-icon">◷</span> 最近浏览</a><a class="nav-item settings-link" href="./settings.html" data-nav="settings"><span class="nav-icon">⚙</span> 全局设置</a></nav>
      <div class="sidebar-bottom"><div class="market-open"><i></i><span>模拟行情演示<small>非实时市场状态</small></span></div><div class="profile"><div class="profile-avatar">林</div><span><b>林同学</b><small>免费账户</small></span><span class="dots">···</span></div></div>
    `;
