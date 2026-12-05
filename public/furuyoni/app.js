(() => {
  'use strict';
  const D = window.FURUYONI, C = window.SakuraDecks;
  const $ = s => document.querySelector(s), app = $('#app'), dlg = $('#viewer');
  const esc = v => String(v ?? '').replace(/[&<>"']/g, s => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s]));
  const pages = {cards:'女神牌库', decks:'组卡工坊', guides:'攻略', history:'赛季沿革', diy:'自定义卡牌'};
  const kinds = {normal:'通常牌',special:'王牌',extra:'追加牌'};
  const editions=[...(D?.seasons||[])].filter(s=>!s.archive).reverse(), deckEditions=[...editions,...(D?.seasons||[]).filter(s=>s.archive)], updates=[...(D?.updates||[])].reverse();
  for(const edition of deckEditions) {
    const megumi=edition.forms.find(f=>f.id==='19_megumi_o');
    if(megumi) megumi.name='希（唐棹）';
    const kamuwi=edition.forms.find(f=>f.id==='21_kamuwi_o');
    if(kamuwi) kamuwi.name='神威（神居）';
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
  const route = (p, s=season.id, f='') => '#/' + [p!=='decks'&&D.seasons.find(a=>a.id===s)?.archive?editions[0].id:s,p,f].filter(Boolean).map(encodeURIComponent).join('/');
  const go = (p,s,f) => { location.hash=route(p,s,f); };
  const image = (url, alt='', cls='') => url ? `<img src="${esc(url)}"${CardPainter.artFallback(url)?` data-art-fallback="${esc(CardPainter.artFallback(url))}"`:''} alt="${esc(alt)}" class="${cls}" loading="lazy" decoding="async">` : '';
  document.addEventListener('error',event=>{
    const img=event.target;
    if(img instanceof HTMLImageElement&&img.dataset.artFallback){
      const fallback=img.dataset.artFallback;delete img.dataset.artFallback;img.src=fallback;
    }
  },true);
  const btn = (label, action, cls='soft') => `<button class="${cls}" data-act="${action}">${esc(label)}</button>`;
  const options = (items,current,prop='name') => items.map(x=>`<option value="${esc(x.id)}"${x.id===current?' selected':''}>${esc(x[prop])}</option>`).join('');
  function toast(msg) { $('#status').textContent=msg; clearTimeout(timer); timer=setTimeout(()=>$('#status').textContent='',4200); }
  function modal(html,title='卡牌与规则详情') { $('#detail').innerHTML=html; dlg.setAttribute('aria-label',title); if(!dlg.open) dlg.showModal(); }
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
    return `<div class="edition"><div><span class="diamond"></span>${esc(season.label)}</div>${editions.length>1?`<label>切换赛季 <select id="season">${options(page==='decks'?deckEditions:editions,season.id,'label')}</select></label>`:''}</div>`;
  }
  function getDraft() {
    if (!drafts.has(season.id)) drafts.set(season.id,{season:season.id,mode:2,forms:[],decks:{}});
    return drafts.get(season.id);
  }
  const lookup = id => season.forms.find(f=>f.id===id);
  const goddessName = f => f.base==='21'?'神居':f.name.split('（')[0];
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
    const {damage,cost}=CardPainter.printedFields(c);
    return [c.range && '距离 '+c.range, damage && '伤害 '+damage, cost && '消耗 '+cost, c.charge!=='' && c.charge!=null && '纳 '+c.charge].filter(Boolean).join('　');
  }
  const cardRules = c => [c.text,...CardPainter.recovery(c).map(([label,condition])=>label+'：'+condition)].filter(Boolean).join('\n');
  function cardFace(c,i,picked=false) {
    return `<span class="face ${esc(c.kind)}${['命运牌','变形牌'].includes(c.type)?' landscape':''}">${c.fullFace?image(c.image,c.name):`<canvas data-paint="${i}" aria-label="${esc(c.name)}"></canvas>`}${picked?'<i class="tick">✓</i>':''}</span>`;
  }
  function addCard(f,c,picked=false,compact=false) {
    const i=activeCards.push({f,c})-1;
    const caption=esc(c.name);
    return `<button class="card ${picked?'picked':''} ${compact?'small':''}" data-card="${i}" aria-label="${caption}${picked?'，已选择':''}" ${compact?`aria-pressed="${picked}"`:''}>${cardFace(c,i,picked)}<span class="caption"><strong>${caption}</strong><small>${esc(c.extraType || c.type || kinds[c.kind])}</small></span></button>`;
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
    const {entries,other}=cardReviews(c);
    const cardGuide=c.lineage?`<section class="detail-reviews"><h3>单卡攻略</h3>${entries.map(reviewText).join('')||'<p class="meta">此牌版暂无署名教学。</p>'}${other.map(v=>`<details class="detail-version"><summary>${esc(v.label)}牌面 · ${esc(v.c.name)}（${v.entries.length} 条）</summary><div class="detail-version-body"><canvas role="img" aria-label="${esc(v.c.name)}历史牌面" data-version-id="${esc(v.c.id)}"></canvas><div>${v.entries.map(reviewText).join('')}</div></div></details>`).join('')}<a href="${route('guides',season.archive?'re-s1-2':season.id,f.id)}/card-${encodeURIComponent(c.id)}">查看角色攻略和构筑</a></section>`:'';
    const recovery=CardPainter.recovery(c).map(([label,condition])=>`<dt>${label}</dt><dd class="rules">${esc(condition)}</dd>`).join('');
    modal(`<div class="card-detail"><div class="enlarged">${c.fullFace?`<img id="large-face" data-card-preview src="${esc(c.image)}" alt="${esc(c.name)}原始牌面">${commonsCredit(c)}`:`<canvas id="large-face" data-card-preview></canvas><details><summary>查看立绘</summary>${image(c.art||c.image,c.name)}${c.officialFace?.url?`<a target="_blank" rel="noopener" href="${esc(c.officialFace.url)}">查看该版原始牌面</a>`:''}</details>`}</div><article><span class="eyebrow">${esc(c.author ?? f.name)}　/　${esc(kinds[c.kind])}</span><h2>${esc(c.name || '自定义卡牌')}</h2><p class="meta">${esc([c.type,cardStats(c)].filter(Boolean).join('　'))}</p><p class="rules">${esc(c.text)}</p>${recovery?`<dl class="card-recovery">${recovery}</dl>`:''}${ruleTexts(f,c)}${cardGuide}</article></div>`);
    if(!c.fullFace) CardPainter.draw($('#large-face'),c,c.author ?? f.name);
    for(const details of dlg.querySelectorAll('.detail-version')){
      details.addEventListener('toggle',()=>{
        if(!details.open)return;
        const canvas=details.querySelector('canvas');
        const version=other.find(v=>v.c.id===canvas.dataset.versionId);
        CardPainter.draw(canvas,version.c,f.name,420);
      },{once:true});
    }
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
  function cardSupplements(owner, collapsible=false) {
    const pictures=owner.supplements||[];
    const scope=season.id.startsWith('re-')?'re':'na';
    const supplied=(window.FuruyoniCharacterManuals?.byForm[owner.id]||[]).filter(r=>r.scope==='all'||r.scope===scope);
    const manual=Array.isArray(owner.manual)?owner.manual:[owner.manual];
    const translations=window.FuruyoniCharacterManuals?.zh||{};
    const added=[...(translations[scope+':'+owner.base]||[]),...(translations[scope+':'+owner.id]||[])];
    const rows=[...manual.filter(Boolean).map(r=>typeof r==='string'?(r.startsWith('https://')?{url:r}:{text:r}):r),...added,...supplied];
    const visiblePictures=pictures.filter(p=>!rows.some(r=>r.replacesSupplement===p.title));
    const seen=new Set(pictures.map(p=>p.image));
    const sheet=(src,title)=>`<figure><figcaption>${esc(title)}</figcaption><a href="${esc(src)}" target="_blank" rel="noopener">${image(src,title)}</a>${window.FuruyoniCharacterManuals?.componentTexts?.[src]?`<p class="rules image-translation" lang="zh-Hans">${esc(window.FuruyoniCharacterManuals.componentTexts[src])}</p><small>图中文字与标识的简体中文说明 · 本站翻译</small>`:""}</figure>`;
    const sheets=[],text=[],chineseSources=[],reference=[],componentSheets=[];
    for(const row of rows){
      if(row.kind==='official-profile')continue;
      const key=row.image||row.text||row.url;
      if(!key||seen.has(key))continue;
      seen.add(key);
      if(row.image){
        const title=row.title||owner.name+'说明书';
        const caption=row.url?`<small>${row.author?esc('感谢 '+row.author)+' · ':''}<a href="${esc(row.url)}" target="_blank" rel="noopener">${esc(row.edition||'原图来源')}</a>${row.originalUrl?` · <a href="${esc(row.originalUrl)}" target="_blank" rel="noopener">完整原页</a>`:''}</small>`:row.image.startsWith('assets/digital/manuals/')?'<small>感谢《散樱乱武 ～绚烂竞演～》制作组 · 简中原图出自该游戏 · <a href="https://store.steampowered.com/app/3446770/" target="_blank" rel="noopener">作品原页</a></small>':'';
        const group=row.kind==='rules-original'?reference:row.component?componentSheets:sheets;
        group.push(sheet(row.image,title).replace('</figure>',caption+(row.translation?`<details class="image-translation"><summary>${esc(row.translationTitle||'简体译文')}</summary><p class="rules" lang="zh-Hans">${esc(row.translation)}</p></details>`:'')+'</figure>'));
      }
      else if(row.text){
        const source=row.edition||(['01','02','03','04'].includes(owner.base)?'《散樱乱武 ～绚烂竞演～》简中原文':'SakuraDuel 角色资料 · 简中原文');
        text.push(`${row.title?`<h4>${esc(row.title)}</h4>`:''}<p class="rules">${esc(row.text)}</p><small>${row.url?`<a href="${esc(row.url)}" target="_blank" rel="noopener">${esc(source)}</a>`:esc(source)}</small>`);
      }else if(row.url){
        const target=row.kind==='rules'?reference:chineseSources;
        target.push(`<p><a href="${esc(row.url)}" target="_blank" rel="noopener">${esc(row.title||owner.name+'专属规则')}</a></p>`);
      }
    }
    const grid=items=>items.length?`<div class="supplement-grid">${items.join('')}</div>`:'';
    const manualBody=grid(sheets)+text.join('')+chineseSources.join('');
    const body=`${manualBody?`<div class="manual-zh" lang="zh"><h3>${esc(owner.name)}官方说明书</h3>${manualBody}</div>`:''}${visiblePictures.length||componentSheets.length?`<h3>追加组件</h3>${grid([...componentSheets,...visiblePictures.map(p=>sheet(p.image,p.title))])}`:''}${reference.length?`<details class="manual-original"><summary>日文规则原件</summary>${grid(reference)}</details>`:''}`;
    if(!body)return '';
    return collapsible?`<details class="card-supplements"><summary>说明书与追加组件</summary>${body}</details>`:
      `<section class="panel card-supplements" id="card-supplements"><h2>说明书与追加组件</h2>${body}</section>`;
  }
  function ruleTexts(owner,card) {
    const entries=window.FuruyoniRuleTexts?.get(owner,card,season)||[];
    return entries.map(r=>`<section class="mechanism-guide"><h3>${esc(r.title)}</h3><p class="rules">${esc(r.text)}</p><small>${esc(r.author)} · <a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.edition)}</a></small></section>`).join('');
  }
  function communityNotes(owner) {
    const note=window.FURUYONI_NOTES?.[owner.base];
    if(!note)return '';
    const src=note.aliasSource, story=note.profiles?.[owner.id];
    return `<section id="community-notes" class="panel community-notes"><h2>角色备注</h2>
      ${owner.base==='21'?'<p>本站简称　神居</p>':''}${note.alias&&src?`<p>玩家称呼　${esc(note.alias)}　<small><a href="${esc(src.url)}" target="_blank" rel="noopener">${esc(src.author)} · ${esc(src.title)}</a></small></p>`:''}
      ${story?`<details><summary>人物小传</summary><figure><figcaption>${esc(story.title)}</figcaption><a href="${esc(story.image)}" target="_blank" rel="noopener">${image(story.image,story.title,'guide-profile')}</a><small><a href="${esc(story.url)}" target="_blank" rel="noopener">${esc(story.author)} · ${esc(story.edition)}</a></small>${window.FuruyoniProfileZh?.[owner.id]?`<p class="rules image-translation" lang="zh-Hans">${esc(window.FuruyoniProfileZh[owner.id])}</p><small>本站简体中文翻译 · 原文见上图</small>`:''}</figure></details>`:''}
      <a href="${route('guides',season.id,owner.id)}">角色攻略</a></section>`;
  }
  function generalManual() {
    const manual=window.FuruyoniGeneralManual;
    const printed=manual.printed[season.id.startsWith('re-')?'re':'na'];
    const printedPanel=`<section id="guide-printed" class="panel"><h2>${esc(printed.title)}</h2><p><a href="${esc(printed.url)}#page=1" target="_blank" rel="noopener">打开${esc(printed.title)}（日文 PDF）</a> · 约 ${printed.sizeMB} MB，文件较大，打开时会下载。</p><p class="meta">下列页码为 PDF 阅读器页码；纸面印刷页码比 PDF 页码少 1。</p><nav class="guide-jumps" aria-label="官方纸质规则书目录">${printed.chapters.map(c=>`<a href="${esc(printed.url)}#page=${c.first}" target="_blank" rel="noopener">${esc(c.title)}（PDF ${c.first}${c.last===c.first?'':'–'+c.last} 页）</a>`).join('')}</nav><details><summary>游戏准备与初始摆放图（日文轻量预览）</summary>${printed.previews.map(p=>`<figure><a href="${esc(p.src)}" target="_blank" rel="noopener"><img src="${esc(p.src)}" alt="${esc(p.alt)}" width="${p.width}" height="${p.height}" loading="lazy" decoding="async"></a><figcaption>${esc(p.alt)}</figcaption></figure>`).join('')}</details></section>`;
    return `<article class="strategy-page general-manual" data-guide-form="basic"><a href="${route('guides')}">‹ 攻略目录</a>
      <div class="page-title"><h1>基础攻略</h1></div>${printedPanel}<div class="page-title"><h2>游戏内简体中文规则</h2><p>${esc(manual.title)}</p><small>${esc(manual.author)} · ${esc(manual.edition)} · <a href="${esc(manual.sourceUrl)}" target="_blank" rel="noopener">原始来源</a></small></div>
      <p class="rules">${esc(manual.intro)}</p>
      <nav class="guide-jumps" aria-label="基础攻略目录">${manual.sections.map(s=>`<a href="${route('guides',season.id,'basic')}/${encodeURIComponent(s.id)}">${esc(s.title)}</a>`).join('')}</nav>
      ${manual.sections.map(s=>`<section id="guide-${esc(s.id)}" class="panel"><h2>${esc(s.title)}</h2>${s.text?`<p class="rules">${esc(s.text)}</p>`:''}${(s.images||[]).map(p=>`<figure><a href="${esc(p.src)}" target="_blank" rel="noopener" aria-label="打开${esc(p.alt)}完整原图"><img src="${esc(p.src)}" alt="${esc(p.alt)}" width="${p.width}" height="${p.height}" loading="lazy" decoding="async"></a><figcaption>${esc(p.alt)} · 点击查看完整原图</figcaption></figure>`).join('')}</section>`).join('')}</article>`;
  }
  function guideSources(rows) {
    const current=[], archive=[];
    for(const row of rows) {
      const applies=season.id.startsWith('re-')
        ? row.edition.includes('再演')&&!/再演 S1(?!-2)/.test(row.edition)
        : season.id==='na-s10-2'?/新幕 S10-2/.test(row.edition):/新幕 S10(?![-\d])/.test(row.edition);
      (applies?current:archive).push(row);
    }
    const year=row=>Number(row.edition.match(/20\d{2}/)?.[0]||0);
    archive.sort((a,b)=>year(b)-year(a));
    const list=entries=>`<ul class="guide-sources">${entries.map(r=>`<li><a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.title)}</a><small>${esc(r.author)} · ${esc(r.edition)}</small>${r.excerpt?`<p>${esc(r.excerpt)}</p>`:''}</li>`).join('')}</ul>`;
    return (current.length?list(current):'')+(archive.length?`<details class="guide-archive"${current.length?'':' open'}><summary>其他赛季和历史参考（${archive.length}）</summary>${list(archive)}</details>`:'');
  }
  const commonsCredit=c=>c.commons?'<small><a href="https://main-bakafire.ssl-lolipop.jp/furuyoni/na/rule.html" target="_blank" rel="noopener">ふるよにコモンズ/BakaFire,TOKIAME</a></small>':'';
  function reviewEntries(card) {
    const voices=[...(window.FuruyoniJapaneseVoices?.[card.id]||[]),...(window.FuruyoniChineseVoices?.[card.id]||[])];
    const prior=[...(window.FuruyoniTeachingReviews?.[card.id]||[]),...(window.FuruyoniCommunityReviews?.[card.id]||[])];
    return [...(window.FuruyoniCardReviews?.[card.id]||[]),...voices,...(window.FuruyoniGuideDecks?.reviews?.[card.id]||[]),
      ...prior.filter(old=>!voices.some(v=>v.url===old.url&&v.author===old.author))];
  }
  // Two cards moved to a different slot between series. The Oboro slot now
  // used by 分身术 also still exists as the separate card 斩击乱舞.
  const reviewLine=c=>({
    re_05_oboro_o_n_3:'05_oboro_o_n_6',
    na_04_tokoyo_a1_s_3:'04_tokoyo_a1_s_2'
  }[c.id]||c.lineage);
  const reviewVersions=new Map();
  function addReviewVersion(c,label){
    const key=reviewLine(c);
    if(!reviewVersions.has(key))reviewVersions.set(key,new Map());
    const versions=reviewVersions.get(key);
    if(!versions.has(c.id))versions.set(c.id,{c,label});
  }
  for(const line of Object.values(D.lines))for(const v of line)addReviewVersion(v.c,v.label);
  for(const s of D.seasons)for(const f of s.forms)for(const c of f.cards)addReviewVersion(c,s.label);
  function cardReviews(card) {
    const entries=reviewEntries(card),other=[],aliases=[];
    const versions=reviewVersions.get(reviewLine(card));
    if(!versions)return {entries,other,aliases};
    // Compare rule-bearing fields within one card's history. Reprints can move slots.
    const fields=['name','kind','type','extraType','range','damage','cost','charge','text','recover','immediateRecover','umbrella','artBlocks','extraSpecial','laceration','costLaceration'];
    const face=versions.get(card.id)?.c||card;
    for(const version of versions.values()){
      if(version.c.id===card.id)continue;
      const items=reviewEntries(version.c);
      if(fields.every(k=>JSON.stringify(face[k]??null)===JSON.stringify(version.c[k]??null))){
        entries.push(...items);
        aliases.push(version.c.id);
      }else if(items.length)other.push({...version,entries:items});
    }
    return {entries,other,aliases};
  }
  function reviewText(entry) {
    return `<div class="source-review"><small><b>${esc(entry.author)}</b> · ${esc(entry.edition)}${entry.translation?' · '+esc(entry.translation):''}</small>
      <p class="rules">${esc(entry.text)}</p>${entry.rating?`<p>原文易用度　${'★'.repeat(entry.rating)}${'☆'.repeat(5-entry.rating)}</p>`:''}
      <small>感谢 ${esc(entry.author)} · <a href="${esc(entry.url)}" target="_blank" rel="noopener">${esc(entry.title)} · 原文</a>${entry.build?' · <a href="'+esc(entry.build)+'">查看高清构筑和卡组码</a>':''}</small></div>`;
  }
  function strategyGuides(selected) {
    const src=window.FuruyoniGuideSources;
    if(!src) return '<p class="panel">攻略来源未加载，请刷新重试。</p>';
    activeCards=[];
    function reviewRow(owner,c,entries,label,history='',aliases=[]) {
      const i=activeCards.push({f:owner,c})-1;
      const text=entries.map(reviewText).join('');
      return `<div class="review-row" id="guide-card-${esc(c.id)}"><dt>${aliases.map(id=>`<span id="guide-card-${esc(id)}" hidden></span>`).join('')}<button type="button" class="review-face" data-card="${i}" aria-label="放大${esc(c.name)}牌面">${cardFace(c,i)}</button><button type="button" class="guide-card-name" data-card="${i}">${esc(c.name)}</button></dt><dd><small class="meta">${esc(label)}</small>${c.commons?`<p class="rules">${esc(c.text)}</p>${commonsCredit(c)}`:''}${text||'<p class="meta">此牌版暂无署名教学。</p>'}</dd>${history?`<dd class="review-versions">${history}</dd>`:''}</div>`;
    }
    const cardButton=(owner,card)=>{
      const i=activeCards.push({f:owner,c:card})-1;
      return `<button type="button" class="guide-card-name" data-card="${i}" title="查看牌面">${esc(card.name)}</button>`;
    };
    const groups=goddessGroups();
    const chooser=`<label class="guide-picker">选择女神 <select id="guide-form"><option value="">攻略目录</option>${[...groups.values()].map(([f])=>`<option value="${esc(f.id)}"${f.base===selected?.base?' selected':''}>${esc(goddessName(f))}</option>`).join('')}</select></label>`;
    const jumps=(id,items)=>`<nav class="guide-jumps" aria-label="攻略页内目录">${items.map(([key,title])=>`<a href="${route('guides',season.id,id)}/${key}">${esc(title)}</a>`).join('')}</nav>`;
    if(!selected) {
      const roster=[...goddessGroups().values()].map(([f])=>`<a class="roster-item" href="${route('guides',season.id,f.id)}">${image(f.thumb||f.portrait,'')}<span>${esc(goddessName(f))}</span></a>`).join('');
      const legacyPanel=season.id==='re-s1-2'?(window.FuruyoniGuideDecks?.renderHistory?.(cardButton)||''):'';
      return `<article class="strategy-page"><div class="heading"><h1>攻略</h1>${chooser}</div>
        ${jumps('index',[['basic','基础攻略'],['roster','选女神'],['examples','看牌表'],['general','通用攻略'],['books','完整文集']])}
        <section id="guide-basic" class="panel"><h2>基础攻略</h2><p>从官方通用说明书了解游戏准备、区域、回合流程和基本动作。</p><a href="${route('guides',season.id,'basic')}">阅读官方通用说明书</a></section>
        <p><a href="yurina-guide.html">摇波（刀） · 再演官方攻略中译</a></p><section id="guide-roster" class="roster-box"><h2>按女神查攻略</h2><div class="roster">${roster}</div></section>
        <section id="guide-examples" class="panel"><h2>有完整牌表的社区构筑</h2><ul class="guide-examples">
          <li><a href="${route('guides','re-s1-2','01_yurina_a2')}/record-zico-20260915">心／铳／伞 · 3Pick 实战</a><small>Zico · 雷阁王座战亚军，三场实选</small></li>
          <li><a href="${route('guides','re-s1-2','02_saine_o')}/record-zico-20260525">薙／友情／岚 · 3Pick 构筑示例</a><small>Zico · 小岩大会冠军</small></li>
          <li><a href="${route('guides','na-s10-2','19_megumi_o')}/record-jp-kohaku-yurina-megumi-fruit">刀／唐棹 · 终结之果实</a><small>4614kohaku · 新幕 S10-2 牌表适配</small></li>
          <li><a href="${route('guides','na-s10-2','10_kururu_a2')}/record-source-1">铳／友 · 双柱牌表</a><small>answer · 新幕 S10-2</small></li>
          <li><a href="${route('guides','re-s1-2','11_thallya_a1')}/record-akasaki-20260524">书／新型／橇 · 3Pick</a><small>あかさき · 再演 S1 原文，S1-2 牌表适配</small></li>
          <li><a href="${route('guides','re-s1-2','04_tokoyo_a1')}/record-source-0">伞／笛 · 双柱牌表</a><small>Adrian · 再演 S1 投稿，S1-2 牌表适配</small></li></ul></section>
        ${legacyPanel}<section id="guide-general" class="panel"><h2>通用攻略</h2>${guideSources(src.general)}</section>
        <section id="guide-books" class="panel"><h2>完整文集与系列</h2>${guideSources(src.collections)}</section>
        <section class="panel"><h2>来源与致谢</h2><p>感谢碩星楼、各攻略作者和牌表投稿者。</p></section></article>`;
    }
    const forms=groups.get(selected.base);
    const formLabel=f=>formCode(f)+' · '+formTitle(f);
    const otherForms=new Map();
    for(const s of editions)for(const f of s.forms){
      if(f.base===selected.base&&!forms.some(here=>here.id===f.id)&&!otherForms.has(f.id))
        otherForms.set(f.id,`<a href="${route('guides',s.id,f.id)}/form-${esc(f.id)}">${esc(formLabel(f))}（${esc(s.label)}）</a>`);
    }
    const pairGuides=(window.FuruyoniPairGuides||[]).filter(row=>forms.some(f=>row.forms.includes(f.id))).map(row=>{
      const names=row.forms.map(id=>editions.flatMap(s=>s.forms).find(f=>f.id===id)?.name||id).join('／');
      return `<details><summary>${esc(names)} · ${esc(row.edition)}</summary><p>${esc(row.text)}</p>
        <small>感谢 ${esc(row.author)} · ${esc(row.date)} · <a href="${esc(row.url)}" target="_blank" rel="noopener">《ふるよにデッキ辞書》日文原文与历史牌表</a></small></details>`;
    }).join('');
    const profiles=forms.map(f=>{
      const profile=(window.FuruyoniCharacterManuals?.byForm[f.id]||[]).find(v=>v.kind==='official-profile');
      const translation=window.FuruyoniBattleZh?.[f.id];
      return `<section><h3>${esc(formLabel(f))}</h3>${profile?`<figure><figcaption>${esc(profile.title)}</figcaption><a href="${esc(profile.image)}" target="_blank" rel="noopener">${image(profile.image,profile.title,'guide-profile')}</a><small><a href="${esc(profile.url)}" target="_blank" rel="noopener">BakaFire Party · ${esc(profile.edition)}</a></small>${translation?`<p class="rules image-translation" lang="zh-Hans">${esc(translation)}</p><small>本站简体中文翻译 · 原文见上图</small>`:''}</figure>`:''}<a href="${route('cards',season.id,f.id)}">查看${esc(formTitle(f))}的说明书与牌面</a></section>`;
    }).join('');
    const holders=new Map();
    for(const f of forms)for(const c of f.cards){
      if(!holders.has(c.id))holders.set(c.id,[]);
      holders.get(c.id).push(f);
    }
    const reviewGroups=forms.map(f=>{
      const rows=f.cards.filter(c=>holders.get(c.id)[0]===f).map(c=>{
        const {entries,other,aliases}=cardReviews(c);
        const available=holders.get(c.id).map(formCode).join(' / ');
        const history=other.map(v=>`<details><summary>${esc(v.label)}牌面 · ${esc(v.c.name)}（${v.entries.length} 条）</summary><dl class="guide-cards">${reviewRow(f,v.c,v.entries,v.label)}</dl></details>`).join('');
        return reviewRow(f,c,entries,available+' · '+kinds[c.kind],history,aliases);
      }).join('');
      const retired=(window.FuruyoniRetiredGuideCards?.[f.id]||[]).map(c=>
        `<details class="guide-archive"><summary>${esc(c.name)} · ${esc(c.edition)}</summary><dl class="guide-cards">${reviewRow(f,c,reviewEntries(c),c.edition)}</dl></details>`
      ).join('');
      return rows||retired?`<section id="guide-form-${esc(f.id)}"><h3>${esc(formLabel(f))}</h3><dl class="guide-cards">${rows}</dl>${retired}</section>`:'';
    }).join('');
    return `<article class="strategy-page" data-guide-form="${esc(selected.id)}"><a href="${route('guides')}">‹ 攻略目录</a>
      <div class="heading"><h1>${esc(goddessName(forms[0]))}攻略</h1>${chooser}</div>
      ${jumps(selected.id,[['assessment','女神评测'],['builds','构筑牌表'],['reviews','逐卡教学'],['reading','延伸阅读']])}
      <section id="guide-assessment" class="panel"><h2>女神评测</h2>${selected.base==='01'?'<p><a href="yurina-guide.html">阅读摇波（刀）再演官方攻略中译</a></p>':''}${profiles}</section>
      <section id="guide-builds" class="panel"><h2>2Pick 与 3Pick 构筑</h2>${forms.map(f=>window.FuruyoniGuideDecks.render(season,f,cardButton,formLabel(f))).join('')}</section>
      <section id="guide-reviews" class="panel"><div class="heading"><h2>逐卡教学</h2>${selected.base==='11'?thallyaToggle():''}</div>${forms.length>1?jumps(selected.id,forms.filter(f=>f.cards.some(c=>holders.get(c.id)[0]===f)).map(f=>['form-'+f.id,formLabel(f)])):''}${otherForms.size?`<p>其他赛季形态　${[...otherForms.values()].join('　')}</p>`:''}${reviewGroups}</section>
      <section id="guide-reading" class="panel"><h2>延伸阅读与致谢</h2>${pairGuides?`<h3>历史双柱攻略 · 简中节译</h3>${pairGuides}`:''}${guideSources(src.byBase[selected.base]||[])}</section></article>`;
  }
  function library() {
    const art = form.portrait || form.cards.find(c=>c.art)?.art || '';
    const groups=goddessGroups(), roster=[...groups.values()].map(([original])=>original), variants=groups.get(form.base);
    return `<section class="hero">${art?`<img class="hero-art" src="${esc(art)}" alt="">`:''}<div class="orbit"></div><div class="hero-content"><p class="eyebrow"><i></i>女神牌谱　/　${esc(season.label)}</p><h1>${esc(form.name)}</h1><p class="hero-trait">${esc(form.trait || '女神卡牌')}</p><div class="actions"><a class="ghost guide-hero-link" href="${route('guides',season.id,form.id)}">角色攻略</a>${btn('加入构筑','build-here','ghost')}</div></div></section>
    <section class="roster-box"><div class="heading"><h2>女神一览</h2><span>${roster.length} 位女神</span></div><div class="roster">${roster.map(f=>`<a class="roster-item ${f.base===form.base?'current':''}" href="${route('cards',season.id,f.id)}">${f.thumb||f.portrait?image(f.thumb||f.portrait,''):`<i>${esc(f.name.slice(0,1))}</i>`}<span>${esc(goddessName(f))}</span></a>`).join('')}</div></section>
    <section><div class="heading"><h2>${esc(form.name)}的卡牌</h2><div class="card-tools">${form.base==='11'?thallyaToggle():''}<label class="search">⌕ <input id="query" value="${esc(query)}" placeholder="搜索本赛季牌名或效果" aria-label="搜索本赛季牌名或效果"></label>${zoomControls()}</div></div>
    <nav class="tabs form-tabs" aria-label="女神形态">${variants.map(f=>`<a href="${route('cards',season.id,f.id)}"${f.id===form.id?' aria-current="page"':''} title="${esc(f.name)}">${image(f.thumb||f.portrait,'','choice-avatar')}<span>${esc(formTitle(f))}</span></a>`).join('')}</nav><p class="touch-card-hint">点按牌面可查看大图和完整牌文。</p><div id="cards"></div></section>${season.id.startsWith('na-')&&['15','19'].includes(form.base)?`<p class="panel">新幕 ${esc(season.label.split(' ')[1])} 只收录本女神的原版形态。再演新增的 <a href="${route('cards','re-s1-2',form.base==='19'?'19_megumi_a1':'15_korunu_a1')}">${form.base==='19'?'虚拟树':'徒神'}（A1）</a> 可在再演牌库查看。<a href="https://furuyoni.sekiseiro.com/re/rules/comprehensive-rule/appendix/" target="_blank" rel="noopener">官方牌表</a></p>`:''}${cardSupplements(form)}${communityNotes(form)}`;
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
    const notes=$('#community-notes');
    if(notes)notes.hidden=Boolean(query);
    paintGrid();
  }
  function pairsOf(d) { return C.pairs(d.forms); }
  const activeGroup = d => pairsOf(d)[pairIndex] || d.forms.slice(0,2);
  const groupKey = ids => JSON.stringify(ids);
  const exportable = d => pairsOf(d).some(duo=>d.decks[groupKey(duo)]?.length);
  function deckPool(ids, sourceSeason=season) {
    const seen=new Set();
    return ids.map(id=>{
      const f=sourceSeason.forms.find(form=>form.id===id);
      const cards=f.cards.filter(c=>{
        if(c.kind==='extra'||seen.has(c.id)) return false;
        seen.add(c.id);
        return true;
      });
      return {f,cards};
    });
  }
  function deckPanels(d, sourceSeason=season) {
    const pairs=pairsOf(d);
    return (pairs.length?pairs:[d.forms]).filter(group=>group.length).map(group=>{
      const selected=new Set(d.decks[groupKey(group)]||[]), pool=deckPool(group,sourceSeason);
      return {
        forms:pool.map(({f})=>f),
        cards:pool.flatMap(({f,cards})=>cards.filter(c=>selected.has(C.cardKey(f.id,c.id))).map(c=>({f,c})))
      };
    });
  }
  const guideImages=new IntersectionObserver(entries=>{
    for(const {target,isIntersecting} of entries){
      if(!isIntersecting||!target.getBoundingClientRect().width) continue;
      guideImages.unobserve(target);
      paintGuideDeck(target);
    }
  });
  dlg.addEventListener('close',()=>{
    if(!dlg.open) for(const canvas of dlg.querySelectorAll('.large-deck-image canvas')) canvas.width=canvas.height=0;
  });
  async function openGuideImage(panels,seasonLabel,name){
    const title=name+' · '+seasonLabel;
    modal('<b>'+esc(title)+'</b><div class="guide-zoom-tools" role="group" aria-label="缩放卡组图"></div><div class="large-deck-image" tabindex="0" aria-label="高清卡组图，可上下左右滚动">正在绘制高清卡组图…</div>',title+' · 高清卡组图');
    const view=dlg.querySelector('.large-deck-image'),tools=dlg.querySelector('.guide-zoom-tools');
    try{
      const canvas=await CardPainter.hdDeckCanvas(panels,seasonLabel,name);
      if(!dlg.open||!view.isConnected){canvas.width=canvas.height=0;return;}
      canvas.setAttribute('role','img');
      canvas.setAttribute('aria-label',title+' · 高清卡组图');
      view.replaceChildren(canvas);
      for(const [label,width] of [['适应宽度','100%'],['放大','1900px'],['原尺寸',canvas.width+'px']]){
        const button=document.createElement('button');
        button.type='button';button.textContent=label;
        button.onclick=()=>{
          // Keep the current row and card in view when switching magnification.
          const x=(view.scrollLeft+view.clientWidth/2)/canvas.clientWidth,y=view.scrollTop/canvas.clientHeight;
          canvas.style.width=width;
          view.scrollLeft=x*canvas.clientWidth-view.clientWidth/2;view.scrollTop=y*canvas.clientHeight;
          for(const b of tools.children)b.setAttribute('aria-pressed',String(b===button));
        };
        tools.append(button);
      }
      canvas.style.width='100%';
      tools.children[1].click();
    }catch(err){
      view.textContent=err.message+' ';
      const retry=document.createElement('button');
      retry.textContent='重新加载高清图';
      retry.onclick=()=>openGuideImage(panels,seasonLabel,name);
      view.append(retry);
    }
  }
  async function paintGuideDeck(target){
    try{
      const d=C.decode(D,target.dataset.guideCode);
      const ownerSeason=D.seasons.find(s=>s.id===d.season);
      const args=[deckPanels(d,ownerSeason),ownerSeason.label,target.dataset.label];
      const scale=Math.min(1.5,Math.max(1,target.clientWidth*(window.devicePixelRatio||1)/1900));
      const canvas=await CardPainter.deckCanvas(...args,scale);
      canvas.setAttribute('role','img');
      canvas.setAttribute('aria-label',target.dataset.label+' · 卡组图片');
      const zoom=document.createElement('button');
      zoom.type='button';
      zoom.className='deck-image-zoom';
      zoom.setAttribute('aria-label','放大卡组图：'+target.dataset.label);
      zoom.append(canvas,'点击查看高清图');
      zoom.onclick=()=>openGuideImage(...args);
      target.replaceChildren(zoom);
    }catch(err){
      target.textContent=err.message+' ';
      const retry=document.createElement('button');
      retry.textContent='重新加载卡组图';
      retry.onclick=()=>{target.textContent='正在生成卡组图…';paintGuideDeck(target);};
      target.append(retry);
    }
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
        const scale=Math.min(2,Math.max(1,target.clientWidth*(window.devicePixelRatio||1)/1900));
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
    const tableColumn=f=>formCode(f)==='AA1'?'A2':formCode(f);
    const columns=['O','A1','A2'].filter(code=>season.forms.some(f=>tableColumn(f)===code));
    const makeButton=f=>`<button type="button" class="${d.forms.includes(f.id)?'selected':''}" data-form="${esc(f.id)}" aria-pressed="${d.forms.includes(f.id)}" aria-label="${esc(f.name)}" title="${esc(f.name)}">${image(f.thumb||f.portrait,'','choice-avatar')}<span>${esc(formTitle(f))}</span>${formCode(f)==='AA1'?'<small class="form-note">AA1</small>':''}</button>`;
    const rows=[...goddessGroups().values()].map(variants=>{
      const byCode=new Map(variants.map(f=>[tableColumn(f),f]));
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
    return `<div class="page-title"><span class="eyebrow">${esc(season.label)}</span><h1>组卡工坊</h1></div><div class="builder-layout"><aside class="panel"><h2>选择女神</h2><div class="tabs">${[2,3].map(n=>`<button data-mode="${n}" class="${d.mode===n?'active':''}">${n===2?'双':'三'}女神</button>`).join('')}</div>${choiceTable(d)}</aside><section class="panel deck-main"><div class="heading"><h2>构筑牌组</h2><div class="deck-toolbar"><span>${d.forms.length} / ${d.mode} 位女神</span>${group.some(id=>lookup(id)?.base==='11')?thallyaToggle():''}${group.length?zoom:''}</div></div>${group.length?`${duos.length>1?`<div class="tabs wrap">${duos.map((p,i)=>`<button data-pair="${i}" class="${i===pairIndex?'active':''}">${p.map(x=>esc(lookup(x).name)).join(' · ')}</button>`).join('')}</div>`:''}<div class="heading deck-build-actions"><b id="deck-counts">${deckCounts(selected)}</b><div class="actions">${btn('清空本组','clear-pair')}<button type="button" data-act="export-deck" class="primary" ${exportable(d)&&!exportBusy?'':'disabled'}>导出高清图片</button></div></div><p class="hint">点按选牌。触屏长按、鼠标按住右键可查看大图。</p>${galleries}${imagePreview}`:'<p class="empty">请先选择女神</p>'}</section></div>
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
    return `<div class="page-title"><span class="eyebrow">版本档案</span><h1>赛季沿革</h1></div><section class="panel history-search"><div class="heading"><h2>卡牌改版记录</h2><input type="search" id="old-name" placeholder="输入新版或旧版牌名" aria-label="查找历史牌名"></div><div id="history-results"></div></section><section class="panel"><label>选择记录 <select id="records"><option value="">全部赛季</option>${updates.map((u,i)=>`<option value="${i}" ${String(i)===historyFilter.value?'selected':''}>${esc(u.title)}</option>`).join('')}</select></label><ol class="timeline">${updates.filter((_,i)=>!historyFilter.value||String(i)===historyFilter.value).map(u=>`<li><small>${esc(u.date)}</small><h2>${esc(u.title)}</h2>${updateCards(u)}${u.url?`<a href="${esc(u.url)}" target="_blank" rel="noopener">查看原始记录</a>`:''}</li>`).join('')}</ol></section>`;
  }
  function render() {
    let parts;try{parts=location.hash.slice(1).split('/').filter(Boolean).map(decodeURIComponent);}catch{parts=[];}
    const next=(parts[1]==='decks'?deckEditions:editions).find(s=>s.id===parts[0])||editions[0];
    const nextForm=next.forms.find(f=>f.id===parts[2])||next.forms[0];
    const choiceScroll=season===next&&page==='decks'?$('.choice-list')?.scrollTop||0:0;
    if(season!==next||form!==nextForm){query='';pairIndex=0;}
    const lastPage=page;
    season=next;form=nextForm;page=Object.hasOwn(pages,parts[1])?parts[1]:'cards';
    if(lastPage!==page) cardZoom=null;
    if(page==='decks'&&lastPage!=='decks') CardPainter.preloadFrames?.();
    if(preview.open) preview.close();
    if(dlg.open) dlg.close();
    $('#nav').innerHTML=Object.entries(pages).map(([id,label])=>`<a href="${route(id)}" ${id===page?'aria-current="page"':''}>${label}</a>`).join('')+'<a href="faq.html">常见疑问</a>';
    document.title=pages[page]+' · '+season.label+' · 散樱乱武';
    captionObserver.disconnect();
    app.classList.toggle('deck-page',page==='decks');
    app.innerHTML=banner()+(page==='cards'?library():page==='decks'?decks():page==='history'?history():page==='guides'?(parts[2]==='basic'?generalManual():strategyGuides(next.forms.find(f=>f.id===parts[2]))):'<div id="tool"></div>');
    applyCardZoom();
    if(page==='cards') renderCards();
    guideImages.disconnect();
    if(page==='guides'){paintGrid();app.querySelectorAll('[data-guide-code]').forEach(el=>guideImages.observe(el));}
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
    if(e.target.id==='season') {
      const next=(page==='decks'?deckEditions:editions).find(s=>s.id===e.target.value);
      const guideForm=page==='guides'&&$('#guide-form')?.value&&next.forms.find(f=>f.base===form.base);
      go(page,next.id,guideForm?.id||'');
    }
    if(e.target.id==='guide-form')go('guides',season.id,e.target.value);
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
      if('copyGuide' in t.dataset){
        try{await navigator.clipboard.writeText(t.dataset.copyGuide);toast('已复制卡组码');}
        catch{const range=document.createRange();range.selectNodeContents(t.parentElement.querySelector('code'));const selection=getSelection();selection.removeAllRanges();selection.addRange(range);toast('已选中卡组码，可直接复制');}
        return;
      }
      if('importGuide' in t.dataset)return importDeck(t.dataset.importGuide);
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
        t.textContent='正在生成高清图片…';
        try {
          const blob=await CardPainter.deckImage(panels,season.label,label);
          window.FuruyoniTools.download(blob,title.replace(/[<>:"/\\|?*]/g,'-')+'.png');
        } finally {
          exportBusy=false;
          const button=$('[data-act="export-deck"]');
          if(button){button.disabled=!exportable(getDraft());button.textContent='导出高清图片';}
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
  function scrollToGuideSection() {
    if(page!=='guides') return false;
    const [, , ,formId,part]=location.hash.split('/');
    const group=goddessGroups().get(form.base);
    const key=group?.[0].id!==formId && part==='builds' && lookup(formId) ? 'builds-'+formId : part;
    const target=document.getElementById('guide-'+key);
    const section=target?.closest('.strategy-page section[id],.strategy-page .review-row,.strategy-page .guide-decks[id],.strategy-page [data-guide-record]');
    if(!section) return false;
    for(let parent=section;parent;parent=parent.parentElement) if(parent.tagName==='DETAILS') parent.open=true;
    section.scrollIntoView();
    return true;
  }
  dlg.addEventListener('click',e=>{
    const link=e.target.closest('.detail-reviews a[href^="#"]');
    if(link?.hash===location.hash){dlg.close();scrollToGuideSection();}
  });
  window.addEventListener('hashchange',()=>{
    const guideRoute=app.querySelector('[data-guide-form]')?.dataset.guideForm;
    if(guideRoute && location.hash.startsWith(route('guides',season.id,guideRoute)+'/') && scrollToGuideSection()){if(dlg.open)dlg.close();return;}
    const previous={season,page,scroll:window.scrollY};
    render();
    if(!scrollToGuideSection()) window.scrollTo({top:page===previous.page&&season===previous.season&&page!=='guides'?previous.scroll:0,behavior:'instant'});
  });
  render();
  scrollToGuideSection();
})();
