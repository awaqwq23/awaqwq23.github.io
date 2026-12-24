(() => {
  'use strict';
  const $=s=>document.querySelector(s), seeds={}, sessions=new Map();
  const simple=()=>({name:'',author:'',footer:'',type:'攻击',kind:'normal',cost:'',charge:'',range:'',damage:'',text:'',image:'',art:'',id:''});
  function editable({c}) {
    return {...simple(),...c,...CardPainter.printedFields(c),costLaceration:false,
      laceration:CardPainter.damageFields(c).laceration,
      author:c.author??'',footer:c.footer??c.printedNumber??c.id??''};
  }
  let paintPromise, ctx;
  function seed(page,item){seeds[page]=item;}
  function blankSession(){return {diy:null,diyItem:null};}
  function title(t){return `<div class="page-title"><p class="eyebrow">${ctx.esc(ctx.season.label)}</p><h1>${t}</h1></div>`;}
  const field=(id,label,value='',other='')=>`<label>${label}<input id="${id}" value="${ctx.esc(value)}" ${other}></label>`;
  function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  function cropArtwork(bitmap,c) {
    const {width,height}=CardPainter.cardSizeFor(c);
    const dialog=document.createElement('dialog');
    dialog.className='art-cropper';
    dialog.setAttribute('aria-labelledby','crop-title');
    dialog.innerHTML=`<form method="dialog"><h2 id="crop-title">裁剪插画</h2>
      <p id="crop-help">固定比例 ${width}∶${height}。拖动图片或按方向键可调整位置。</p>
      <canvas width="${width}" height="${height}" tabindex="0" aria-label="插画裁剪预览" aria-describedby="crop-help"></canvas>
      <label>缩放<input type="range" min="1" max="3" step=".01" value="1"></label>
      <div class="actions crop-rotate"><button type="button" data-turn="-1">左转 90°</button><button type="button" data-turn="1">右转 90°</button></div>
      <div class="actions crop-confirm"><button value="cancel">取消</button><button class="primary" value="apply">应用插画</button></div></form>`;
    const canvas=dialog.querySelector('canvas'), g=canvas.getContext('2d');
    const slider=dialog.querySelector('input'), nudge={ArrowLeft:[-12,0],ArrowRight:[12,0],ArrowUp:[0,-12],ArrowDown:[0,12]};
    let x=0,y=0,turn=0,drag;
    const clamp=(value,limit)=>Math.max(-limit,Math.min(limit,value));
    function repaint(){
      const w=turn%2?bitmap.height:bitmap.width, h=turn%2?bitmap.width:bitmap.height;
      const scale=Math.max(width/w,height/h)*Number(slider.value);
      x=clamp(x,Math.max(0,(w*scale-width)/2));
      y=clamp(y,Math.max(0,(h*scale-height)/2));
      g.resetTransform();g.clearRect(0,0,width,height);
      g.translate(width/2+x,height/2+y);
      g.rotate(turn*Math.PI/2);g.scale(scale,scale);
      g.drawImage(bitmap,-bitmap.width/2,-bitmap.height/2);
    }
    slider.oninput=repaint;
    for(const button of dialog.querySelectorAll('[data-turn]')){
      button.onclick=()=>{turn=(turn+Number(button.dataset.turn)+4)%4;x=0;y=0;repaint();};
    }
    canvas.onpointerdown=e=>{
      if(e.button!==0||drag) return;
      const bounds=canvas.getBoundingClientRect();
      drag={id:e.pointerId,left:e.clientX,top:e.clientY,x,y,sx:width/bounds.width,sy:height/bounds.height};
      canvas.setPointerCapture(e.pointerId);
    };
    canvas.onpointermove=e=>{
      if(drag?.id!==e.pointerId) return;
      x=drag.x+(e.clientX-drag.left)*drag.sx;
      y=drag.y+(e.clientY-drag.top)*drag.sy;
      repaint();
    };
    canvas.onlostpointercapture=()=>{drag=null;};
    canvas.onkeydown=e=>{
      if(!nudge[e.key]) return;
      e.preventDefault();x+=nudge[e.key][0];y+=nudge[e.key][1];repaint();
    };
    repaint();
    document.body.append(dialog);
    return new Promise((resolve,reject)=>{
      dialog.addEventListener('close',()=>{
        try{resolve(dialog.returnValue==='apply'?canvas.toDataURL('image/webp',.95):null);}
        catch(err){reject(err);}
        finally{dialog.remove();}
      },{once:true});
      try{dialog.showModal();}catch(err){dialog.remove();reject(err);}
    });
  }
  function cardPicker(item) {
    return `<div class="fieldpair"><label>女神<select id="tool-form">${ctx.options(ctx.season.forms,item.f.id)}</select></label><label>卡牌<select id="tool-card">${ctx.options(item.f.cards,item.c.id)}</select></label></div>`;
  }
  function bindPicker(item,chosen) {
    $('#tool-form').onchange=e=>{const f=ctx.season.forms.find(x=>x.id===e.target.value);chosen({f,c:f.cards[0]});};
    $('#tool-card').onchange=e=>chosen({f:item.f,c:item.f.cards.find(x=>x.id===e.target.value)});
  }
  function diy(t) {
    const {esc,toast}=ctx;
    if(seeds.diy){t.diyItem=seeds.diy;t.diy=editable(t.diyItem);delete seeds.diy;}
    if(!t.diy){const f=ctx.form;t.diyItem={f,c:f.cards[0]};t.diy=editable(t.diyItem);}
    const c=t.diy,item=t.diyItem,view=$('#tool');
    const select=(id,label,map,v)=>`<label>${label}<select id="${id}">${map.map(([key,n])=>`<option value="${key}" ${v===key?'selected':''}>${n}</option>`).join('')}</select></label>`;
    view.innerHTML=title('自定义卡牌')+`<div class="tools-layout"><section class="panel fields"><h2>牌面编辑</h2>${cardPicker(item)}<div class="actions"><button id="blank">新建空白卡</button><button id="source">读取所选卡牌</button></div>${field('cname','牌名',c.name,'maxlength="48"')}<div class="fieldpair">${field('cauthor','所属女神（选填）',c.author,'maxlength="40"')}${field('cfooter','底部小字（选填）',c.footer,'maxlength="80"')}</div><div class="fieldpair">${select('ckind','类别',[['normal','通常牌'],['special','王牌'],['extra','追加牌']],c.kind)}${select('ctype','牌型',['攻击','行动','付与','任务牌','命运牌','改装零件','变形牌'].map(x=>[x,x]),/任务牌|命运牌|改装零件|变形牌/.test(c.type)?c.type:/攻击/.test(c.type)?'攻击':/付与|附与|付予/.test(c.type)?'付与':'行动')}</div><div class="fieldpair">${select('csub','副类别',[['','无'],['对应','对应'],['全力','全力']],/对应/.test(c.type)?'对应':/全力/.test(c.type)?'全力':'')}${field('ccost','王牌花费（裂伤填 {X}）',c.cost)}</div><div class="fieldpair">${field('crange','攻击距离',c.range)}${field('cdamage','装/命伤害（裂伤填 {X/Y}）',c.damage)}</div><div id="attack-fields">${select('claceration','伤害类型',[['normal','普通攻击'],['laceration','裂伤攻击']],c.laceration?'laceration':'normal')}</div>${field('ccharge','纳',c.charge)}<label>卡牌效果<textarea id="ctext" maxlength="620">${esc(c.text)}</textarea></label><div id="recovery-fields" class="recovery-fields" hidden><label>再起条件<textarea id="crecover" maxlength="300" rows="2">${esc(c.recover??'')}</textarea></label><label>即再起条件<textarea id="cimmediate" maxlength="300" rows="2">${esc(c.immediateRecover??'')}</textarea></label></div><details class="card-symbols"><summary>插入图标与规则框</summary><div class="actions">${[...['己方','敌方'].flatMap(side=>['装','气','命'].map(zone=>[side+zone,'/*'+side+zone+'*/'])),['资金流','/*资金流*/'],['虚','/*虚*/'],['距','/*距*/'],['迷失','/*迷失*/'],['游戏外','/*游戏外*/'],['种子','/*种子*/'],['→','/*→*/'],['←','/*←*/'],['↔','/*↔*/'],...[1,2,3,4,5].map(n=>['樱花箭头 '+n,'/*→'+n+'*/']),...['R','B','G','P','T','X','Y'].map(x=>['齿轮 '+x,'/*齿轮'+x+'*/']),['机巧消耗','\n[[KiKou:RBG90\n在此填写效果。]]'],['裂伤左括号 {','{'],['裂伤右括号 }','}'],['再起','\n[[Resurgence\n在此填写条件。]]'],['即再起','\n[[Resurgence:Imd\n在此填写条件。]]'],['插入裂伤攻击效果','进行『攻击距离1-3，伤害{2/1}』的攻击。'],['禁忌','\n[[KinKi:1S\n在此填写效果。]]']].map(([label,value])=>`<button type="button" data-insert="${esc(value)}">${label}</button>`).join('')}</div><p class="hint">机巧 R/B/G/P/T 对应攻击、行动、付与、对应、全力；X/Y 为变量。框内数字为高度。禁忌示例 1S 为 +1 小框，另有 M/L。再起与即再起在下方条件栏填写。</p></details><label>选择插画<input id="upload" type="file" accept="image/png,image/jpeg,image/webp"></label></section><section class="panel"><button type="button" class="preview-trigger diy-preview" data-card-preview aria-label="放大实时卡面"><canvas id="preview" class="preview-card"></canvas></button><div class="actions"><button class="primary" id="png">导出简中卡图</button><button id="template">导出空白牌框</button></div></section></div>`;
    ctx.registerPreview?.($('.diy-preview'),()=>({f:item.f,c:{...c,fullFace:false}}));
    bindPicker(item,next=>{t.diyItem=next;t.diy=editable(next);diy(t);});
    function paint(){
      const entered=$('#ctext').value;
      if(entered!==c.text){
        c.artBlocks=entered===item.c.text?item.c.artBlocks:undefined;
        if(c.umbrella){
          const states=entered.split(/^(闭伞|开伞)[^\r\n]*$/m);
          c.umbrella=c.umbrella.map((state,i)=>({...state,text:states.length===1?(i?'':entered):
            (states[states.indexOf(i?'开伞':'闭伞')+1]||'').trim()}));
        }
      }
      Object.assign(c,{name:$('#cname').value,author:$('#cauthor').value,footer:$('#cfooter').value,kind:$('#ckind').value,type:/任务牌|命运牌|改装零件|变形牌/.test($('#ctype').value)?$('#ctype').value:[$('#ctype').value,$('#csub').value].filter(Boolean).join(' / '),text:$('#ctext').value,recover:$('#crecover').value,immediateRecover:$('#cimmediate').value,cost:$('#ccost').value,range:$('#crange').value,damage:$('#cdamage').value,laceration:$('#claceration').value==='laceration',charge:$('#ccharge').value});
      $('#attack-fields').hidden=$('#ctype').value!=='攻击';
      $('#recovery-fields').hidden=!CardPainter.canRecover(c);
      paintPromise=CardPainter.draw($('#preview'),c,c.author);
    }
    view.querySelectorAll('.fields input:not([type=file]),.fields textarea,.fields select:not(#tool-form):not(#tool-card)').forEach(el=>el.oninput=paint);
    const damage=$('#cdamage'),mode=$('#claceration');
    let manual=mode.value==='laceration'&&!CardPainter.damageFields({damage:damage.value}).laceration;
    damage.oninput=()=>{
      if(/[{}]/.test(damage.value))manual=false;
      mode.value=manual||CardPainter.damageFields({damage:damage.value}).laceration?'laceration':'normal';
      paint();
    };
    mode.oninput=()=>{
      const value=CardPainter.damageFields({damage:damage.value}).damage;
      manual=mode.value==='laceration'&&!value;
      damage.value=CardPainter.printedFields({damage:value,laceration:mode.value==='laceration'}).damage;
      paint();
    };
    for(const button of view.querySelectorAll('[data-insert]')) button.onclick=()=>{const input=$('#ctext');input.setRangeText(button.dataset.insert,input.selectionStart,input.selectionEnd,'end');if(button.dataset.insert.includes('[[Resurgence')&&$('#ckind').value==='normal') $('#ckind').value='special';input.focus();paint();};
    $('#blank').onclick=()=>{t.diy=simple();diy(t);};
    $('#source').onclick=()=>{t.diy=editable(item);diy(t);};
    $('#upload').onchange=async e=>{
      const input=e.currentTarget,file=input.files[0];if(!file)return;
      input.value='';input.disabled=true;
      let bitmap;
      try {
        bitmap=await createImageBitmap(file);
        const art=await cropArtwork(bitmap,c);
        if(art){c.art=art;if(input.isConnected) paint();}
      } catch {toast('插画读取或裁剪失败');}
      finally {bitmap?.close();input.disabled=false;}
    };
    $('#png').onclick=async()=>{try{await paintPromise;$('#preview').toBlob(blob=>blob?download(blob,(c.name||'自定义卡牌')+'.png'):toast('导出图片失败'),'image/png');}catch{toast('请通过网站地址打开以导出卡图');}};
    $('#template').onclick=()=>{const base=/攻击/.test(c.type)?'attack':/付与/.test(c.type)?'enhance':'action';const a=document.createElement('a');if(['命运牌','变形牌'].includes(c.type)&&!c.image) return toast('请先读取一张同类卡牌作为模板');a.href=['命运牌','变形牌'].includes(c.type)?c.image:c.type==='改装零件'?CardPainter.modificationFrame:c.type==='任务牌'?CardPainter.missionFrame(c):'assets/digital/diy/'+(c.kind==='special'?'starter/special-'+base:'parts/common/'+base)+'.png';a.download='空白'+c.type+(a.href.endsWith('.webp')?'.webp':'.png');a.click();};
    paint();
  }
  function render(context) {
    ctx=context;
    if(!sessions.has(ctx.season.id)) sessions.set(ctx.season.id,blankSession());
    diy(sessions.get(ctx.season.id));
  }
  globalThis.FuruyoniTools={render,seed,download};
})();
