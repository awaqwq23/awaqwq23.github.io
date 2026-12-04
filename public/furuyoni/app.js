(() => {
  'use strict';
  const D = window.FURUYONI, C = window.SakuraDecks;
  const $ = s => document.querySelector(s), app = $('#app'), dlg = $('#viewer');
  const esc = v => String(v ?? '').replace(/[&<>"']/g, s => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s]));
  const pages = {cards:'女神牌库', decks:'组卡工坊', history:'赛季沿革', diy:'自定义卡牌'};
  const kinds = {normal:'通常牌',special:'王牌',extra:'追加牌'};
  const editions=[...(D?.seasons||[])].reverse(), updates=[...(D?.updates||[])].reverse();
  for(const edition of editions) {
    const megumi=edition.forms.find(f=>f.id==='19_megumi_o');
    if(megumi) megumi.name='希（唐卓）';
  }
  const catalogueCards=[
    ...editions.flatMap(s=>s.forms.flatMap(f=>f.cards)),
    ...Object.values(D?.lines||{}).flatMap(rows=>rows.map(row=>row.c))
  ];
  let chineseThallya=false;
  try { chineseThallya=localStorage.getItem('furuyoni.thallya-names')==='zh'; } catch {}
  function setThallyaNames() {
    for(const card of catalogueCards)
      if(card.englishName) card.name=(chineseThallya?card.chineseName:card.englishName)||card.name;
  }
  const thallyaToggle=()=>`<button type="button" class="card-language" data-act="thallya-language" aria-label="切换萨莉娅牌名语言" title="切换萨莉娅牌名语言">${chineseThallya?'English':'中文牌名'}</button>`;
  setThallyaNames();
  for(const card of catalogueCards) {
    if(/^na_20_kanawe_o_p_[1-6](?:_|$)/.test(card.id)) card.type='任务牌';
    if(/^na_26_innealra_o[123]_f_[1-4](?:_|$)/.test(card.id)) card.type='命运牌';
  }
  let season, form, page, query='', pairIndex=0, activeCards=[], detailCard, timer;
  let cardZoom, exportBusy=false, previewTimer, previewRevision=0;
  const drafts = new Map(), historyFilter = {value:''};
  const deckFaces = new Map();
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
    if(item.change) return compareChange(item,true);
    preview.classList.remove('compare-preview');
    const {f,c}=item, face=preview.querySelector('.preview-face');
    face.innerHTML=c.fullFace&&c.image?image(c.image,c.name):
      `<canvas role="img" aria-label="${esc(c.name || '自定义卡牌')}"></canvas>`;
    if(!preview.open) preview.showModal();
    const canvas=face.querySelector('canvas');
    if(canvas) CardPainter.draw(canvas,c,c.author ?? f.name);
  }
  function banner() {
    return `<div class="edition"><div><span class="diamond"></span>${esc(season.label)}</div>${editions.length>1?`<label>切换赛季 <select id="season">${options(editions,season.id,'label')}</select></label>`:''}</div>`;
  }
  function getDraft() {
    if (!drafts.has(season.id)) drafts.set(season.id,{season:season.id,mode:2,forms:[],decks:{}});
    return drafts.get(season.id);
  }
  const lookup = id => season.forms.find(f=>f.id===id);
  const goddessName = f => f.name.split('（')[0];
  const formCode = f => f.id.split('_').at(-1).toUpperCase();
  const formTitle = f => f.name.match(/（(.+)）$/)?.[1] || f.name;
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
  const cardRules = c => [c.text,...CardPainter.recovery(c).map(([label,condition])=>label+'：'+condition)].filter(Boolean).join('\n');
  function addCard(f,c,picked=false,compact=false) {
    const i=activeCards.push({f,c})-1;
    const caption=esc(c.name);
    return `<button class="card ${picked?'picked':''} ${compact?'small':''}" data-card="${i}" aria-label="${caption}${picked?'，已选择':''}" ${compact?`aria-pressed="${picked}"`:''}><span class="face ${esc(c.kind)}${['命运牌','变形牌'].includes(c.type)?' landscape':''}">${c.fullFace?image(c.image,c.name):`<canvas data-paint="${i}" aria-label="${caption}"></canvas>`}${picked?'<i class="tick">✓</i>':''}</span><span class="caption"><strong>${caption}</strong><small>${esc(c.extraType || c.type || kinds[c.kind])}</small></span></button>`;
  }
  function paintGrid() {
    if (observer) observer.disconnect();
    captionObserver.disconnect();
    observer = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) {
        const node=entry.target, item=activeCards[+node.dataset.paint];observer.unobserve(node);
        if(item) CardPainter.draw(node,item.c,item.f.name,330);
      }
    },{rootMargin:'350px'});
    app.querySelectorAll('[data-paint]').forEach(node=>observer.observe(node));
    app.querySelectorAll('.card .caption').forEach(node=>captionObserver.observe(node));
  }
  function paintDeckGrid() {
    observer?.disconnect();
    for(const node of app.querySelectorAll('.deck-main [data-paint]')) {
      const {f,c}=activeCards[+node.dataset.paint];
      const key=C.cardKey(season.id,C.cardKey(f.id,c.id));
      const cached=deckFaces.get(key);
      deckFaces.delete(key);
      deckFaces.set(key,cached||node);
      if(cached) node.replaceWith(cached);
      else CardPainter.draw(node,c,f.name,330,true).catch(()=>{
        if(deckFaces.get(key)===node) deckFaces.delete(key);
        return CardPainter.draw(node,c,f.name,330);
      });
      if(deckFaces.size>48) deckFaces.delete(deckFaces.keys().next().value);
    }
    app.querySelectorAll('.deck-main .card .caption').forEach(node=>captionObserver.observe(node));
  }
  let observer;
  const captionObserver=new ResizeObserver(entries=>{
    for(const {target} of entries) {
      for(const label of target.children) {
        label.style.fontSize='';
        const width=label.clientWidth, textWidth=label.scrollWidth;
        if(width && textWidth>width) {
          const size=parseFloat(getComputedStyle(label).fontSize);
          label.style.fontSize=`${Math.floor(size*(width-1)/textWidth*10)/10}px`;
        }
      }
    }
  });
  function showCard(item) {
    if(!item) return;
    if(item.change) return compareChange(item,false);
    const {f,c}=item;
    const edit=page==='diy'?'':btn('用此牌制卡','edit-card','primary');
    const recovery=CardPainter.recovery(c).map(([label,condition])=>`<dt>${label}</dt><dd class="rules">${esc(condition)}</dd>`).join('');
    modal(`<div class="card-detail"><div class="enlarged"><canvas id="large-face" data-card-preview></canvas><details><summary>查看立绘</summary>${image(c.art||c.image,c.name)}${c.officialFace?.url?`<a target="_blank" rel="noopener" href="${esc(c.officialFace.url)}">查看该版原始牌面</a>`:''}</details></div><article><span class="eyebrow">${esc(c.author ?? f.name)}　/　${esc(kinds[c.kind])}</span><h2>${esc(c.name || '自定义卡牌')}</h2><p class="meta">${esc([c.type,cardStats(c)].filter(Boolean).join('　'))}</p><p class="rules">${esc(c.text)}</p>${recovery?`<dl class="card-recovery">${recovery}</dl>`:''}${edit}</article></div>`);
    CardPainter.draw($('#large-face'),c,c.author ?? f.name);
    registerPreview($('#large-face'),()=>item);
    detailCard=item;
  }
  function compareChange(item,held){
    const {f,change}=item;
    const columns=[['before','改动前'],['after','改动后']];
    const html=`<div class="change-compare">${columns.map(([side,title])=>{
      const version=change[side];
      return `<figure><figcaption>${title}${version?' · '+esc(version.label):''}</figcaption>${version?`<h3>${esc(version.c.name)}</h3><canvas data-version="${side}" ${held?'':'data-card-preview'} role="img" aria-label="${esc(version.c.name)}"></canvas>${held?'':`<button data-use-version="${side}">用此版制卡</button>`}`:'<p class="empty">没有前一版卡图</p>'}</figure>`;
    }).join('')}</div>`;
    const container=held?preview:dlg;
    if(held){
      preview.classList.add('compare-preview');
      preview.querySelector('.preview-face').innerHTML=html;
      if(!preview.open) preview.showModal();
    }else{
      detailCard=item;
      modal(html);
    }
    for(const canvas of container.querySelectorAll('[data-version]')){
      const c=change[canvas.dataset.version].c;
      CardPainter.draw(canvas,c,f.name,held?520:640);
      if(!held) registerPreview(canvas,()=>({f,c}));
    }
  }
  const guides={
    '20':{
      title:'叶慧 · 构想与剧情地图',source:'59',
      steps:[
        ['准备构想','用牌效果选择一张任务牌及其普通面或注入意志面，从虚或我方装取一个结晶放到起点。换成新的构想会清掉旧进度。'],
        ['推进并达成','每个回合结束时检查本回合是否满足牌面条件。满足就向右推进一格，抵达末格后达成构想，并沿剧情地图选一条路。'],
        ['选择路线','普通面走普通路线，注入意志面走试炼路线。当前节点没有匹配的路线时，假面留在原处。达成前先看下一格需要哪一面。'],
        ['看落点效果','红色打对方 1 命，紫色可以做一次基本动作，绿色把一张我方盖牌放回牌库底。停在黄色时，攻击牌产生的攻击获得命伤害 +1。走到终幕就获胜。']
      ]
    },
    '23':{
      title:'安歧那 · 投资券与资金流',source:'65',
      steps:[
        ['先看市价','初始市价为 2。市价 1、2、3、4 依次对应虚、装、气、命。资金流最多放 5 枚结晶，资本等于我方装、气和资金流的结晶总数。'],
        ['用投资券','重组前或自主阶段开始时可以投资。选弃牌中的投资券通常牌转为盖牌，或把已使用的投资券王牌转回未使用。每处理一张，从市价对应的我方区域移一枚结晶到资金流，成功后市价 +1。'],
        ['再做回收','自主阶段开始、投资处理完后，可以回收一次。先从资金流移一枚结晶到虚，再从当前市价对应的对方区域拿一枚到我方装。装已满时移到虚。成功取到结晶后，市价 -2。'],
        ['市价为 1','投资和回收都从公共虚取晶。回收是移动结晶。使用改写投资或回收步骤的卡牌时，按那张牌的说明结算。']
      ]
    },
    '26':{
      title:'造物 · 共鸣与命运轮转',source:'71',
      steps:[
        ['开局排命运','把 F1 至 F4 依次放在过去、现在、未来、尚未看到四个位置。选过去、现在或未来这个形态是在构筑时完成的。'],
        ['触发共鸣','除自己的首回合外，己方主要阶段开始时手牌恰好有 3 张，就会共鸣。写有“共鸣”的卡牌也能触发。'],
        ['结算再移动','过去形态结算过去的牌，现在形态结算现在的牌，未来形态结算未来的牌。把结算的牌移到尚未看到，其余牌向左补空位，原来的尚未看到补到未来。'],
        ['干涉与纠缠','对手正常打出带对应、全力等副类别的牌并结算后，可以把你的过去移到尚未看到。这次只移动。展开「造物诺伦神」时翻到纠缠面，展开结束后翻回；「雨露霜雪」按牌文结算命运效果，不推进轮转。']
      ]
    }
  };
  function cardSupplements(owner, collapsible=false) {
    const pictures=owner.supplements||[];
    if(!pictures.length) return '';
    const grid=`<div class="supplement-grid">${pictures.map(({title,image:src})=>`<figure><figcaption>${esc(title)}</figcaption><a href="${esc(src)}" target="_blank" rel="noopener">${image(src,title)}</a></figure>`).join('')}</div>`;
    return collapsible?`<details class="card-supplements"><summary>说明书与附加组件</summary>${grid}</details>`:
      `<section class="panel card-supplements" id="card-supplements"><h2>说明书与附加组件</h2>${grid}</section>`;
  }
  function mechanismGuide(){
    const guide=guides[form.base];
    if(!guide) return '';
    return `<section class="panel mechanism-guide" id="mechanism"><h2>${guide.title}</h2><ol>${guide.steps.map(([label,rule])=>`<li><strong>${label}</strong><p>${rule}</p></li>`).join('')}</ol><p><a href="https://bakafire.main.jp/furuyoni/na/dl/furuyoni_comprehensive_rule.pdf#page=${guide.source}" target="_blank" rel="noopener">官方新幕综合规则</a></p></section>`;
  }
  function library() {
    const art = form.portrait || form.cards.find(c=>c.art)?.art || '';
    const groups=goddessGroups(), roster=[...groups.values()].map(([original])=>original), variants=groups.get(form.base);
    return `<section class="hero">${art?`<img class="hero-art" src="${esc(art)}" alt="">`:''}<div class="orbit"></div><div class="hero-content"><p class="eyebrow"><i></i>女神牌谱　/　${esc(season.label)}</p><h1>${esc(form.name)}</h1><p class="hero-trait">${esc(form.trait || '女神卡牌')}</p><div class="actions">${btn('查看说明书','manual','light')}${btn('加入构筑','build-here','ghost')}</div></div></section>
    <section class="roster-box"><div class="heading"><h2>女神一览</h2><span>${roster.length} 位女神</span></div><div class="roster">${roster.map(f=>`<a class="roster-item ${f.base===form.base?'current':''}" href="${route('cards',season.id,f.id)}">${f.thumb||f.portrait?image(f.thumb||f.portrait,''):`<i>${esc(f.name.slice(0,1))}</i>`}<span>${esc(goddessName(f))}</span></a>`).join('')}</div></section>
    <section><div class="heading"><h2>${esc(form.name)}的卡牌</h2><div class="card-tools">${form.base==='11'?thallyaToggle():''}<label class="search">⌕ <input id="query" value="${esc(query)}" placeholder="搜索本赛季牌名或效果" aria-label="搜索本赛季牌名或效果"></label>${zoomControls()}</div></div>
    <nav class="tabs form-tabs" aria-label="女神形态">${variants.map(f=>`<a href="${route('cards',season.id,f.id)}"${f.id===form.id?' aria-current="page"':''} title="${esc(f.name)}">${image(f.thumb||f.portrait,'','choice-avatar')}<span>${esc(formTitle(f))}</span></a>`).join('')}</nav><div id="cards"></div></section>${cardSupplements(form)}${mechanismGuide()}`;
  }
  function renderCards() {
    activeCards=[];
    const groups={normal:[],special:[],extra:[]}, seen=new Set();
    for(const f of query?season.forms:[form]) for(const c of f.cards) {
      if(seen.has(c.id) || (query && ![c.name,c.originalName,c.englishName,c.chineseName,cardRules(c),f.name,c.type].join(' ').includes(query))) continue;
      seen.add(c.id);
      groups[c.kind].push(addCard(f,c));
    }
    $('#cards').innerHTML=Object.entries(groups).filter(([,cards])=>cards.length).map(([kind,cards])=>
      `<section class="card-row${!query&&form.base==='26'&&kind==='extra'?' fortune-row':''}"><h3>${!query&&form.base==='26'&&kind==='extra'?'命运牌':kinds[kind]}</h3><div class="grid">${cards.join('')}</div></section>`
    ).join('') || '<p class="empty">没有找到符合条件的卡牌</p>';
    for(const section of app.querySelectorAll('#mechanism, #card-supplements')) section.hidden=Boolean(query);
    paintGrid();
  }
  function manual() {
    const m=form.manual;
    let rows=Array.isArray(m)?m:[m];
    if(['01','02','03','04'].includes(form.base)){
      const rec=season.id.startsWith('re-');
      rows=[
        ...rows.filter(row=>row?.text||row?.image),
        {url:rec?'https://furuyoni.sekiseiro.com/re/rules/dl/saien_rulebook.pdf':'https://bakafire.main.jp/furuyoni/na/dl/furuyoni_rulebook.pdf',title:'基本套装规则书（官方 PDF）'},
        {url:rec?'https://furuyoni.sekiseiro.com/re/rules/comprehensive-rule/':'https://bakafire.main.jp/furuyoni/na/dl/furuyoni_comprehensive_rule.pdf',title:'综合规则（官方）'}
      ];
      if(rec) rows.push({url:'https://furuyoni.sekiseiro.com/re/megami/',title:'再演女神介绍（官方）'});
    }
    modal(`<article class="manual"><span class="eyebrow">女神说明书　/　${esc(season.label)}</span><h2>${esc(form.name)}</h2><p class="rules">${esc(form.trait)}</p>${rows.filter(Boolean).map(v=>typeof v==='string'?(v.startsWith('https://')?`<p><a href="${esc(v)}" target="_blank" rel="noopener">阅读完整规则</a></p>`:`<p class="rules">${esc(v)}</p>`):`${v.title&&!v.url?`<h3>${esc(v.title)}</h3>`:''}${v.text?`<p class="rules">${esc(v.text)}</p>`:''}${image(v.image,'说明书')}${v.url?`<p><a href="${esc(v.url)}" target="_blank" rel="noopener">${esc(v.title||'阅读完整规则')}</a></p>`:''}`).join('')}</article>`);
  }
  function pairsOf(d) { return C.pairs(d.forms); }
  const activeGroup = d => pairsOf(d)[pairIndex] || d.forms.slice(0,2);
  const groupKey = ids => JSON.stringify(ids);
  const exportable = d => pairsOf(d).some(duo=>d.decks[groupKey(duo)]?.length);
  function deckPool(ids) {
    const seen=new Set();
    return ids.map(id=>{
      const f=lookup(id);
      const cards=f.cards.filter(c=>{
        if(c.kind==='extra'||seen.has(c.id)) return false;
        seen.add(c.id);
        return true;
      });
      return {f,cards};
    });
  }
  function deckPanels(d) {
    const pairs=pairsOf(d);
    return (pairs.length?pairs:[d.forms]).filter(group=>group.length).map(group=>{
      const selected=new Set(d.decks[groupKey(group)]||[]), pool=deckPool(group);
      return {
        forms:pool.map(({f})=>f),
        cards:pool.flatMap(({f,cards})=>cards.filter(c=>selected.has(C.cardKey(f.id,c.id))).map(c=>({f,c})))
      };
    });
  }
  function deckCounts(selected) {
    const count=kind=>activeCards.filter(({f,c})=>c.kind===kind&&selected.includes(C.cardKey(f.id,c.id))).length;
    return `通常牌 ${count('normal')}/7　王牌 ${count('special')}/3`;
  }
  function zoomControls() {
    return `<div class="card-zoom"><button type="button" data-zoom="-10" aria-label="缩小卡牌">−</button><label><input type="number" id="card-zoom" min="50" max="200" step="5" value="${cardZoom?.percent??100}" aria-label="卡牌比例">%</label><button type="button" data-zoom="10" aria-label="放大卡牌">+</button></div>`;
  }
  function applyCardZoom() {
    app.classList.toggle('card-size-fixed',Boolean(cardZoom));
    if(cardZoom) app.style.setProperty('--card-width',`${cardZoom.base*cardZoom.percent/100}px`);
    else app.style.removeProperty('--card-width');
    const input=$('#card-zoom');
    if(input) input.value=cardZoom?.percent??100;
  }
  function setCardZoom(value) {
    const base=cardZoom?.base??app.querySelector('.grid .card')?.getBoundingClientRect().width;
    if(!base||!String(value).trim()||!Number.isFinite(Number(value))) return applyCardZoom();
    const percent=Math.min(200,Math.max(50,Math.round(Number(value))));
    cardZoom={base,percent};
    applyCardZoom();
  }
  function refreshDeckPreview() {
    clearTimeout(previewTimer);
    const target=$('#deck-preview'), revision=++previewRevision;
    if(!target) return;
    const d=getDraft(), panels=deckPanels(d), seasonLabel=season.label, name=d.name||'';
    if(!panels.some(panel=>panel.cards.length)) {
      target.textContent='选牌后显示卡组图片。';
      return;
    }
    if(!target.querySelector('canvas')) target.textContent='正在生成预览…';
    previewTimer=setTimeout(async()=>{
      try {
        const scale=Math.min(1,Math.max(.5,target.clientWidth/1900));
        const canvas=await CardPainter.deckCanvas(panels,seasonLabel,name,scale);
        if(revision!==previewRevision||!target.isConnected) return;
        canvas.setAttribute('role','img');
        canvas.setAttribute('aria-label','当前卡组图片预览');
        target.replaceChildren(canvas);
      } catch(err) {
        if(revision===previewRevision&&target.isConnected) target.textContent=err.message;
      }
    },110);
  }
  function updateDeckCards(d) {
    const selected=d.decks[groupKey(activeGroup(d))]||[];
    for(const button of app.querySelectorAll('.deck-main .card')) {
      const {f,c}=activeCards[+button.dataset.card];
      const picked=selected.includes(C.cardKey(f.id,c.id));
      button.classList.toggle('picked',picked);
      button.setAttribute('aria-pressed',String(picked));
      button.setAttribute('aria-label',c.name+(picked?'，已选择':''));
      const tick=button.querySelector('.tick');
      if(picked&&!tick) button.querySelector('.face').insertAdjacentHTML('beforeend','<i class="tick">✓</i>');
      if(!picked&&tick) tick.remove();
    }
    $('#deck-counts').textContent=deckCounts(selected);
    $('[data-act="export-deck"]').disabled=exportBusy||!exportable(d);
    refreshDeckPreview();
  }
  function choiceTable(d) {
    const columns=['O','A1','A2','AA1'].filter(code=>season.forms.some(f=>formCode(f)===code));
    const makeButton=f=>`<button type="button" class="${d.forms.includes(f.id)?'selected':''}" data-form="${esc(f.id)}" aria-pressed="${d.forms.includes(f.id)}" aria-label="${esc(f.name)}" title="${esc(f.name)}">${image(f.thumb||f.portrait,'','choice-avatar')}<span>${esc(formTitle(f))}</span></button>`;
    const rows=[...goddessGroups().values()].map(variants=>{
      const byCode=new Map(variants.map(f=>[formCode(f),f]));
      const cells=byCode.has('O1')?
        `<td colspan="${columns.length}"><div class="choice-forms">${variants.map(makeButton).join('')}</div></td>`:
        columns.map(code=>`<td>${byCode.has(code)?makeButton(byCode.get(code)):''}</td>`).join('');
      return `<tr class="choice-row"><th scope="row">${esc(goddessName(variants[0]))}</th>${cells}</tr>`;
    });
    const caption=season.forms.some(f=>formCode(f)==='O1')?'<caption>造物的称号从左到右对应 O1、O2、O3</caption>':'';
    return `<div class="choice-list"><table class="choices">${caption}<thead><tr><th scope="col">女神</th>${columns.map(code=>`<th scope="col">${code}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
  }
  function decks() {
    activeCards=[];
    const d=getDraft(), duos=pairsOf(d), group=activeGroup(d), selected=d.decks[groupKey(group)]||[];
    const galleries=deckPool(group).map(({f,cards})=>
      `<section class="deck-goddess"><h3>${esc(f.name)}</h3>${['normal','special'].map(kind=>
        `<section class="deck-kind"><h4>${kinds[kind]}</h4><div class="grid compact">${cards.filter(c=>c.kind===kind).map(c=>addCard(f,c,selected.includes(C.cardKey(f.id,c.id)),true)).join('')}</div></section>`
      ).join('')}${cardSupplements(f,true)}</section>`
    ).join('');
    const zoom=zoomControls();
    const imagePreview='<section class="deck-preview-box"><h3>卡组图片预览</h3><div id="deck-preview" aria-live="polite">选牌后显示卡组图片。</div></section>';
    return `<div class="page-title"><span class="eyebrow">${esc(season.label)}</span><h1>组卡工坊</h1></div><div class="builder-layout"><aside class="panel"><h2>选择女神</h2><div class="tabs">${[2,3].map(n=>`<button data-mode="${n}" class="${d.mode===n?'active':''}">${n===2?'双':'三'}女神</button>`).join('')}</div>${choiceTable(d)}</aside><section class="panel deck-main"><div class="heading"><h2>构筑牌组</h2><div class="deck-toolbar"><span>${d.forms.length} / ${d.mode} 位女神</span>${group.some(id=>lookup(id)?.base==='11')?thallyaToggle():''}${group.length?zoom:''}</div></div>${group.length?`${duos.length>1?`<div class="tabs wrap">${duos.map((p,i)=>`<button data-pair="${i}" class="${i===pairIndex?'active':''}">${p.map(x=>esc(lookup(x).name)).join(' · ')}</button>`).join('')}</div>`:''}<div class="heading"><b id="deck-counts">${deckCounts(selected)}</b><div class="actions">${btn('清空本组','clear-pair')}<button type="button" data-act="export-deck" class="primary" ${exportable(d)&&!exportBusy?'':'disabled'}>导出卡组图片</button></div></div><p class="hint">点击选牌，按住右键查看大图。</p>${galleries}${imagePreview}`:'<p class="empty">请先选择女神</p>'}</section></div>
    <section class="panel share"><div class="heading"><h2>保存与分享</h2></div><div class="actions"><input id="deckname" maxlength="50" placeholder="卡组名称（选填）" aria-label="卡组名称" value="${esc(d.name||'')}">${btn('保存卡组','save','primary')}${btn('生成分享码','share')}</div><div class="actions"><input id="code" placeholder="粘贴分享码" aria-label="分享码" spellcheck="false">${btn('导入卡组','import')}${btn('复制','copy')}</div><div id="saved"></div></section>`;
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
    updateDeckCards(d);
  }
  function historyChanges(changes) {
    const groups=new Map();
    for(const {before,after} of changes){
      const id=after.c.id.split('_').slice(1,4).join('_'),base=after.c.id.split('_')[1];
      const f=lookup(id)||editions.flatMap(s=>s.forms).find(f=>f.id===id)||season.forms.find(f=>f.base===base)||form;
      if(!groups.has(f.base)) groups.set(f.base,{f,buttons:[]});
      const index=activeCards.push({f,c:after.c,change:{before,after}})-1;
      groups.get(f.base).buttons.push(`<button data-card="${index}" title="${esc(after.label)}">${esc(after.c.name)}</button>`);
    }
    return [...groups.values()].map(({f,buttons})=>
      `<section class="change-goddess"><h3>${image(f.thumb||f.portrait,'')}${esc(goddessName(f))}</h3><div class="actions">${buttons.join('')}</div></section>`
    ).join('');
  }
  const changeAt=(rows,i)=>({before:rows[i-1],after:rows[i]});
  function historySearch(value) {
    const box=$('#history-results');activeCards.length=Number(box.dataset.offset||activeCards.length);box.dataset.offset=activeCards.length;
    if(!value){box.innerHTML='';return;}
    const matches=Object.values(D.lines||{}).filter(rows=>rows.some(v=>v.c.name.includes(value)));
    box.innerHTML=historyChanges(matches.flatMap(rows=>rows.map((_,i)=>changeAt(rows,i))))||'<p class="empty">未找到相关改版记录</p>';
  }
  function updateCards(update) {
    const label=update.versionLabel||update.title||'';
    const match=label.match(/(?:S|赛季\s*)(\d+(?:[-.]\d+)?)/i);
    if(!match)return '';
    const version=(/再演/.test(label)?'再演':'新幕')+' S'+match[1].replace('.','-');
    const found=Object.values(D.lines||{}).flatMap(rows=>rows.flatMap((entry,i)=>entry.label===version?[changeAt(rows,i)]:[]));
    if(!found.length)return '';
    return `<details class="history-list"><summary>本季卡牌改动（${found.length}）</summary>${historyChanges(found)}</details>`;
  }
  function history() {
    activeCards=[];
    return `<div class="page-title"><span class="eyebrow">版本档案</span><h1>赛季沿革</h1></div><section class="panel history-search"><div class="heading"><h2>卡牌改版记录</h2><input type="search" id="old-name" placeholder="输入新版或旧版牌名" aria-label="查找历史牌名"></div><div id="history-results"></div></section><section class="panel"><label>选择记录 <select id="records"><option value="">全部赛季</option>${updates.map((u,i)=>`<option value="${i}" ${String(i)===historyFilter.value?'selected':''}>${esc(u.title)}</option>`).join('')}</select></label><ol class="timeline">${updates.filter((_,i)=>!historyFilter.value||String(i)===historyFilter.value).map(u=>`<li><small>${esc(u.date)}</small><h2>${esc(u.title)}</h2><p>${esc(u.text)}</p>${updateCards(u)}${u.url?`<a href="${esc(u.url)}" target="_blank" rel="noopener">查看原始记录</a>`:''}</li>`).join('')}</ol></section>`;
  }
  function render() {
    let parts;try{parts=location.hash.slice(1).split('/').filter(Boolean).map(decodeURIComponent);}catch{parts=[];}
    const next=editions.find(s=>s.id===parts[0])||editions[0];
    const nextForm=next.forms.find(f=>f.id===parts[2])||next.forms[0];
    const choiceScroll=season===next&&page==='decks'?$('.choice-list')?.scrollTop||0:0;
    if(season!==next||form!==nextForm){query='';pairIndex=0;}
    const lastPage=page;
    season=next;form=nextForm;page=Object.hasOwn(pages,parts[1])?parts[1]:'cards';
    if(lastPage!==page) cardZoom=null;
    if(page==='decks'&&lastPage!=='decks') CardPainter.preloadFrames?.();
    if(preview.open) preview.close();
    if(dlg.open) dlg.close();
    $('#nav').innerHTML=Object.entries(pages).map(([id,label])=>`<a href="${route(id)}" ${id===page?'aria-current="page"':''}>${label}</a>`).join('');
    document.title=pages[page]+' · '+season.label+' · 散樱乱武';
    captionObserver.disconnect();
    app.classList.toggle('deck-page',page==='decks');
    app.innerHTML=banner()+(page==='cards'?library():page==='decks'?decks():page==='history'?history():'<div id="tool"></div>');
    applyCardZoom();
    if(page==='cards') renderCards();
    if(page==='decks'){$('.choice-list').scrollTop=choiceScroll;showSaved();paintDeckGrid();}
    refreshDeckPreview();
    if(page==='diy') window.FuruyoniTools.render({season,form,esc,toast,options,registerPreview});
  }
  app.addEventListener('input',e=>{
    if(e.target.id==='query'){query=e.target.value.trim();renderCards();}
    if(e.target.id==='old-name') historySearch(e.target.value.trim());
    if(e.target.id==='deckname'){getDraft().name=e.target.value;refreshDeckPreview();}
  });
  app.addEventListener('change',e=>{
    if(e.target.id==='season')go(page,e.target.value);
    if(e.target.id==='records'){historyFilter.value=e.target.value;render();}
    if(e.target.id==='card-zoom') setCardZoom(e.target.value);
  });
  app.addEventListener('keydown',e=>{
    if(e.target.id==='card-zoom'&&e.key==='Enter'){e.preventDefault();setCardZoom(e.target.value);}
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
      if('useVersion' in t.dataset){
        const {f,change}=detailCard;
        window.FuruyoniTools.seed('diy',{f,c:change[t.dataset.useVersion].c});
        dlg.close();go('diy');return;
      }
      if('form' in t.dataset){changeForm(t.dataset.form);return;}
      if('zoom' in t.dataset){setCardZoom((cardZoom?.percent??100)+Number(t.dataset.zoom));return;}
      if('pair' in t.dataset){pairIndex=+t.dataset.pair;render();return;}
      if('mode' in t.dataset){const d=getDraft();if(+t.dataset.mode<d.forms.length)return toast('请先取消第三位女神');d.mode=+t.dataset.mode;pairIndex=0;render();return;}
      if('open' in t.dataset)return importDeck(saved()[+t.dataset.open].code);
      if('remove' in t.dataset){const s=saved();s.splice(+t.dataset.remove,1);localStorage.setItem('furuyoni.saved.v1',JSON.stringify(s));showSaved();return;}
      const a=t.dataset.act;
      if(a==='thallya-language'){
        chineseThallya=!chineseThallya;
        try { localStorage.setItem('furuyoni.thallya-names',chineseThallya?'zh':'en'); } catch {}
        setThallyaNames();
        deckFaces.clear();
        render();
        app.querySelector('[data-act="thallya-language"]')?.focus({preventScroll:true});
        return;
      }
      if(a==='manual')return manual();
      if(a==='edit-card'){
        window.FuruyoniTools.seed('diy',detailCard);
        dlg.close();go('diy');return;
      }
      if(a==='build-here'){const d=getDraft();if(!d.forms.includes(form.id)){
        if(d.forms.length>=d.mode||d.forms.some(x=>lookup(x).base===form.base))return toast('当前构筑已选同一女神或已满');
        setForms(d,[...d.forms,form.id]);
      }go('decks');return;}
      if(a==='clear-pair'){const d=getDraft();delete d.decks[groupKey(activeGroup(d))];updateDeckCards(d);}
      if(a==='export-deck'){
        const d=getDraft(), label=(d.name||'').trim();
        if(exportBusy||!exportable(d)) return;
        const title=label||d.forms.map(id=>lookup(id).name).join(' · ');
        const panels=deckPanels(d);
        exportBusy=true;
        t.disabled=true;
        try {
          const blob=await CardPainter.deckImage(panels,season.label,label);
          window.FuruyoniTools.download(blob,title.replace(/[<>:"/\\|?*]/g,'-')+'.png');
        } finally {
          exportBusy=false;
          const button=$('[data-act="export-deck"]');
          if(button) button.disabled=!exportable(getDraft());
        }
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
    const previous={season,page,scroll:window.scrollY};
    render();
    window.scrollTo({top:page===previous.page&&season===previous.season?previous.scroll:0,behavior:'instant'});
  });
  render();
})();
