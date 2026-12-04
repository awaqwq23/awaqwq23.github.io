(() => {
  'use strict';
  const D = window.FURUYONI, C = window.SakuraDecks;
  const $ = s => document.querySelector(s), app = $('#app'), dlg = $('#viewer');
  const esc = v => String(v ?? '').replace(/[&<>"']/g, s => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s]));
  const pages = {cards:'女神牌库', decks:'组卡工坊', guides:'攻略', history:'赛季沿革', diy:'自定义卡牌'};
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
    const recovery=CardPainter.recovery(c).map(([label,condition])=>`<dt>${label}</dt><dd class="rules">${esc(condition)}</dd>`).join('');
    modal(`<div class="card-detail"><div class="enlarged"><canvas id="large-face" data-card-preview></canvas><details><summary>查看立绘</summary>${image(c.art||c.image,c.name)}${c.officialFace?.url?`<a target="_blank" rel="noopener" href="${esc(c.officialFace.url)}">查看该版原始牌面</a>`:''}</details></div><article><span class="eyebrow">${esc(c.author ?? f.name)}　/　${esc(kinds[c.kind])}</span><h2>${esc(c.name || '自定义卡牌')}</h2><p class="meta">${esc([c.type,cardStats(c)].filter(Boolean).join('　'))}</p><p class="rules">${esc(c.text)}</p>${c.editionNote?`<p class="hint">${esc(c.editionNote)}</p>`:''}${recovery?`<dl class="card-recovery">${recovery}</dl>`:''}${renderGuide(scopedGuide(f,c),true)}</article></div>`);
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
  const introductions={
    '01':['围绕距离 3–4 的攻击组卡，记住自己的命。决死牌在命为 3 以下时获得牌上写明的强化。','先用基本动作进入攻击距离，再用「斩」等攻击削装；命降至决死线后，重新计算强化牌的伤害，再安排王牌收尾。','决死检查的是自己当前的命。为获得强化而主动降命，也会减少自己能够承受的攻击次数。'],
    '02':['保留合适的对应牌。八相的条件是自己的装为 1 以下，攻击和防御都可能受它影响。','先看自己当前装，再决定使用带八相的攻击；对手反击时，确认对应牌的距离、消费和八相条件，逐次结算。','装少能触发八相，也会更容易吃命伤；付与上的结晶是否当作装，要逐张查看效果。'],
    '03':['记录本回合已经用过几张牌，准备先打的辅助牌与后打的连火攻击。','用前两张牌调整资源或攻击，再把有连火强化的牌放在第 3 张及以后使用。每次使用后重新确认距离。','基本动作不计为使用卡牌；连火从本回合第 3 张牌本身就开始适用。'],
    '04':['为境地保留 2 点集中力，用手牌支付移动的成本，优先准备能反复使用的攻击与对应。','集中力为 2 时，在「梳流」的距离内攻击，按攻击后的境地效果回收；对手攻击时再判断对应能否成立。','花掉集中力会立刻改变境地条件；畏缩时下一次获得集中力先解除畏缩。'],
    '05':['把带设置的牌留作盖牌，估算下一次重组前能用它打到对手的距离。','开始阶段准备重组时，先选择至多一张可用的设置牌从盖牌使用，结算完后继续重组；主要阶段再用新手牌攻击。','设置发生在重组之前，重组费用也在其后处理。通常的设置机会每次只选一张牌。'],
    '06':['开局为闭伞，把同一张牌的闭伞与开伞两套距离分别看清楚。','闭伞时在较远位置使用对应一侧牌文，按卡牌或结束阶段的规则切换伞；下回合靠近后再使用开伞一侧。','伞状态会同时改变所参照的牌面信息。卡牌结算中开闭伞，也要依当前效果的规定处理。'],
    '07':['开局计略为神算，秘密记录自己的计略，并先看神算、鬼谋各自需要的局面。','用写有实行计略的牌，先公开并结算已准备的计略，再秘密准备下一个；按对手手牌和牌库数量安排下次效果。','实行的是此前准备的计略；等当前计略结算完毕后才准备下一个。'],
    '08':['在回合开始时记下当前距；远心要求当前距较该数值变化至少 2，且本阶段尚未攻击。','先用基本动作或移动效果把距离改变至少 2，再把远心攻击作为本阶段的首个攻击，最后按牌文收尾。','先打其他攻击会失去远心的使用条件；距离比较的是回合开始与当前数值。'],
    '09':['准备毒袋中的毒牌，先读清每种毒会占用对手哪种资源。','用「毒针」等牌把毒送到对方牌库，再利用对方处理毒时消耗的手牌、装或气组织下一轮攻击。','毒牌受专门规则管理，带有毒牌限制；结算后按毒牌与区域规则送回毒袋。'],
    '10':['机巧分别数弃牌、展开中的付与和已使用王牌里的攻击、行动、付与、对应、全力图标。','先用其他牌把所需图标留在有效区域，再使用机巧牌；逐个齿轮框检查条件，完成的框才结算文字。','手牌、盖牌和未使用王牌不提供机巧；同一张牌的主类别与副类别可以分别满足相应图标。'],
    '11':['准备 5 枚造花结晶与本形态的变形组件，分清机器、已燃烧和间距中的造花。','攻击后骑动时，选骑动前进或后退：把机器中一枚造花放入间距，前进时绑定一枚间距结晶令距离 -1，后退时作为独立结晶令距离 +1。自己的下个开始阶段，这些造花转为已燃烧。','骑动的造花来自机器，前进需要可绑定的间距结晶，后退需遵守间距容量。燃烧先支付未燃烧造花，之后通过卡牌回复供下轮使用。'],
    '12':['风神槽与雷神槽初始为 0，使用另一位女神的牌后选择一槽增加。','先用搭档牌积累风雷，再查看「风雷击」所需的两槽数值；把雷螺攻击放在资源到位之后。','雷螺自己的牌通常不会触发另一位女神的使用条件；计算风雷击时读取两槽中较小值。'],
    '13':['每轮都数公共虚里的结晶。灰尘牌通常在虚达到 12 时获得各自的强化。','先用移晶牌把对方装、气或命送至虚，再按当前灰尘条件使用攻击或付与；对方花气也会改变虚。','虚是双方共用区域，结晶会继续流动。灰尘强化与残响装置的 13 虚触发分别检查。'],
    '14':['把本形态会交换到的追加牌摆好，先确认每张牌开花后的名称与放置位置。','使用带开花的牌，结算到交换效果时按牌文决定交换；把后继牌放到指定区域，为下次抽到它安排距离。','开花按指定牌交换。交换后的牌进入牌库底、未使用王牌区等位置，由该效果决定。'],
    '15':['准备冻结指示物。冻结占据对方装的空位，使后续装附受限。','先用「雪刃」等牌冻结，再攻击对方较难补满的装；被冻结的玩家做《聚气》时，改为移除一枚自己的冻结标记。','冻结指示物通常与真正的装结晶分开计算；仅有明确写出的卡牌效果会改变伤害时的处理。'],
    '16':['镜映数比较双方装、气、命三个对应项目，有几项数值相同就为几，最多 3。','先用移晶牌把一项或多项调成相同，再用受镜映强化的攻击；每次移晶与受伤后重新计算。','不同区域之间数值碰巧相同不计镜映，例如自己的装等于对方气。'],
    '17':['根据上一回合对手是否攻击自己判断顺逆风；对手攻击后，自己的下个回合为逆风，其余为顺风。','顺风时先用强化的「水雷球」「水流」施压；逆风时利用对应牌和移动效果维持距离，等待下次顺风。','风向看对手有没有进行攻击，攻击被打消或没有造成伤害也要按规则判断。'],
    '18':['兵舍准备枪兵 2 张、盾兵和骑兵各 1 张，初始均未征兵；追加牌准备「斗神」。','用「头阵」攻击，在攻击后征兵，选一张未征兵兵员变为已征兵；之后满足兵员的使用条件时，从兵舍使用它。','兵员使用后通常回兵舍并恢复未征兵。兵员独立于手牌管理，使用时仍要满足距离、对应等条件。'],
    '19':['土壤准备 5 枚未萌芽种子。使用任意一位女神的付与牌后，令一枚未萌芽种子萌芽；使用后续付与时，可按纳与生育值选已萌芽种子放上去。','把种子用于能够萌芽、成长的付与，利用付与维持的时间发动攻击；使用「打掷」前先确认付与上是否有种子。','种子与普通樱花结晶分开管理；付与上的结晶移动时先选普通结晶，最后才选种子。种子回到土壤后恢复未萌芽。'],
    '20':['准备剧情地图与任务牌，假面从开幕出发；先规划下一节点需要普通面还是注入意志面。','用准备构想的牌选任务，然后围绕该任务条件行动；回合结束达成后推进任务，完成时沿相应路线走向终幕。','任务推进检查与剧情前进分开处理；路线类型必须匹配所达成构想的一面。'],
    '21':['禁忌初始为 0。开始阶段命为 10 以上加 0、6–9 加 1、5 以下加 2；禁忌达到 16 会败北。','使用「红刃」等带誓约框的牌时，决定要开启哪些框，先增加对应禁忌，再获得框内强化；把自然增长也算进接下来几回合。','誓约框按次选择，整张牌使用不代表每个框都自动开启；禁忌到 16 的败北会立即检查。'],
    '22':['先熟悉本形态原本带伪证的牌名，并为本回合记录已宣言过的名字。','将一张通常牌背面朝上宣言为可伪证的牌，按宣言牌进行使用检查和费用支付，再让对手选择是否反证；无人反证则按宣言效果结算并通常送入盖牌。','同回合每个可伪证名称只宣言一次。反证翻开是真牌时对手承受焦躁，假牌则使用失败；伪证仍需满足宣言牌的使用流程。'],
    '23':['市价初始为 2，准备资金流；先看投资券牌结算后能否留在可投资的区域。','用投资券进攻，在重组前或自主阶段开始时投资，把相应结晶放进资金流；再考虑自主阶段的回收，控制市价与双方资本。','投资、回收各有时机与晶体来源；资金流上限为 5，效果成功移动结晶后才按规则改变市价。'],
    '24':['准备自己的裂伤标记，并分清它们放在谁的装、气、命中；标记先挂着，按指定时点转为伤害。','用裂伤攻击放置标记，结合对手当前装量选择后续攻击；到自己开始阶段开始时，按选择的顺序让各处自己的裂伤标记转为伤害。','花括号中的裂伤数值先放标记，按裂伤规则结算；来源、归属与被放置的区域都要保留。'],
    '25':['准备照准板。结束阶段可以把照准设为当前距；主要阶段结束时，若本回合攻击过，先把照准变为“无”。','先让照准与当前距都落在所用攻击的距离范围内，触发“瞄准点重合”；用「狙蹴」攻击后调整照准，为后续攻击铺路。','“瞄准点重合”检查照准与当前距都在攻击范围内；牌文另写“当前距与瞄准点相等”时，才要求两个数值相等。带追尾的攻击改用照准检查距离。'],
    '26':['在构筑时选过去、现在或未来形态，按 F1–F4 排好过去、现在、未来、尚未看到四个位置。','除自己首回合外，主要阶段开始时恰有 3 张手牌会共鸣；也可用「挥枪」攻击后共鸣，结算自己形态对应位置的命运，再推进轮转。','规则共鸣与卡牌效果共鸣要区分；共鸣后先结算命运、再移动，手牌之后变成 3 张不会补发开始时的共鸣。']
  };
  const variantIntroductions={
    '01_yurina_a1':'古：用「乱打」把决死转为更高命伤，兼顾「响炮」破弃时的攻击；先确认自己能否活到决死爆发。',
    '01_yurina_a2':'心：围绕「阿吽」观察对方装的首次变化，再选择基本动作或追加攻击；「神座渡」按支付消费时的气计算后续效果。',
    '02_saine_a1':'琵琶：查看细音与搭档王牌是否已经使用，用「伴奏」和二重奏支援另一位女神；「合奏」是细音与常世的共同牌。',
    '02_saine_a2':'拒：观察对手低装时「反逆斩」的伤害交换；「遗响壁」提供牌上结晶参与伤害结算的保护。',
    '03_himika_a1':'炎：利用「杀意」在手牌为 0 时削装，为近距爆发铺路。「炎天・红绯弥香」攻击后自己败北，使用前算清是否能先结束游戏。',
    '04_tokoyo_a1':'笛：利用「奏流」与已使用王牌协同；二重奏生效后，用搭档的对应牌触发回收。',
    '04_tokoyo_a2':'恐怖：压制对方集中力来强化「畏掠」；展开围绕高装运转的计划时，分别检查普通装上限与牌文临时上限。',
    '05_oboro_a1':'战略：利用双方盖牌总量回收「手里剑」，但「突袭」又会被对方盖牌数量减弱，安排好盖牌的时机。',
    '05_oboro_a2':'电子：先组装核心与改装零件；重组前可用数码设置，把重组替换成由零件生成的攻击。这次不支付通常重组的生命费用，后续开始阶段继续按规则进行。',
    '06_yukihi_a1':'社交：用付与结晶总量强化「援助 / 威吓」，再让「纬丝 / 经纱」衔接搭档的攻击；注意当前伞侧及本回合是否已用其他牌。',
    '07_shinra_a1':'经：「使徒」在展开、破弃时各实行计略；「全知圣典」选出的多次计略按已经准备的同一侧依序实行，最后才准备下一个。',
    '08_hagane_a1':'铁砧：用「大炼成・原质」把搭档攻击放到铁砧，再取得复制它的「炼成攻击」；强化层数由铁砧结晶决定。',
    '09_chikage_a1':'绊：读取对手手牌张数，用「奋迅」和「机关纸伞」创造攻击机会，再决定毒与手牌压力的先后。',
    '10_kururu_a1':'探：先备齐「最终探索」的攻击机巧，猜中两次触发世纪的大发现；完整取得王牌与壮绝旅程的流程见下方。',
    '10_kururu_a2':'友情：齿轮框除完成机巧外，还可能要求使用其他女神的牌来组装；用搭档留在有效区域的牌触发追加攻击与深层连接。',
    '11_thallya_a1':'新型：「Quick Change」封印变形牌只提供其常时与追加基本动作，跳过变形时效果；真正变形用「BlackBox NEO」等牌按条件完成。',
    '12_raira_a1':'岚：消耗风神或雷神槽使用岚之力；先看本次准备花几格、选哪一槽，再按岚之力组件执行对应效果。',
    '13_utsuro_a1':'尘：以残响装置复苏终焉之影，把普通牌库换成三张终焉牌；新幕与再演获得夙愿的先后不同，见下方当前版本流程。',
    '14_honoka_a1':'勾玉：「樱之双剑」与「影之两手」来回交换；王牌开花会检查当时虚的数量，再决定走哪条后继路线。',
    '15_korunu_a1':'徒神：会冻结自己的装。「冰棱被」展开时冻结自己，展开中又改变己方冻结标记的伤害处理；使用「砺锋祭礼」前核对双方冻结与对方命。',
    '16_yatsuha_a1':'花：用「八叶镜的徒樱」逐步把八叶牌交换为完全态；每次选择牌所在区域与发动时机都依当前版本牌文。',
    '16_yatsuha_aa1':'魂：由「素未相识的世界」取得渐染色彩的世界，旅途归来后从回忆拿回完全态牌；旅途完整步骤见下方。',
    '17_hatsumi_a1':'信赖：潜水时秘密选择潜水前进或后退，等对手用牌或自己下回合开始时揭示；由此改变当前回合的距离，配合海域控制。',
    '19_megumi_a1':'虚拟树：准备虚拟树组件；「彼方之掌」接入虚拟树后，把种子放到树的起点，逐步利用种子所在区域与效果攻击触发自己的牌。',
    '22_renri_a1':'遗物：准备三张遗物。「神授」在重组前与遗物交换；带伪证设置的名称可在重组前用盖牌伪证，带回归的牌在对手反证失败时按规则回到遗物。',
    '26_innealra_o1':'过去：每次共鸣结算过去位置的牌。命运可能限制本回合攻击或基本动作，共鸣前先检查它是否会中断原计划。',
    '26_innealra_o2':'现在：每次共鸣结算现在位置的牌，用它调整双方装和距离；先安排共鸣，再利用本回合已经共鸣的攻击强化。',
    '26_innealra_o3':'未来：每次共鸣结算未来位置的牌，并管理独立的迷失结晶；同一命运对规则共鸣与效果共鸣可能有不同处理。'
  };
  function characterGuide(owner) {
    const intro=introductions[owner.base]?.slice();
    if(!intro) return '';
    const re=season.id.startsWith('re-');
    if(owner.id==='01_yurina_a1') intro[1]='先用基本动作进入「乱打」的攻击距离，确认决死是否生效后再攻击；用「响炮」的破弃攻击和搭档牌组织后续。';
    if(owner.id==='04_tokoyo_a1') intro[1]='先确认集中力与已使用王牌，再在「奏流」的距离内攻击，按当前牌文决定回到牌库顶或底；用搭档对应牌衔接二重奏。';
    if(owner.id==='12_raira_a1') {
      intro[1]='先用搭档牌积累风雷，再用「暴风」攻击；攻击后按牌文使用岚之力，选择风或雷并支付 1–3 格，结算对应一项。六项效果见下方。';
      intro[2]='岚之力需要由卡牌效果触发；选风或雷的一槽支付，按实际降低量结算那一档，无法把两槽拼起来支付。';
    }
    if(owner.base==='12') {
      intro[0]=re?'再演：风神槽、雷神槽初始为 0，上限各为 20。使用另一位女神的卡牌时，立即选择风或雷增加 1，再继续该牌的结算。':'新幕：风神槽、雷神槽初始为 0，上限各为 20。使用其他女神的牌时，该牌带电；按规则主动解除带电，才选择一槽增加 1。可在该牌进入使用中时解除自身带电，也可在重组前或主要阶段的标准行动中解除带电。';
      const timing=re?'例如先使用一张搭档牌，立即让雷神槽 +1；该牌内若有读取风雷的效果，读取增加后的数值。':'例如搭档牌进入使用中时，选择解除该牌的带电，让雷神槽 +1；也可先保留带电，在重组前或标准行动中再解除。';
      intro[1]=timing+(owner.id==='12_raira_a1'?'之后用「暴风」攻击，在攻击后选择风或雷的一槽支付 1–3 格，结算岚之力。六项效果见下方。':'之后再用「风雷击」，按此时两槽中较小的数值计算效果。');
      if(!re) intro[2]+=' 带电牌仅在自己的使用中、弃牌、付与及王牌区保持带电；移到其他区域、换到对方区域或王牌变未使用会解除状态，这些自动解除本身不加槽。';
    }
    if(owner.id==='19_megumi_a1') {
      intro[1]='使用「虚拟击」等付与，让种子参与付与；接入虚拟树后，种子从付与回土壤时可沿树的连接播种。自己的主要阶段开始时，树上最低处一枚种子回土壤，并触发该位置的散华效果。';
      intro[2]='树上每格至多一枚种子。放入树的是土壤中未萌芽的种子；「空闪」另检查土壤种子是否全已萌芽。各分支效果见下方。';
    }
    const official=re?'https://furuyoni.sekiseiro.com/re/rules/comprehensive-rule/append/':'https://bakafire.main.jp/furuyoni/na/dl/furuyoni_comprehensive_rule.pdf';
    const example=owner.cards.find(c=>c.kind==='normal' && c.text && c.id.includes('_'+owner.id+'_')) || owner.cards.find(c=>c.kind==='normal' && c.text);
    const variant=variantIntroductions[owner.id];
    return `<section class="panel mechanism-guide" id="character-guide"><h2>${esc(owner.name)} · 上手教程</h2><p class="meta">${esc(season.label)} · ${esc(owner.trait)} · 回合安排示例</p><ol>${intro.map((text,i)=>`<li><strong>${['准备与核心机制','一回合怎么安排','容易误解的地方'][i]}</strong><p>${esc(text)}</p></li>`).join('')}${variant?`<li><strong>本形态的重点</strong><p>${esc(variant)}</p></li>`:''}</ol>${example?`<details><summary>对照本赛季示例牌：${esc(example.name)}</summary><p class="meta">${esc([example.type,cardStats(example)].filter(Boolean).join(' · '))}</p><p class="rules">${esc(example.text)}</p></details>`:''}<p><a href="${official}" target="_blank" rel="noopener">${re?'再演':'新幕'}官方综合规则</a> · <a href="${re?'https://furuyoni.sekiseiro.com/re/rules/faq/':'https://bakafire.main.jp/furuyoni/na/rule.html'}" target="_blank" rel="noopener">官方规则与问答</a>${owner.base==='12'&&re?' · <a href="https://furuyoni.sekiseiro.com/re/rules/renewal/" target="_blank" rel="noopener">官方：风雷增长时机变更</a>':''}</p></section>`;
  }
  function scopedGuide(owner,card) {
    const id=card?.lineage || card?.id?.replace(/^(na|re)_/,'') || '';
    const re=card ? card.id.startsWith('re_') : season.id.startsWith('re-');
    const source=re?'https://furuyoni.sekiseiro.com/re/rules/comprehensive-rule/append/':'https://bakafire.main.jp/furuyoni/na/dl/furuyoni_comprehensive_rule.pdf';
    if(owner.id==='12_raira_a1' && !card) return {title:'雷螺（岚）· 六种岚之力',url:source+(re?'':'#page=50'),translation:'10',steps:[
      ['何时使用','仅在卡牌写出“使用岚之力”的时机执行，例如「暴风」攻击后。选择风神槽或雷神槽，再把该槽降低 1–3，按槽与实际降低量选定效果。'],
      ['风神 1 / 2 / 3','降低 1：距↔虚（1）。降低 2：抽 1 张牌，再盖伏 1 张手牌。降低 3：自己获得 1 集中力，对手失去 1 集中力。'],
      ['雷神 1 / 2 / 3','降低 1：本回合下一次自己的攻击 +1/+0。降低 2：进行距离 0–4、伤害 1/1 的攻击。降低 3：本回合下一次自己对装伤害不为“-”的攻击 +0/+1。'],
      ['按效果安排顺序','风神 1 可调距后继续连打，风神 2 换手牌；雷神 1、3 留给下一次符合条件的攻击。由卡牌触发的岚之力也视为那张卡牌的效果。']
    ]};
    if(owner.id==='19_megumi_a1' && !card) return {title:'希（虚拟树）· 播种、开花与散华',url:source,steps:[
      ['接入虚拟树','「彼方之掌」创造虚拟树，并从土壤放一枚种子到 1。付与上的种子回到土壤时，每回去一枚，可从土壤选一枚未萌芽种子，放到已有树种连接的空位；没有可放连接位时，尝试放到空的 1。破绽处理使种子回土壤时不触发这次播种。'],
      ['树的连接','1 连接 2-1、2-2；2-1 连接 3-1、3-2；2-2 连接 3-2、3-3。每格至多一枚，按连接放置新种子。'],
      ['主要阶段开始先散华','选树上最低层的一枚种子，作为未萌芽种子送回土壤。种子离开有散华时效果的位置时，立即结算该效果：2-1 攻击距离 3–6、3/1；2-2 攻击距离 0–3、1/1，再虚→距（1）。'],
      ['顶层的效果','3-1 开花中：自己回合首次对对方命造成伤害时，可做一次装附或聚气。3-3 开花中：自己回合首次对对方装造成伤害时，可做一次离脱或后退。3-2 散华时：公开并使用自己构筑未选的一张非全力、非付与王牌；其离开使用中时改为移除。'],
      ['排一回合','先检查最低层种子回收是否产生攻击，再用「虚拟击」等效果攻击衔接「一幕之叶」；让付与的种子返回土壤时沿连接补种，为下回合最低层回收准备散华。']
    ]};
    if(owner.id==='10_kururu_a1' && (!card || /^10_kururu_a1_s_3(?:_|$)/.test(id))) return {
      title:'枢（探）· 世纪的大发现与壮绝旅程',url:source+(re?'':'#page=45'),translation:'08',faq:true,
      steps:[
        ['先完成最终探索','机巧满足后，每次猜中盖牌名称，在「最终探索」上放 1 个场外结晶；累积到 2 个就进行世纪的大发现。'],
        ['拿走未选的王牌','查看对方王牌，再选自己或对方一名玩家。把该玩家眼前构筑时未选、留在游戏外的全部王牌，以未使用状态加入自己的王牌区，所有者也变为自己。'],
        ['获得壮绝旅程','从自己的追加牌中获得未使用的「壮绝旅程」（日文：ぐらんがりばー，亦称大冒险）。移除产生大发现的牌；该牌本回合无法再使用。壮绝旅程本身仍须先使用，成为已使用后才令自己的王牌消费为 0。'],
        ['记住重用时机','只有在「最终探索」已使用时发生的重组或全力牌使用，才累积结束阶段的免费使用机会，每次各给一次。大发现只取得游戏外的构筑剩余王牌；追加牌与被效果移除的牌均不在其中。']
      ]
    };
    if(owner.id==='13_utsuro_a1' && (!card || /^13_utsuro_a1_s_1(?:_|$)/.test(id))) {
      const trigger=card || owner.cards.find(c=>c.lineage==='13_utsuro_a1_s_1');
      const oldEnchant=trigger?.type==='付与', oldAction=trigger?.type==='行动';
      return {title:'虚路（尘）· 终焉之影复苏',url:source+(re?'':'#page=51'),translation:'11',faq:true,steps:[
        ['何时复苏',oldEnchant?'此为新幕 S4 付与版：虚达到 13 且自己命为 6 以下时，牌上的结晶才会移动；仅在开始阶段破弃时复苏。':oldAction?'此为新幕初收录行动版：处于已使用状态后，双方任一结束阶段虚达到 13 时复苏。':'此为'+(re?'再演 S1-2':'新幕 S8-2 起')+'攻击版：使用后带有终端；处于已使用状态后，双方任一结束阶段虚达到 13 时复苏。'],
        ['移除原来的普通牌','将自己牌库、弃牌、盖牌、付与及手牌中的全部非王牌移出游戏，附带的结晶送至虚。付与牌的破弃效果跳过，王牌保留。'],
        ['换成终焉牌库',re?'将「背离万象歼灭之影」「灭逝吾身归往静寂」「终焉，降临」放入弃牌，同时以已使用状态获得「夙愿」，再重组牌库。夙愿在这次重组前已生效。':'将「背离万象歼灭之影」「灭逝吾身归往静寂」「终焉，降临」放入弃牌，再进行重组。此时尚未获得「夙愿」，这次重组照常处理生命支付。'],
        ['继续结算残响牌文',re?'复苏完成后抽 1 张牌；命为 6 以上时将命的结晶送到虚，降至 5，然后移除残响装置。':(oldEnchant||oldAction)?'复苏后移除残响装置，从追加牌以已使用状态获得「夙愿」，抽 1 张牌。此历史版本没有把命降至 5 的后续处理。':'复苏后移除残响装置，从追加牌以已使用状态获得「夙愿」，抽 1 张牌；命为 6 以上时将命的结晶送到虚，降至 5。夙愿防止伤害，仍需照常处理牌文要求的结晶移动。']
      ]};
    }
    if(owner.id==='16_yatsuha_aa1' && (!card || /^16_yatsuha_aa1_n_7(?:_|$)/.test(id))) return {
      title:'八叶（魂）· 渐染色彩的世界与散樱代的旅途',url:source+(re?'':'#page=54'),translation:'14',steps:[
        ['取得并使用旅途牌','「素未相识的世界」破弃后，取得未使用的「渐染色彩的世界」。使用后任选一个起点，从虚移 1 枚结晶到回忆区对应位置。整局只出发一次。'],
        ['双方回合都前进','「渐染色彩的世界」已使用后，每个回合的开始阶段开始时，先结算所在地，再顺时针移动一格：1→2→3→4→1。'],
        ['四处停留的效果','1：获得 1 集中力。2：选双方任意一张付与，将 1 枚结晶在该牌与虚之间移动。3：把自己一张弃牌或盖牌放到牌库底。4：抽 1 张牌。'],
        ['第二次回到起点时归途','第二次将要结算起点时改为归途：手牌至多保留 1 张，把牌库、弃牌、盖牌、付与及其余手牌中属于自己的通常牌放入回忆，跳过付与的破弃效果；回忆区结晶送至虚，获得未使用的「她眼中的散樱代」。'],
        ['从回忆拿回完全态','回忆中的牌效果暂停；属于自己的牌从回忆回手时，可以公开，若为八叶的牌则变为完全态。「她眼中的散樱代」使用后，抽牌可改为从回忆拿牌，重组伤害可改为公开并移除一张回忆牌。']
      ]
    };
    return null;
  }
  function renderGuide(guide,detail=false) {
    if(!guide) return '';
    return `<section class="${detail?'':'panel '}mechanism-guide"${detail?'':' id="mechanism"'}><h${detail?'3':'2'}>${esc(guide.title)}</h${detail?'3':'2'}><ol>${guide.steps.map(([label,rule])=>`<li><strong>${esc(label)}</strong><p>${esc(rule)}</p></li>`).join('')}</ol><p><a href="${esc(guide.url)}" target="_blank" rel="noopener">官方综合规则（${guide.url.includes('/re/')?'再演':'新幕'}）</a>${guide.translation?` · <a href="https://witchsand.github.io/furuyoni-rules/rules/additional/${guide.translation}/" target="_blank" rel="noopener">新幕简中民间翻译</a>`:''}${guide.faq?' · <a href="https://furuyoni.sekiseiro.com/re/rules/faq/" target="_blank" rel="noopener">官方 FAQ</a>':''}</p></section>`;
  }
  function communityNotes(owner) {
    const note=window.FURUYONI_NOTES?.[owner.base];
    if(!note) return '';
    const storyPage=owner.base==='26'?'text_story_origin'+owner.id.slice(-1):'text_story';
    const story='https://main-bakafire.ssl-lolipop.jp/furuyoni/na/images/chara/'+owner.base+'/'+storyPage+'.png';
    return `<section id="community-notes" class="panel community-notes"><h2>角色备注</h2>
      <p class="meta">玩家简称　${esc(note.alias)}</p><p>${esc(note.lore)}</p>${note.aside&&(owner.base!=='06'||owner.cards.some(c=>c.name==='明灭如灯'))?`<p>${esc(note.aside)}</p>`: ''}
      <p class="note-sources"><a href="${story}" target="_blank" rel="noopener">官方人物小传</a> · <a href="${route('guides',season.id,owner.id)}">${esc(goddessName(owner))}的角色攻略</a></p></section>`;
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
    const list=entries=>`<ul class="guide-sources">${entries.map(r=>`<li><a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.title)}</a><small>${esc(r.author)} · ${esc(r.edition)}</small><p>${esc(r.summary)}</p></li>`).join('')}</ul>`;
    return (current.length?list(current):'')+(archive.length?`<details class="guide-archive"${current.length?'':' open'}><summary>其他赛季和历史参考（${archive.length}）</summary>${list(archive)}</details>`:'');
  }
  function strategyGuides(selected) {
    const src=window.FuruyoniGuideSources, reviews=window.FuruyoniCardReviews;
    if(!src) return '<p class="panel">攻略来源未加载，请刷新重试。</p>';
    activeCards=[];
    function reviewRow(owner,c,label='',related='') {
      const i=activeCards.push({f:owner,c})-1;
      return `<div class="review-row"><dt><button type="button" class="review-face" data-card="${i}" aria-label="放大${esc(c.name)}牌面">${cardFace(c,i)}</button><button type="button" class="guide-card-name" data-card="${i}">${esc(c.name)}</button></dt><dd>${label?`<small class="meta">${esc(label)}</small>`:''}${esc(reviews.get(c))}</dd>${related?`<dd class="review-versions">${related}</dd>`:''}</div>`;
    }
    const chooser=`<label class="guide-picker">选择女神与形态 <select id="guide-form"><option value="">攻略目录</option>${[...goddessGroups().values()].map(forms=>`<optgroup label="${esc(goddessName(forms[0]))}">${options(forms,selected?.id)}</optgroup>`).join('')}</select></label>`;
    const jumps=(id,items)=>`<nav class="guide-jumps" aria-label="攻略页内目录">${items.map(([key,title])=>`<a href="${route('guides',season.id,id)}/${key}">${title}</a>`).join('')}</nav>`;
    if(!selected) {
      const roster=[...goddessGroups().values()].map(([f])=>`<a class="roster-item" href="${route('guides',season.id,f.id)}">${image(f.thumb||f.portrait,'')}<span>${esc(goddessName(f))}</span></a>`).join('');
      const legacy=window.FuruyoniGuideDecks.legacySources;
      const legacyPanel=season.id==='re-s1-2'&&legacy.length?`<details class="panel"><summary>再演 S1 · 当前未收录形态的投稿</summary><ul>${legacy.map(d=>`<li><a href="${esc(d.sourceDataUrl)}" target="_blank" rel="noopener">${esc(d.label)}</a> · ${esc(d.author)} · ${esc(d.date)}<p>${esc(d.reason)}。<a href="${esc(d.sourceUrl)}" target="_blank" rel="noopener">查看原选牌</a></p></li>`).join('')}</ul></details>`:'';
      const sharedHistory=Object.entries(D.lines).filter(([id])=>id.startsWith('00_')).flatMap(([,rows])=>rows);
      return `<article class="strategy-page"><div class="heading"><h1>攻略</h1>${chooser}</div>
        ${jumps('index',[['roster','选女神'],['examples','看牌表'],['general','通用攻略'],['books','完整文集']])}
        <section id="guide-roster" class="roster-box"><h2>按女神查攻略</h2><div class="roster">${roster}</div></section>
        <section id="guide-examples" class="panel"><h2>有完整牌表的社区构筑</h2><ul class="guide-examples">
          <li><a href="${route('guides','na-s10-2','10_kururu_a2')}/builds">铳／友 · 双柱牌表</a><small>answer · 新幕 S10-2</small></li>
          <li><a href="${route('guides','re-s1-2','11_thallya_a1')}/builds">书／新／橇 · 3Pick</a><small>あかさき · 再演 S1 原文，S1-2 牌表适配</small></li>
          <li><a href="${route('guides','re-s1-2','04_tokoyo_a1')}/builds">伞／笛 · 双柱牌表</a><small>Adrian · 再演 S1 投稿，S1-2 牌表适配</small></li></ul></section>
        ${legacyPanel}<section id="guide-general" class="panel"><h2>通用攻略</h2>${guideSources(src.general)}</section>
        <section id="guide-books" class="panel"><h2>完整文集与系列</h2>${guideSources(src.collections)}</section>
        ${reviews?`<details class="panel"><summary>起源共通牌 · 历史版本简评</summary><dl class="guide-cards">${sharedHistory.map(({c,label})=>reviewRow({name:'起源共通牌'},c,label)).join('')}</dl></details>`:''}
        <section class="panel"><h2>来源与致谢</h2><p>感谢以上作者公开分享攻略、牌表与对战经验。点击标题可阅读原作，各篇沿用作者写作时的赛季。标有“站内原创”的牌评和构筑由本站编写。</p></section></article>`;
    }
    const note=window.FURUYONI_NOTES[selected.base];
    const raikaku=season.id==='re-s1-2'&&['01_yurina_a2','03_himika_o'].includes(selected.id)
      ? '<aside><h3>比赛中的心／铳</h3><p>再演 S1 第二回天音杯雷阁王座战，多组上位阵容带了摇波（心）和绯弥香（铳），冠军也用了这对搭档。当时《问答》能拉开距离，正好接上铳的射程。S1-2 缩短了《问答》的射程，并把反冲燃烧换回麦林加农炮。</p><a href="https://blog.sekiseiro.com/posts/2026110601" target="_blank" rel="noopener">碩星楼 · 再演 S1-2 官方更新说明</a></aside>':'';
    const cardButton=(owner,card)=>{
      const i=activeCards.push({f:owner,c:card})-1;
      return `<button type="button" class="guide-card-name" data-card="${i}" title="查看牌面">${esc(card.name)}</button>`;
    };
    const reviewGroups=!reviews?'<p>牌评资料未加载，请刷新重试。</p>':Object.entries(kinds).map(([kind,label])=>{
      const cards=selected.cards.filter(c=>c.kind===kind);
      if(!cards.length) return '';
      return `<h3>${label}</h3><dl class="guide-cards">${cards.map(c=>{
        const versions=(D.lines[c.lineage]||[]).filter(r=>r.c.id!==c.id);
        const history=versions.length?`<details><summary>相关版本或同牌位替换牌</summary><dl class="guide-cards">${versions.map(r=>reviewRow(selected,r.c,r.label)).join('')}</dl></details>`:'';
        return reviewRow(selected,c,'',history);
      }).join('')}</dl>`;
    }).join('');
    return `<article class="strategy-page" data-guide-form="${esc(selected.id)}"><a href="${route('guides')}">‹ 攻略目录</a>
      <div class="heading"><h1>${esc(selected.name)}攻略</h1>${chooser}</div>
      ${jumps(selected.id,[['assessment','女神评测'],['builds','构筑牌表'],['reviews','逐卡简评'],['reading','延伸阅读']])}
      <section id="guide-assessment" class="panel"><h2>女神评测</h2><p class="meta">站内评测</p><p>${esc(note.play)}</p>${note.variants?.[selected.id]?`<p><strong>${esc(formTitle(selected))}</strong>　${esc(note.variants[selected.id])}</p>`:''}<a href="${route('cards',season.id,selected.id)}">查看角色教程与牌面</a></section>
      <section id="guide-builds" class="panel"><h2>2Pick 与 3Pick 构筑</h2>${window.FuruyoniGuideDecks.render(season,selected,cardButton)}${raikaku}</section>
      <section id="guide-reviews" class="panel"><div class="heading"><h2>逐卡简评</h2>${selected.base==='11'?thallyaToggle():''}</div><p class="meta">${esc(reviews?.label||'站内原创简评')} · ${esc(season.label)}</p>${reviewGroups}</section>
      <section id="guide-reading" class="panel"><h2>延伸阅读与致谢</h2>${guideSources(src.byBase[selected.base]||[])}</section></article>`;
  }
  function mechanismGuide(){
    const scoped=scopedGuide(form);
    if(scoped) return renderGuide(scoped);
    const guide=guides[form.base];
    if(!guide) return '';
    return `<section class="panel mechanism-guide" id="mechanism"><h2>${guide.title}</h2><ol>${guide.steps.map(([label,rule])=>`<li><strong>${label}</strong><p>${rule}</p></li>`).join('')}</ol><p><a href="https://bakafire.main.jp/furuyoni/na/dl/furuyoni_comprehensive_rule.pdf#page=${guide.source}" target="_blank" rel="noopener">官方新幕综合规则</a></p></section>`;
  }
  function library() {
    const art = form.portrait || form.cards.find(c=>c.art)?.art || '';
    const groups=goddessGroups(), roster=[...groups.values()].map(([original])=>original), variants=groups.get(form.base);
    return `<section class="hero">${art?`<img class="hero-art" src="${esc(art)}" alt="">`:''}<div class="orbit"></div><div class="hero-content"><p class="eyebrow"><i></i>女神牌谱　/　${esc(season.label)}</p><h1>${esc(form.name)}</h1><p class="hero-trait">${esc(form.trait || '女神卡牌')}</p><div class="actions">${btn('角色教程','character-guide','light')}<a class="ghost guide-hero-link" href="${route('guides',season.id,form.id)}">角色攻略</a>${btn('查看说明书','manual','ghost')}${btn('加入构筑','build-here','ghost')}</div></div></section>
    <section class="roster-box"><div class="heading"><h2>女神一览</h2><span>${roster.length} 位女神</span></div><div class="roster">${roster.map(f=>`<a class="roster-item ${f.base===form.base?'current':''}" href="${route('cards',season.id,f.id)}">${f.thumb||f.portrait?image(f.thumb||f.portrait,''):`<i>${esc(f.name.slice(0,1))}</i>`}<span>${esc(goddessName(f))}</span></a>`).join('')}</div></section>
    <section><div class="heading"><h2>${esc(form.name)}的卡牌</h2><div class="card-tools">${form.base==='11'?thallyaToggle():''}<label class="search">⌕ <input id="query" value="${esc(query)}" placeholder="搜索本赛季牌名或效果" aria-label="搜索本赛季牌名或效果"></label>${zoomControls()}</div></div>
    <nav class="tabs form-tabs" aria-label="女神形态">${variants.map(f=>`<a href="${route('cards',season.id,f.id)}"${f.id===form.id?' aria-current="page"':''} title="${esc(f.name)}">${image(f.thumb||f.portrait,'','choice-avatar')}<span>${esc(formTitle(f))}</span></a>`).join('')}</nav><p class="touch-card-hint">点按牌面可查看大图和完整牌文。</p><div id="cards"></div></section>${cardSupplements(form)}${characterGuide(form)}${mechanismGuide()}${communityNotes(form)}`;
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
    for(const section of app.querySelectorAll('#mechanism, #character-guide, #card-supplements, #community-notes')) section.hidden=Boolean(query);
    paintGrid();
  }
  function manual() {
    const m=form.manual;
    let rows=Array.isArray(m)?m:[m];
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
    return `<div class="page-title"><span class="eyebrow">${esc(season.label)}</span><h1>组卡工坊</h1></div><div class="builder-layout"><aside class="panel"><h2>选择女神</h2><div class="tabs">${[2,3].map(n=>`<button data-mode="${n}" class="${d.mode===n?'active':''}">${n===2?'双':'三'}女神</button>`).join('')}</div>${choiceTable(d)}</aside><section class="panel deck-main"><div class="heading"><h2>构筑牌组</h2><div class="deck-toolbar"><span>${d.forms.length} / ${d.mode} 位女神</span>${group.some(id=>lookup(id)?.base==='11')?thallyaToggle():''}${group.length?zoom:''}</div></div>${group.length?`${duos.length>1?`<div class="tabs wrap">${duos.map((p,i)=>`<button data-pair="${i}" class="${i===pairIndex?'active':''}">${p.map(x=>esc(lookup(x).name)).join(' · ')}</button>`).join('')}</div>`:''}<div class="heading"><b id="deck-counts">${deckCounts(selected)}</b><div class="actions">${btn('清空本组','clear-pair')}<button type="button" data-act="export-deck" class="primary" ${exportable(d)&&!exportBusy?'':'disabled'}>导出卡组图片</button></div></div><p class="hint">点按选牌。触屏长按、鼠标按住右键可查看大图。</p>${galleries}${imagePreview}`:'<p class="empty">请先选择女神</p>'}</section></div>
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
    app.innerHTML=banner()+(page==='cards'?library():page==='decks'?decks():page==='history'?history():page==='guides'?strategyGuides(next.forms.find(f=>f.id===parts[2])):'<div id="tool"></div>');
    applyCardZoom();
    if(page==='cards') renderCards();
    if(page==='guides') paintGrid();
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
      const next=editions.find(s=>s.id===e.target.value);
      const guideForm=page==='guides'&&$('#guide-form')?.value&&next.forms.find(f=>f.id===form.id);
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
      if(a==='character-guide') {
        const guide=characterGuide(form).replace(' id="character-guide"','');
        const mechanism=mechanismGuide().replace(' id="mechanism"','');
        modal(`<article class="manual">${guide}${mechanism}${btn('返回牌库','close-tutorial','primary')}</article>`,form.name+' · 角色教程');
        return;
      }
      if(a==='close-tutorial')return dlg.close();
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
  function scrollToGuideSection() {
    if(page!=='guides') return false;
    const section=document.getElementById('guide-'+location.hash.split('/')[4]);
    if(!section || !section.matches('.strategy-page > section')) return false;
    section.scrollIntoView();
    return true;
  }
  window.addEventListener('hashchange',()=>{
    const guideRoute=app.querySelector('[data-guide-form]')?.dataset.guideForm;
    if(guideRoute && location.hash.startsWith(route('guides',season.id,guideRoute)+'/') && scrollToGuideSection()) return;
    const previous={season,page,scroll:window.scrollY};
    render();
    if(!scrollToGuideSection()) window.scrollTo({top:page===previous.page&&season===previous.season&&page!=='guides'?previous.scroll:0,behavior:'instant'});
  });
  render();
  scrollToGuideSection();
})();
