(() => {
  'use strict';
  const $=s=>document.querySelector(s), seeds={}, sessions=new Map();
  const startBoard={distance:4,dust:2,selfLife:10,selfAura:3,selfFlare:0,oppLife:10,oppAura:3,oppFlare:0,selfFocus:0,oppFocus:0};
  const zones={distance:'间距',dust:'虚',selfLife:'我方命',selfAura:'我方装',selfFlare:'我方气',oppLife:'对方命',oppAura:'对方装',oppFlare:'对方气',selfFocus:'我方集中力',oppFocus:'对方集中力'};
  const reverse=Object.fromEntries(Object.entries(zones).map(([k,v])=>[v,k]));
  const cap=k=>k.endsWith('Focus')?2:k.endsWith('Aura')?5:k==='distance'?10:999;
  const simple=()=>({name:'',type:'攻击',kind:'normal',cost:'',charge:'',range:'',damage:'',text:'',image:'',art:'',id:''});
  let paintPromise, ctx;
  function seed(page,item){seeds[page]=item;}
  function blankSession(){return {diy:null,custom:null,card:null,board:{...startBoard},undo:[],log:[],target:'aura',played:1,hand:2,program:'',mode:'original'};}
  function title(t){return `<div class="page-title"><p class="eyebrow">${ctx.esc(ctx.season.label)}</p><h1>${t}</h1></div>`;}
  const field=(id,label,value='',other='')=>`<label>${label}<input id="${id}" value="${ctx.esc(value)}" ${other}></label>`;
  function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  function cardPicker(item) {
    return `<div class="fieldpair"><label>女神<select id="tool-form">${ctx.options(ctx.season.forms,item.f.id)}</select></label><label>卡牌<select id="tool-card">${ctx.options(item.f.cards,item.c.id)}</select></label></div>`;
  }
  function bindPicker(item,chosen) {
    $('#tool-form').onchange=e=>{const f=ctx.season.forms.find(x=>x.id===e.target.value);chosen({f,c:f.cards[0]});};
    $('#tool-card').onchange=e=>chosen({f:item.f,c:item.f.cards.find(x=>x.id===e.target.value)});
  }
  function diy(t) {
    const {esc,toast}=ctx;
    if(seeds.diy){const {c,f}=seeds.diy;t.diy={...simple(),...c,author:f.name};t.diyItem={f,c};delete seeds.diy;}
    if(!t.diy){const f=ctx.form,c=f.cards[0];t.diy={...simple(),...c,author:f.name};t.diyItem={c,f};}
    const c=t.diy,item=t.diyItem,view=$('#tool');
    const select=(id,label,map,v)=>`<label>${label}<select id="${id}">${map.map(([key,n])=>`<option value="${key}" ${v===key?'selected':''}>${n}</option>`).join('')}</select></label>`;
    view.innerHTML=title('自定义卡牌')+`<div class="tools-layout"><section class="panel fields"><h2>牌面编辑</h2>${cardPicker(item)}<div class="actions"><button id="blank">新建空白卡</button><button id="source">读取所选卡牌</button></div>${field('cname','牌名',c.name,'maxlength="48"')}${field('cauthor','所属女神',c.author,'maxlength="40"')}<div class="fieldpair">${select('ckind','类别',[['normal','通常牌'],['special','王牌'],['extra','追加牌']],c.kind)}${select('ctype','牌型',['攻击','行动','付与'].map(x=>[x,x]),/攻击/.test(c.type)?'攻击':/付与|附与|付予/.test(c.type)?'付与':'行动')}</div><div class="fieldpair">${select('csub','副类别',[['','无'],['对应','对应'],['全力','全力']],/对应/.test(c.type)?'对应':/全力/.test(c.type)?'全力':'')}${field('ccost','消耗',c.cost)}</div><div class="fieldpair">${field('crange','攻击距离',c.range)}${field('cdamage','伤害（装/命）',c.damage)}</div>${field('ccharge','纳',c.charge)}<label>卡牌效果<textarea id="ctext" maxlength="620">${esc(c.text)}</textarea></label><label>替换立绘<input id="upload" type="file" accept="image/png,image/jpeg,image/webp"></label></section><section class="panel"><button type="button" class="preview-trigger diy-preview" data-card-preview aria-label="放大实时卡面"><canvas id="preview" class="preview-card"></canvas></button><div class="actions"><button class="primary" id="png">导出简中卡图</button><button id="template">导出空白牌框</button><button id="to-lab">测试此卡</button></div></section></div>`;
    ctx.registerPreview?.($('.diy-preview'),()=>({f:item.f,c:{...c,fullFace:false}}));
    bindPicker(item,next=>{t.diyItem=next;t.diy={...simple(),...next.c,author:next.f.name};diy(t);});
    function paint(){
      Object.assign(c,{name:$('#cname').value,author:$('#cauthor').value,kind:$('#ckind').value,type:[$('#ctype').value,$('#csub').value].filter(Boolean).join(' / '),text:$('#ctext').value,cost:$('#ccost').value,range:$('#crange').value,damage:$('#cdamage').value,charge:$('#ccharge').value});
      paintPromise=CardPainter.draw($('#preview'),c,c.author);
    }
    view.querySelectorAll('.fields input:not([type=file]),.fields textarea,.fields select:not(#tool-form):not(#tool-card)').forEach(el=>el.oninput=paint);
    $('#blank').onclick=()=>{t.diy={...simple(),author:item.f.name};diy(t);};
    $('#source').onclick=()=>{t.diy={...simple(),...item.c,author:item.f.name};diy(t);};
    $('#upload').onchange=async e=>{
      const file=e.target.files[0];if(!file)return;
      try{const bitmap=await createImageBitmap(file);const canvas=document.createElement('canvas');const scale=Math.min(1,1500/Math.max(bitmap.width,bitmap.height));canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();c.art=canvas.toDataURL('image/webp',.93);paint();}catch{toast('图片读取失败');}
    };
    $('#png').onclick=async()=>{try{await paintPromise;$('#preview').toBlob(blob=>blob?download(blob,(c.name||'自定义卡牌')+'.png'):toast('导出图片失败'),'image/png');}catch{toast('请通过网站地址打开以导出卡图');}};
    $('#template').onclick=()=>{const base=/攻击/.test(c.type)?'attack':/付与/.test(c.type)?'enhance':'action';const a=document.createElement('a');a.href='assets/digital/diy/'+(c.kind==='special'?'starter/special-'+base:'parts/common/'+base)+'.png';a.download='空白'+c.type+'.png';a.click();};
    $('#to-lab').onclick=()=>{t.custom={...c,id:'diy',fullFace:false};t.card={f:item.f,c:t.custom};t.mode='custom';ctx.go('lab');};
    paint();
  }
  function scriptRun(board,program) {
    const b={...board},events=[];
    for(const line of program.split('\n').map(x=>x.trim()).filter(Boolean)){
      const p=line.split(/\s+/);
      if(p[0]==='断言'&&p.length===3){
        const k=reverse[p[1]],n=Number(p[2]);if(!k||!Number.isInteger(n)||b[k]!==n)throw Error('断言失败：'+line);events.push(line+'，通过');continue;
      }
      const [from,to]=[reverse[p[1]],reverse[p[2]]],n=Number(p[3]);
      if(p[0]!=='移动'||p.length!==4||!from||!to||from===to||!Number.isSafeInteger(n)||n<1)throw Error('指令格式有误：'+line);
      if(from.endsWith('Focus')||to.endsWith('Focus'))throw Error('集中力单独在局面中调整');
      if(b[from]<n||b[to]+n>cap(to))throw Error('结晶不足或超过区域上限：'+line);
      b[from]-=n;b[to]+=n;events.push(line);
    }
    if(!events.length)throw Error('请输入至少一条测试指令');
    return {board:b,events};
  }
  function battleBoard(board) {
    function track(key) {
      const count=board[key],dots=Array.from({length:Math.min(count,10)},()=>'<i aria-hidden="true"></i>').join('');
      return `<div class="token-track"><span>${zones[key]}</span><b>${count}</b><div>${dots}</div></div>`;
    }
    return `<div class="battleboard" aria-label="对局盘面"><div class="fighter">${['oppLife','oppAura','oppFlare'].map(track).join('')}</div><div class="middle-lane">${track('distance')}${track('dust')}</div><div class="fighter lower">${['selfLife','selfAura','selfFlare'].map(track).join('')}</div></div>`;
  }
  function lab(t) {
    const {esc,toast,season}=ctx;
    if(seeds.lab){t.card=seeds.lab;t.mode='original';delete seeds.lab;}
    if(!t.card){const f=ctx.form;t.card={f,c:f.cards[0]};}
    const item=t.card,c=item.c,isCustom=c.id==='diy';
    const native=window.OriginalEffects, supported=Boolean(native?.supported(c.id));
    const view=$('#tool'), eopts=[['original','原版效果'],['custom','自定义步骤']];
    const code=t.program;
    const available=[];
    const seen=new Set();
    for(const f of season.forms)for(const card of f.cards)if(native?.supported(card.id)&&!seen.has(card.id)){
      available.push({f,c:card});seen.add(card.id);
    }
    view.innerHTML=title('效果测试台')+`<div class="tools-layout"><section class="panel fields"><h2>待测卡牌</h2><label>已接入的原版效果<select id="ready-effects"><option value="">选择可直接结算的牌（${available.length}）</option>${available.map((v,i)=>`<option value="${i}">${esc(v.f.name)} · ${esc(v.c.name)}</option>`).join('')}</select></label>${cardPicker(isCustom?{f:item.f,c:item.f.cards[0]}:item)}${t.custom?'<button id="load-custom">载入自定义卡</button>':''}<button type="button" class="lab-card preview-trigger" data-card-preview aria-label="放大${esc(c.name || '卡面')}">${ctx.image(c.art||c.image,'')}<span><b>${esc(c.name || '自定义卡牌')}</b><small>${esc(ctx.cardStats(c))}</small></span></button><p class="rules">${esc(c.text||'无附加牌文')}</p><label>执行方式<select id="runmode">${eopts.map(([k,v])=>`<option value="${k}" ${t.mode===k?'selected':''}>${v}</option>`).join('')}</select></label>${t.mode==='custom'?`<label>测试步骤<textarea id="program" placeholder="移动 对方命 对方气 1&#10;断言 对方命 9">${esc(code)}</textarea></label><p class="hint">每行填写「移动 来源 目标 数量」或「断言 区域 数值」。区域名取自右侧局面。</p>`:`<span class="hint">${supported?'该卡已接入结算':'这张牌的原版效果尚未接入，可用自定义步骤测试。'}</span>`}<label>伤害承受区域<select id="target"><option value="aura">对方装</option><option value="life"${t.target==='life'?' selected':''}>对方命</option></select></label><div class="actions"><button class="primary" id="run" ${t.mode==='original'&&!supported?'disabled':''}>执行测试</button><button id="undo" ${!t.undo.length?'disabled':''}>撤销一步</button></div><details><summary>开发者参数</summary><div class="fieldpair">${field('played','本回合已用牌数（含本牌）',t.played,'type="number" min="1"')}${field('hand','打出后的手牌数',t.hand,'type="number" min="0"')}</div>${c.sourceLua?`<a target="_blank" rel="noopener" href="data/engine/lua/scripts/${esc(c.id)}.lua">查看原始效果脚本</a>`:''}</details></section><section class="panel"><div class="heading"><h2>测试局面</h2><button id="reset">重置局面</button></div>${battleBoard(t.board)}<div class="bench">${Object.entries(zones).map(([k,v])=>`<label>${v}<input type="number" min="0" max="${cap(k)}" step="1" data-zone="${k}" value="${t.board[k]}"></label>`).join('')}</div><div class="bench-block actions"><button id="snapshot">导出测试场景</button><label class="soft">导入场景 <input id="scenario" type="file" accept=".json" style="max-width:13em"></label></div><h3>结算记录</h3><ol class="lab-log">${t.log.map(v=>`<li>${esc(v)}</li>`).join('')||'<li>等待执行测试</li>'}</ol></section></div>`;
    ctx.registerPreview?.($('.lab-card'),()=>item);
    bindPicker(isCustom?{f:item.f,c:item.f.cards[0]}:item,next=>{t.card=next;t.mode='original';lab(t);});
    $('#ready-effects').onchange=e=>{if(e.target.value!==''){t.card=available[+e.target.value];t.mode='original';lab(t);}};
    if($('#load-custom'))$('#load-custom').onclick=()=>{t.card={f:item.f,c:t.custom};t.mode='custom';lab(t);};
    $('#runmode').onchange=e=>{t.mode=e.target.value;lab(t);};
    $('#played').onchange=e=>t.played=e.target.valueAsNumber;
    $('#hand').onchange=e=>t.hand=e.target.valueAsNumber;
    $('#target').onchange=e=>t.target=e.target.value;
    if($('#program'))$('#program').oninput=e=>t.program=e.target.value;
    function checkpoint(){t.undo.push({board:{...t.board},log:[...t.log]});if(t.undo.length>100)t.undo.shift();}
    view.querySelectorAll('[data-zone]').forEach(el=>el.onchange=()=>{
      const k=el.dataset.zone,n=el.valueAsNumber;if(!Number.isInteger(n)||n<0||n>cap(k)){el.value=t.board[k];return toast('数值超出可设置范围');}
      checkpoint();t.log.push(zones[k]+'：'+t.board[k]+' → '+n);t.board[k]=n;lab(t);
    });
    $('#run').onclick=()=>{try{
      let result;
      if(t.mode==='custom')result=scriptRun(t.board,t.program);
      else {
        const nums=String(c.damage||'').split('/').map(n=>/^\d+$/.test(n.trim())?Number(n):-1);
        const stats=c.stats || {range:c.ranges||[],aura:nums[0],life:nums[1],cost:Number(c.cost||0)};
        result=native.run(c.id,{...t.board},t.target,{...stats,playedThisTurn:t.played,handCount:t.hand});
        if(!result.ok)throw Error(result.message);
      }
      checkpoint();t.board=result.board;t.log.push(c.name+' · '+result.events.join('；'));lab(t);
    }catch(err){toast(err.message);}};
    $('#undo').onclick=()=>{Object.assign(t,t.undo.pop());lab(t);};
    $('#reset').onclick=()=>{checkpoint();t.board={...startBoard};t.log=[];lab(t);};
    $('#snapshot').onclick=()=>{const scene={format:1,season:season.id,form:item.f.id,card:c.id,custom:isCustom?t.custom:null,mode:t.mode,program:t.program,board:t.board,target:t.target,played:t.played,hand:t.hand};download(new Blob([JSON.stringify(scene,null,2)],{type:'application/json'}),'散樱测试场景.json');};
    $('#scenario').onchange=async e=>{
      try{const data=JSON.parse(await e.target.files[0].text()),f=season.forms.find(x=>x.id===data.form);
        if(data.format!==1||data.season!==season.id||!f||!['original','custom'].includes(data.mode)||!['life','aura'].includes(data.target)||typeof data.program!=='string'||data.program.length>30000)throw Error('场景格式或赛季不匹配');
        const board={};for(const k of Object.keys(zones)){const n=data.board?.[k];if(!Number.isInteger(n)||n<0||n>cap(k))throw Error('场景数值有误');board[k]=n;}
        let target=f.cards.find(x=>x.id===data.card);
        if(data.card==='diy'&&data.custom&&typeof data.custom.name==='string'){target={...simple(),id:'diy'};for(const k of ['name','type','kind','cost','charge','range','damage','text','author'])target[k]=String(data.custom[k]??'').slice(0,650);if(/^data:image\/(png|jpeg|webp);base64,/.test(data.custom.art||'')||/^assets\/[\w./-]+$/.test(data.custom.art||''))target.art=data.custom.art;t.custom=target;}
        if(!target)throw Error('场景中的卡牌不存在');
        checkpoint();Object.assign(t,{board,card:{f,c:target},mode:data.mode,program:data.program,target:data.target,played:Number.isInteger(data.played)?data.played:1,hand:Number.isInteger(data.hand)?data.hand:2,log:['已载入场景']});lab(t);
      }catch(err){toast(err.message);}
    };
  }
  function render(page,context) {ctx=context;if(!sessions.has(ctx.season.id))sessions.set(ctx.season.id,blankSession());(page==='lab'?lab:diy)(sessions.get(ctx.season.id));}
  globalThis.FuruyoniTools={render,seed,download};
})();
