(() => {
  'use strict';
  const D = window.FURUYONI, C = window.SakuraDecks;
  const $ = s => document.querySelector(s), app = $('#app'), dlg = $('#viewer');
  const esc = v => String(v ?? '').replace(/[&<>"']/g, s => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s]));
  const pages = {cards:'女神牌库', decks:'组卡工坊', history:'赛季沿革', diy:'自定义卡牌', lab:'效果测试'};
  const kinds = {normal:'通常牌',special:'王牌',extra:'追加牌'};
  let season, form, page, query='', pairIndex=0, activeCards=[], detailCard, timer;
  const drafts = new Map(), historyFilter = {value:''};
  const route = (p, s=season.id, f='') => '#/' + [s,p,f].filter(Boolean).map(encodeURIComponent).join('/');
  const go = (p,s,f) => { location.hash=route(p,s,f); };
  const image = (url, alt='', cls='') => url ? `<img src="${esc(url)}" alt="${esc(alt)}" class="${cls}" loading="lazy" decoding="async">` : '';
  const btn = (label, action, cls='soft') => `<button class="${cls}" data-act="${action}">${esc(label)}</button>`;
  const options = (items,current,prop='name') => items.map(x=>`<option value="${esc(x.id)}"${x.id===current?' selected':''}>${esc(x[prop])}</option>`).join('');
  function toast(msg) { $('#status').textContent=msg; clearTimeout(timer); timer=setTimeout(()=>$('#status').textContent='',4200); }
  function modal(html) { $('#detail').innerHTML=html; if(!dlg.open) dlg.showModal(); }
  dlg.querySelector('.close').onclick=()=>dlg.close();
  dlg.onclick=e=>{ if(e.target===dlg) dlg.close(); };
  const preview=document.createElement('dialog');
  preview.id='card-preview';
  preview.setAttribute('aria-label','卡面大图');
  preview.innerHTML='<div class="preview-face"></div>';
  document.body.append(preview);
  const cardPreviews = new WeakMap();
  const registerPreview = (node,getCard) => cardPreviews.set(node,getCard);
  const previewTarget = node => node.closest('[data-card], [data-card-preview]');
  const cardAt = target => cardPreviews.get(target)?.() || activeCards[+target.dataset.card];
  function enlarge(item) {
    if(!item) return;
    const {f,c}=item, face=preview.querySelector('.preview-face');
    face.innerHTML=c.fullFace&&c.image?image(c.image,c.name):
      `<canvas role="img" aria-label="${esc(c.name || '自定义卡牌')}"></canvas>`;
    if(!preview.open) preview.showModal();
    const canvas=face.querySelector('canvas');
    if(canvas) CardPainter.draw(canvas,c,c.author ?? f.name);
  }
  function banner() {
    const other=D.seasons.filter(s=>s.id!==season.id);
    return `<div class="edition"><div><span class="diamond"></span>${esc(season.label)}</div>${other.length?`<label>切换赛季 <select id="season">${options(D.seasons,season.id,'label')}</select></label>`:''}</div>`;
  }
  function getDraft() {
    if (!drafts.has(season.id)) drafts.set(season.id,{season:season.id,mode:2,forms:[],decks:{}});
    return drafts.get(season.id);
  }
  const lookup = id => season.forms.find(f=>f.id===id);
  const goddessName = f => f.name.split('（')[0];
  const formLabel = f => f.id.split('_').at(-1).toUpperCase()+' 将';
  function goddessGroups() {
    const groups=new Map();
    for(const f of season.forms) {
      if(!groups.has(f.base)) groups.set(f.base,[]);
      groups.get(f.base).push(f);
    }
    return groups;
  }
  function cardStats(c) {
    return [c.range && '距离 '+c.range, c.damage && '伤害 '+c.damage, c.cost!=='' && c.cost!=null && '消耗 '+c.cost, c.charge!=='' && c.charge!=null && '纳 '+c.charge].filter(Boolean).join('　');
  }
  function addCard(f,c,picked=false,compact=false) {
    const i=activeCards.push({f,c})-1;
    const caption=esc(c.name);
    return `<button class="card ${picked?'picked':''} ${compact?'small':''}" data-card="${i}" aria-label="${caption}${picked?'，已选择':''}" ${compact?`aria-pressed="${picked}"`:''}><span class="face ${esc(c.kind)}">${c.fullFace?image(c.image,c.name):`<canvas data-paint="${i}" aria-label="${caption}"></canvas>`}${picked?'<i class="tick">✓</i>':''}</span><span class="caption"><strong>${caption}</strong><small>${esc(c.type || kinds[c.kind])}</small></span></button>`;
  }
  function paintGrid() {
    if (observer) observer.disconnect();
    observer = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) {
        const node=entry.target, item=activeCards[+node.dataset.paint];observer.unobserve(node);
        if(item) CardPainter.draw(node,item.c,item.f.name,330);
      }
    },{rootMargin:'350px'});
    app.querySelectorAll('[data-paint]').forEach(node=>observer.observe(node));
  }
  let observer;
  function sameLine(a,b) { return (a.lineage || a.id)===(b.lineage || b.id); }
  function cardHistory(c) {
    if(D.lines?.[c.lineage])return D.lines[c.lineage].map(v=>({s:{label:v.label},c:v.c}));
    const list=[]; let prev;
    for(const s of D.seasons) {
      const candidate=s.forms.flatMap(f=>f.cards).find(x=>sameLine(x,c));
      if(!candidate) continue;
      const signature=[candidate.name,candidate.kind,candidate.type,cardStats(candidate),candidate.text].join('|');
      if(signature===prev) continue;
      prev=signature;
      list.push({s,c:candidate});
    }
    return list;
  }
  function showCard(item) {
    if(!item) return;
    const {f,c}=item, hist=page==='diy'?[]:cardHistory(c);
    const edit=page==='diy'?'':btn('用此牌制卡','edit-card','primary');
    const test=page==='diy'||page==='lab'?'':btn('测试此牌','test-card');
    const versions=hist.length?`<h3>版本记录</h3><ol class="timeline">${hist.map((e,j)=>
      `<li><small>${esc(e.s.label)}</small><b>${esc(e.c.name)}</b><p>${esc([cardStats(e.c),e.c.text].filter(Boolean).join('\n'))}</p><button data-revision="${j}">用此版制卡</button></li>`
    ).join('')}</ol>`:'';
    modal(`<div class="card-detail"><div class="enlarged"><canvas id="large-face" data-card-preview></canvas><details><summary>查看立绘</summary>${image(c.art||c.image,c.name)}${c.officialFace?.url?`<a target="_blank" rel="noopener" href="${esc(c.officialFace.url)}">查看该版原始牌面</a>`:''}</details></div><article><span class="eyebrow">${esc(c.author ?? f.name)}　/　${esc(kinds[c.kind])}</span><h2>${esc(c.name || '自定义卡牌')}</h2><p class="meta">${esc([c.type,cardStats(c)].filter(Boolean).join('　'))}</p><p class="rules">${esc(c.text)}</p>${edit} ${test}${versions}</article></div>`);
    CardPainter.draw($('#large-face'),c,c.author ?? f.name);
    registerPreview($('#large-face'),()=>item);
    detailCard=item;
  }
  function library() {
    const art = form.portrait || form.cards.find(c=>c.art)?.art || '';
    const groups=goddessGroups(), roster=[...groups.values()].map(([original])=>original), variants=groups.get(form.base);
    return `<section class="hero">${art?`<img class="hero-art" src="${esc(art)}" alt="">`:''}<div class="orbit"></div><div class="hero-content"><p class="eyebrow"><i></i>女神牌谱　/　${esc(season.label)}</p><h1>${esc(form.name)}</h1><p class="hero-trait">${esc(form.trait || '女神卡牌')}</p><div class="actions">${btn('查看说明书','manual','light')}${btn('加入构筑','build-here','ghost')}</div></div></section>
    <section class="roster-box"><div class="heading"><h2>女神一览</h2><span>${roster.length} 位女神</span></div><div class="roster">${roster.map(f=>`<a class="roster-item ${f.base===form.base?'current':''}" href="${route('cards',season.id,f.id)}">${f.thumb||f.portrait?image(f.thumb||f.portrait,''):`<i>${esc(f.name.slice(0,1))}</i>`}<span>${esc(goddessName(f))}</span></a>`).join('')}</div></section>
    <section><div class="heading"><h2>${esc(form.name)}的卡牌</h2><label class="search">⌕ <input id="query" value="${esc(query)}" placeholder="搜索本赛季牌名或效果" aria-label="搜索本赛季牌名或效果"></label></div>
    <nav class="tabs form-tabs" aria-label="女神形态">${variants.map(f=>`<a href="${route('cards',season.id,f.id)}"${f.id===form.id?' aria-current="page"':''} title="${esc(f.name)}">${esc(formLabel(f))}</a>`).join('')}</nav><div id="cards"></div></section>`;
  }
  function renderCards() {
    activeCards=[];
    const groups={normal:[],special:[],extra:[]}, seen=new Set();
    for(const f of query?season.forms:[form]) for(const c of f.cards) {
      if(seen.has(c.id) || (query && ![c.name,c.originalName,c.text,f.name,c.type].join(' ').includes(query))) continue;
      seen.add(c.id);
      groups[c.kind].push(addCard(f,c));
    }
    $('#cards').innerHTML=Object.entries(groups).filter(([,cards])=>cards.length).map(([kind,cards])=>
      `<section class="card-row"><h3>${kinds[kind]}</h3><div class="grid">${cards.join('')}</div></section>`
    ).join('') || '<p class="empty">没有找到符合条件的卡牌</p>';
    paintGrid();
  }
  function manual() {
    const m=form.manual, rows=Array.isArray(m)?m:[m];
    modal(`<article class="manual"><span class="eyebrow">女神说明书　/　${esc(season.label)}</span><h2>${esc(form.name)}</h2><p class="rules">${esc(form.trait)}</p>${rows.filter(Boolean).map(v=>typeof v==='string'?(v.startsWith('https://')?`<a href="${esc(v)}" target="_blank" rel="noopener">阅读完整规则</a>`:`<p class="rules">${esc(v)}</p>`):`<h3>${esc(v.title)}</h3><p class="rules">${esc(v.text)}</p>${image(v.image,'说明书')}${v.url?`<a href="${esc(v.url)}" target="_blank" rel="noopener">阅读完整规则</a>`:''}`).join('')}</article>`);
  }
  function pairsOf(d) { return C.pairs(d.forms); }
  const activeGroup = d => pairsOf(d)[pairIndex] || d.forms.slice(0,2);
  const groupKey = ids => JSON.stringify(ids);
  function decks() {
    activeCards=[];
    const d=getDraft(), duos=pairsOf(d), group=activeGroup(d), selected=d.decks[groupKey(group)]||[];
    const seen=new Set();
    const choices=[...goddessGroups().values()].map(variants=>
      `<div class="choice-row"><b>${esc(goddessName(variants[0]))}</b><div class="choice-forms">${variants.map(f=>
        `<button class="${d.forms.includes(f.id)?'selected':''}" data-form="${esc(f.id)}" aria-pressed="${d.forms.includes(f.id)}" aria-label="${esc(f.name+' '+formLabel(f))}" title="${esc(f.name)}">${esc(formLabel(f))}</button>`
      ).join('')}</div></div>`
    ).join('');
    const galleries=group.map(id=>{
      const f=lookup(id);
      const cards=f.cards.filter(c=>{
        if(c.kind==='extra'||seen.has(c.id)) return false;
        seen.add(c.id);
        return true;
      });
      return `<section class="deck-goddess"><h3>${esc(f.name)}</h3>${['normal','special'].map(kind=>
        `<section class="deck-kind"><h4>${kinds[kind]}</h4><div class="grid compact">${cards.filter(c=>c.kind===kind).map(c=>addCard(f,c,selected.includes(C.cardKey(f.id,c.id)),true)).join('')}</div></section>`
      ).join('')}</section>`;
    }).join('');
    const counts=k=>activeCards.filter(({f,c})=>c.kind===k&&selected.includes(C.cardKey(f.id,c.id))).length;
    return `<div class="page-title"><span class="eyebrow">${esc(season.label)}</span><h1>组卡工坊</h1></div><div class="builder-layout"><aside class="panel"><h2>选择女神</h2><div class="tabs">${[2,3].map(n=>`<button data-mode="${n}" class="${d.mode===n?'active':''}">${n===2?'双':'三'}女神</button>`).join('')}</div><div class="choices">${choices}</div></aside><section class="panel deck-main"><div class="heading"><h2>构筑牌组</h2><span>${d.forms.length} / ${d.mode} 位女神</span></div>${group.length?`${duos.length>1?`<div class="tabs wrap">${duos.map((p,i)=>`<button data-pair="${i}" class="${i===pairIndex?'active':''}">${p.map(x=>esc(lookup(x).name)).join(' · ')}</button>`).join('')}</div>`:''}<div class="heading"><b>通常牌 ${counts('normal')}/7　王牌 ${counts('special')}/3</b><div class="actions">${btn('清空本组','clear-pair')}<button type="button" data-act="export-deck" class="primary" ${group.length<2||!selected.length?'disabled':''}>导出卡组图片</button></div></div><p class="hint">点击选牌，按住右键查看大图。</p>${galleries}`:'<p class="empty">请先选择女神</p>'}</section></div>
    <section class="panel share"><div class="heading"><h2>保存与分享</h2></div><div class="actions"><input id="deckname" maxlength="50" placeholder="卡组名称（选填）" aria-label="卡组名称">${btn('保存卡组','save','primary')}${btn('生成分享码','share')}</div><div class="actions"><input id="code" placeholder="粘贴分享码" aria-label="分享码" spellcheck="false">${btn('导入卡组','import')}${btn('复制','copy')}</div><div id="saved"></div></section>`;
  }
  function saved() { try{return JSON.parse(localStorage.getItem('furuyoni.saved.v1')||'[]')}catch{return []} }
  function showSaved() {
    $('#saved').innerHTML=saved().map((e,i)=>`<div class="saved-row"><span>${esc(e.name)}</span><button data-open="${i}">载入</button><button data-remove="${i}">删除</button></div>`).join('');
  }
  function importDeck(code) {
    const state=C.decode(D,code);
    drafts.set(state.season,{...state,mode:state.forms.length});pairIndex=0;
    go('decks',state.season);render();toast('卡组已载入');
  }
  function changeForm(id) {
    const d=getDraft(), exists=d.forms.includes(id);
    if(!exists && d.forms.some(x=>lookup(x).base===lookup(id).base)) return toast('同一女神只能选择一种形态');
    if(!exists && d.forms.length===d.mode) return toast('请先取消一个已选形态');
    setForms(d,exists?d.forms.filter(x=>x!==id):[...d.forms,id]);
    render();
  }
  function setForms(d,forms) {
    const before=activeGroup(d), pending=d.decks[groupKey(before)]||[];
    const registry=D.registry.forms[season.id];
    d.forms=forms.sort((a,b)=>registry.indexOf(a)-registry.indexOf(b));
    for(const k of Object.keys(d.decks)) {
      const ids=JSON.parse(k);
      if(ids.length!==Math.min(2,d.forms.length)||ids.some(x=>!d.forms.includes(x))) delete d.decks[k];
    }
    if(before.length===1&&d.forms.length===2&&pending.length) d.decks[groupKey(d.forms)]=pending;
    if(before.length===2&&d.forms.length===1) {
      d.decks[groupKey(d.forms)]=pending.filter(key=>JSON.parse(key)[0]===d.forms[0]);
    }
    pairIndex=Math.max(0,pairsOf(d).findIndex(duo=>groupKey(duo)===groupKey(before)));
  }
  function toggleCard(index) {
    const {f,c}=activeCards[index],d=getDraft(),key=groupKey(activeGroup(d));
    const cards=d.decks[key]||[],v=C.cardKey(f.id,c.id);
    if(cards.includes(v)) d.decks[key]=cards.filter(x=>x!==v);
    else {
      const count=activeCards.filter(x=>x.c.kind===c.kind&&cards.includes(C.cardKey(x.f.id,x.c.id))).length;
      if(count>=(c.kind==='normal'?7:3)) return toast(kinds[c.kind]+'已选满');
      d.decks[key]=[...cards,v];
    }
    render();
  }
  function historySearch(value) {
    const box=$('#history-results');activeCards.length=Number(box.dataset.offset||activeCards.length);box.dataset.offset=activeCards.length;
    if(!value){box.innerHTML='';return;}
    const matches=Object.values(D.lines||{}).filter(rows=>rows.some(v=>v.c.name.includes(value)));
    box.innerHTML=matches.map(rows=>{
      const sample=rows[0].c;
      const owner=sample.id.split('_').slice(1,4).join('_');
      const f=season.forms.find(x=>x.id===owner)||season.forms.find(x=>x.base===sample.id.split('_')[1])||form;
      return `<h3>${esc(f.name)} · ${esc(sample.name)}</h3><ol class="timeline">${rows.map(v=>{
        const i=activeCards.push({f,c:v.c})-1;
        return `<li><small>${esc(v.label)}</small><b>${esc(v.c.name)}</b><p>${esc([cardStats(v.c),v.c.text].filter(Boolean).join('\n'))}</p><button data-card="${i}">查看卡面</button></li>`;}).join('')}</ol>`;
    }).join('')||'<p class="empty">未找到相关改版记录</p>';
  }
  function updateCards(update) {
    const label=update.versionLabel||update.title||'';
    const match=label.match(/(?:S|赛季\s*)(\d+(?:[-.]\d+)?)/i);
    if(!match)return '';
    const version=(/再演/.test(label)?'再演':'新幕')+' S'+match[1].replace('.','-');
    const found=Object.values(D.lines||{}).flatMap(rows=>rows.filter(v=>v.label===version));
    if(!found.length)return '';
    return `<details class="history-list"><summary>本季卡牌改动（${found.length}）</summary><div class="actions">${found.map(v=>{
      const id=v.c.id.split('_').slice(1,4).join('_');
      const f=season.forms.find(x=>x.id===id)||D.seasons.flatMap(s=>s.forms).find(x=>x.id===id)||form;
      const i=activeCards.push({f,c:v.c})-1;
      return `<button data-card="${i}">${esc(v.c.name)}</button>`;
    }).join('')}</div></details>`;
  }
  function history() {
    activeCards=[];
    return `<div class="page-title"><span class="eyebrow">版本档案</span><h1>赛季沿革</h1></div><section class="panel history-search"><div class="heading"><h2>卡牌改版记录</h2><input type="search" id="old-name" placeholder="输入新版或旧版牌名" aria-label="查找历史牌名"></div><div id="history-results"></div></section><section class="panel"><label>选择记录 <select id="records"><option value="">全部赛季</option>${D.updates.map((u,i)=>`<option value="${i}" ${String(i)===historyFilter.value?'selected':''}>${esc(u.title)}</option>`).join('')}</select></label><ol class="timeline">${D.updates.filter((_,i)=>!historyFilter.value||String(i)===historyFilter.value).map(u=>`<li><small>${esc(u.date)}</small><h2>${esc(u.title)}</h2><p>${esc(u.text)}</p>${updateCards(u)}${u.url?`<a href="${esc(u.url)}" target="_blank" rel="noopener">查看原始记录</a>`:''}</li>`).join('')}</ol></section>`;
  }
  function render() {
    let parts;try{parts=location.hash.slice(1).split('/').filter(Boolean).map(decodeURIComponent);}catch{parts=[];}
    const next=D.seasons.find(s=>s.id===parts[0])||D.seasons.find(s=>s.id===D.defaultSeason)||D.seasons.at(-1);
    const nextForm=next.forms.find(f=>f.id===parts[2])||next.forms[0];
    if(season!==next||form!==nextForm){query='';pairIndex=0;}
    season=next;form=nextForm;page=Object.hasOwn(pages,parts[1])?parts[1]:'cards';
    if(preview.open) preview.close();
    if(dlg.open) dlg.close();
    $('#nav').innerHTML=Object.entries(pages).map(([id,label])=>`<a href="${route(id)}" ${id===page?'aria-current="page"':''}>${label}</a>`).join('');
    document.title=pages[page]+' · '+season.label+' · 散樱乱武';
    app.innerHTML=banner()+(page==='cards'?library():page==='decks'?decks():page==='history'?history():'<div id="tool"></div>');
    if(page==='cards') {renderCards();const el=$('.roster-item.current');if(el)el.parentElement.scrollLeft=Math.max(0,el.offsetLeft-el.parentElement.offsetLeft-32);}
    if(page==='decks'){showSaved();paintGrid();}
    if(page==='lab'||page==='diy') window.FuruyoniTools.render(page,{D,season,form,esc,image,toast,cardStats,btn,options,go,registerPreview});
  }
  app.addEventListener('input',e=>{if(e.target.id==='query'){query=e.target.value.trim();renderCards();}if(e.target.id==='old-name')historySearch(e.target.value.trim());});
  app.addEventListener('change',e=>{
    if(e.target.id==='season')go(page,e.target.value);
    if(e.target.id==='records'){historyFilter.value=e.target.value;render();}
  });
  let held, consumedTouch;
  const cancelHold=()=>{clearTimeout(held?.timer);held=null;};
  const stopPreview=()=>{
    cancelHold();
    if(preview.open) preview.close();
  };
  document.addEventListener('pointerdown',e=>{
    stopPreview();
    consumedTouch=null;
    const target=previewTarget(e.target);
    if(!target || (e.button!==2 && e.pointerType!=='touch')) return;
    held={x:e.clientX,y:e.clientY,timer:setTimeout(()=>{
      held=null;
      if(!target.isConnected) return;
      if(e.pointerType==='touch') consumedTouch=target;
      enlarge(cardAt(target));
    },330)};
  });
  document.addEventListener('pointermove',e=>{
    if(held && Math.hypot(e.clientX-held.x,e.clientY-held.y)>10) cancelHold();
  });
  for(const event of ['pointerup','pointercancel']) window.addEventListener(event,stopPreview,true);
  window.addEventListener('scroll',cancelHold,true);
  window.addEventListener('blur',stopPreview);
  document.addEventListener('contextmenu',e=>{if(previewTarget(e.target))e.preventDefault();});
  document.addEventListener('click',async e=>{
    const t=e.target.closest('button');if(!t)return;
    try {
      if(e.detail && t===consumedTouch){consumedTouch=null;return;}
      if(t.hasAttribute('data-card-preview')) return showCard(cardAt(t));
      if(t.hasAttribute('data-card')){page==='decks'?toggleCard(+t.dataset.card):showCard(cardAt(t));return;}
      if('revision' in t.dataset){const {f,c}=detailCard,v=cardHistory(c)[+t.dataset.revision];window.FuruyoniTools.seed('diy',{f,c:v.c});dlg.close();go('diy');return;}
      if('form' in t.dataset){changeForm(t.dataset.form);return;}
      if('pair' in t.dataset){pairIndex=+t.dataset.pair;render();return;}
      if('mode' in t.dataset){const d=getDraft();if(+t.dataset.mode<d.forms.length)return toast('请先取消第三位女神');d.mode=+t.dataset.mode;pairIndex=0;render();return;}
      if('open' in t.dataset)return importDeck(saved()[+t.dataset.open].code);
      if('remove' in t.dataset){const s=saved();s.splice(+t.dataset.remove,1);localStorage.setItem('furuyoni.saved.v1',JSON.stringify(s));showSaved();return;}
      const a=t.dataset.act;
      if(a==='manual')return manual();
      if(a==='edit-card'||a==='test-card'){
        window.FuruyoniTools.seed(a==='edit-card'?'diy':'lab',detailCard);
        dlg.close();go(a==='edit-card'?'diy':'lab');return;
      }
      if(a==='build-here'){const d=getDraft();if(!d.forms.includes(form.id)){
        if(d.forms.length>=d.mode||d.forms.some(x=>lookup(x).base===form.base))return toast('当前构筑已选同一女神或已满');
        setForms(d,[...d.forms,form.id]);
      }go('decks');return;}
      if(a==='clear-pair'){const d=getDraft();delete d.decks[groupKey(activeGroup(d))];render();}
      if(a==='export-deck'){
        const d=getDraft(), group=activeGroup(d), selected=new Set(d.decks[groupKey(group)]||[]);
        const forms=group.map(lookup), cards=activeCards.filter(({f,c})=>selected.has(C.cardKey(f.id,c.id)));
        const title=$('#deckname').value.trim()||forms.map(f=>f.name).join(' · ');
        t.disabled=true;
        try {
          const blob=await CardPainter.deckImage(forms,cards,title,season.label);
          window.FuruyoniTools.download(blob,title.replace(/[<>:"/\\|?*]/g,'-')+'.png');
        } finally { t.disabled=false; }
        return;
      }
      if(a==='share'||a==='save'){
        const d=getDraft();if(d.forms.length!==d.mode)throw Error('请先选齐女神');
        const code=C.encode(D,d);$('#code').value=code;
        if(a==='save'){
          const name=$('#deckname').value.trim()||[season.label,...d.forms.map(id=>lookup(id).name)].join(' · ');
          localStorage.setItem('furuyoni.saved.v1',JSON.stringify([{code,name},...saved().filter(s=>s.code!==code)]));showSaved();toast('已保存卡组');
        }else{$('#code').select();toast('分享码已生成');}
      }
      if(a==='copy'){if(!$('#code').value)throw Error('请先生成分享码');$('#code').select();if(navigator.clipboard){await navigator.clipboard.writeText($('#code').value);toast('已复制');}else toast('分享码已选中，按 Ctrl+C 复制');}
      if(a==='import')importDeck($('#code').value);
    } catch(err){toast(err.message);}
  });
  if(!D?.seasons?.length){app.textContent='牌库数据加载失败';return;}
  window.addEventListener('hashchange',()=>{
    const previous={season,form,page};
    render();
    if(page!=='cards' || previous.page!=='cards' || season!==previous.season || form.base!==previous.form.base) window.scrollTo(0,0);
  });
  render();
})();
