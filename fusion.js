(() => {
  const roles = ['多头分析师','空头分析师','独立评审'];
  function node(tag, label='', cls='') {
    const n=document.createElement(tag);
    n.textContent=label;
    n.className=cls;
    return n;
  }
  const pct = n => n == null ? '暂无' : (n>0?'+':'')+n+'%';
  function debate(row) {
    const {events, sentiment:s, change:c, gap:g}=row;
    const sides=[1,-1].map(sign=>{
      const facts=[];
      const ranked=events.map((e,i)=>({...e,id:i+1})).filter(e=>sign*e.score>0).sort((a,b)=>sign*(b.score-a.score));
      if(ranked.length) {
        const e=ranked[0];
        facts.push(`有 ${ranked.length} 条${sign>0?'正':'负'}面文本，其中 #${e.id} 命中「${e.hits.join('、')}」，评分 ${e.score}`);
      }
      if(sign*c>0) facts.push('当日涨跌 '+pct(c));
      if(g!=null && sign*g>0) facts.push('收盘相对 MA5 '+pct(g));
      return facts;
    });
    const views=sides.map((facts,i)=>{
      if(!facts.length) return '当日资讯与行情中缺少支持这一方向的信号。';
      const counter=sides[1-i];
      return facts.join('，')+'。'+(counter.length?'相反信号为'+counter.at(-1)+'。':'缺少相反信号，仍需更多交易日验证。');
    });
    const relation=s*c<0?'资讯情绪与当日涨跌背离。':s*c>0?'情绪和价格同向，仍无法确定是哪条事件影响了行情。':'情绪或价格没有明确方向，无法判断二者是否一致。';
    return [...views,relation+(g!=null && g*c<0?'当日涨跌与均线位置方向相反，短期信号存在分歧。':'')+
      `共 ${events.length} 条，${events.filter(e=>!e.score).length} 条为零分。`];
  }

  let session, cloudRequest;
  function cancelAnalysis() {
    cloudRequest?.abort();
    cloudRequest=null;
    session?.destroy();
    session=null;
  }
  function reset() {
    cancelAnalysis();
    document.getElementById('fusionSummary').hidden=false;
    document.getElementById('fusionSelectedSummary').textContent='';
    document.getElementById('fusionLab').replaceChildren();
    document.getElementById('fusionDate').replaceChildren();
  }
  function render(rows, symbol, base) {
    reset();
    const root=document.getElementById('fusionLab');
    if(!rows.length) {
      root.append(node('p','暂无可与行情匹配的资讯，暂时无法生成辩论。'));
      return;
    }
    const header=node('label','','fl-date');
    const select=node('select');
    select.setAttribute('aria-label','研判交易日');
    rows.forEach(r=>select.append(new Option(r.day,r.day)));
    header.append(node('span','研判交易日'),select);
    document.getElementById('fusionDate').append(header);
    const body=node('div');
    root.append(body);
    function draw() {
      cancelAnalysis();
      const row=rows[select.selectedIndex];
      const historical=select.selectedIndex>0;
      document.getElementById('fusionSummary').hidden=historical;
      document.getElementById('fusionSelectedSummary').textContent=historical
        ? `${row.day} · ${row.events.length} 条资讯 · 情绪指数 ${row.sentiment} · 当日涨跌 ${pct(row.change)} · 距 MA5 ${pct(row.gap)}` : '';
      body.replaceChildren();
      const graph=node('div','','fl-graph');
      const events=node('div','','fl-events');
      const evidence=node('div','','fl-evidence');
      const links=[];
      function focus(e,i) {
        links.forEach((l,k)=>l.setAttribute('aria-pressed',String(k===i)));
        evidence.replaceChildren(node('span',`#${i+1} · ${e.published} · ${e.title} ｜ ${e.hits.join('、')||'暂无关键词'} ｜ ${e.score} 分　`));
        if(/^https?:\/\//i.test(e.url)) {
          const a=node('a','查看原文 ↗');
          a.href=e.url; a.target='_blank'; a.rel='noopener noreferrer';
          evidence.append(a);
        }
      }
      row.events.forEach((e,i)=>{
        const b=node('button',`#${i+1}　${e.score>0?'+':''}${e.score} 分 · ${e.title}`);
        b.type='button'; b.title=e.title;
        b.onclick=()=>focus(e,i);
        links.push(b); events.append(b);
      });
      focus(row.events[0],0);
      const hub=node('div','','fl-node');
      hub.append(node('small',row.events.length+' 条资讯 · 情绪指数'),node('strong',String(row.sentiment)));
      const price=node('div','','fl-node');
      price.append(node('small','同期涨跌'),node('strong',pct(row.change)),node('small','距 MA5 '+pct(row.gap)));
      graph.append(events,hub,price);
      const cards=node('div','','fl-cards');
      const texts=debate(row).map((v,i)=>{
        const box=node('div'), p=node('p',v);
        box.append(node('strong',roles[i]),p); cards.append(box); return p;
      });
      const controls=node('div','','fl-head');
      const mode=node('small','基于文本评分、涨跌幅与均线的规则分析');
      const button=node('button','使用浏览器本机模型','outline-button');
      button.type='button';
      const cloud=node('button','开始 AI 辩论','outline-button');
      cloud.type='button';
      const more=node('details','','fl-more');
      more.append(node('summary','更多方式'),button);
      cloud.className='outline-button fl-start';
      mode.setAttribute('role','status');
      const sources=node('a',`查看当日资讯（${row.events.length}）↓`,'fl-sources');
      sources.href='#fusionEvidence';
      controls.append(cloud,mode,more,sources);
      cloud.onclick=async()=>{
        const request=new AbortController();
        cloudRequest=request;
        cloud.disabled=button.disabled=true;
        more.open=false;
        mode.textContent='正在分析多空观点与分歧…';
        try {
          const response=await fetch(base+'/v2/research/debate',{
            method:'POST',headers:{'Content-Type':'application/json'},
            signal:AbortSignal.any([request.signal,AbortSignal.timeout(90000)]),
            body:JSON.stringify({symbol,day:row.day,revision:row.revision})
          });
          const data=await response.json();
          if(request.signal.aborted || !cloud.isConnected) return;
          if(!response.ok || !Array.isArray(data.replies) || data.replies.length!==3) {
            const messages={
              409:'资讯已更新，请刷新行情后重新分析。',
              429:'当前请求较多，请稍后再试。'
            };
            mode.textContent=messages[response.status] || 'AI 分析暂时不可用，请稍后重试。';
            return;
          }
          texts.forEach((p,i)=>p.textContent=data.replies[i]);
          mode.textContent=`AI 生成 · 研判日期 ${row.day}`;
          cloud.hidden=more.hidden=true;
        } catch {
          if(!request.signal.aborted && cloud.isConnected) mode.textContent='AI 分析未完成，请稍后重试。';
        } finally {
          if(cloudRequest===request) cloudRequest=null;
          cloud.disabled=button.disabled=false;
        }
      };
      const graphTitle=node('h4','事件关联图谱');
      graphTitle.id='fusionEvidence';
      graphTitle.tabIndex=-1;
      body.append(controls,cards,graphTitle,graph,evidence,node('small','选择资讯可查看评分依据和原文。图中连线仅表示同期关联。'));
      const study=node('div','','fc-study');
      study.id='eventEffect';
      body.append(study);
      window.ForecastView?.selectDay(row.day);
      button.onclick=async()=>{
        cloud.disabled=button.disabled=true;
        let model;
        try {
          const api=window.LanguageModel;
          if(!api || await api.availability()!=='available') throw Error();
          if(!button.isConnected) return;
          mode.textContent='本地模型推演中…';
          model=await api.create();
          if(!button.isConnected) { model.destroy(); return; }
          session=model;
          const facts=JSON.stringify({day:row.day,sentiment:row.sentiment,returnPct:row.change,closeVsMA5Pct:row.gap,eventScores:row.events.map(e=>e.score)});
          const replies=[];
          for(const role of ['Bull analyst','Bear analyst challenging the bull','Neutral judge weighing both sides']) {
            replies.push(await model.prompt(`Act as ${role}. Use only these facts ${facts}. Sentiment ranges from -100 to 100, event scores from -3 to 3. Give one short argument in Chinese, no predictions, causal claims or advice. Prior arguments: ${replies.join(' ')}`));
          }
          if(!button.isConnected) return;
          replies.forEach((v,i)=>texts[i].textContent=v);
          mode.textContent=`本机 AI 生成 · 研判日期 ${row.day} · 仅使用量化指标`;
          more.hidden=true;
        } catch {
          mode.textContent='此浏览器暂不支持本机分析，当前显示规则分析。';
        } finally {
          if(model && model===session) session=null;
          if(model && button.isConnected) model.destroy();
          cloud.disabled=button.disabled=false;
        }
      };
    }
    select.onchange=draw;
    draw();
  }
  window.FusionLab={render,reset};
})();

