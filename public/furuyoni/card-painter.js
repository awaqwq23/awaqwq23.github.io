(() => {
  'use strict';
  const cache=new Map();
  const artworkFallbacks={
    'assets/digital/cards/re_19_megumi_a1_s_4.webp':'assets/digital/cards/re_19_megumi_a1_s_4.png',
    'assets/digital/cards/na_10_kururu_o_s_1.webp':'assets/digital/cards/na_10_kururu_o_s_1.png'
  };
  const artFallback=url=>artworkFallbacks[url]||'';
  function load(url) {
    if(!url)return Promise.resolve(null);
    if(!cache.has(url))cache.set(url,new Promise(resolve=>{
      const image=new Image();
      const failed=async()=>{
        const fallback=artFallback(url);
        const alternate=fallback?await load(fallback):null;
        if(!alternate) cache.delete(url);
        resolve(alternate);
      };
      image.onload=async()=>{try{await image.decode();resolve(image);}catch{await failed();}};
      image.onerror=failed;
      image.src=url;
    }));
    return cache.get(url);
  }
  const root='assets/digital/diy/parts/';
  const cardSize=Object.freeze({width:733,height:1024});
  const fortuneSize=Object.freeze({width:1024,height:733});
  const cardSizeFor=c=>['命运牌','变形牌'].includes(c.type)?fortuneSize:cardSize;
  const footerLine=(c,owner)=>[c.author??(c.id?'':owner),c.footer??c.printedNumber??c.id].filter(Boolean).join('  ·  ');
  const serif='"Noto Serif SC","Source Han Serif SC","Songti SC",SimSun,serif';
  const sans='"Microsoft YaHei","PingFang SC","Noto Sans CJK SC",sans-serif';
  const cardText='"Card WenKai Medium",'+serif;
  const cardSerif='"Noto Serif SC Card",'+serif;
  const cardFonts=Promise.allSettled([
    new FontFace('Card WenKai Medium','url(assets/fonts/card-wenkai-medium.woff2)',{weight:'500'}),
    new FontFace('Noto Serif SC Card','url(assets/fonts/card-serif-black.woff2)',{weight:'900'})
  ].map(font=>font.load().then(loaded=>document.fonts.add(loaded))));
  const canRecover=c=>(c.kind==='special'||c.kind==='extra'&&c.extraSpecial)&&!['任务牌','命运牌','变形牌','改装零件'].includes(c.type);
  const recovery=c=>canRecover(c)?[['再起',c.recover],['即再起',c.immediateRecover]].filter(([,condition])=>condition?.trim()):[];
  function effectText(c){
    if(!/\[\[(?:KiKou|KinKi|Resurgence)/.test(c.text||'')) return c;
    c={...c};
    c.text=c.text.replace(/\[\[Resurgence(:Imd)?\s*\r?\n([\s\S]*?)\]\]/g,(_,immediate,text)=>{
      c[immediate?'immediateRecover':'recover']=text.trim();return '';
    });
    const blocks=[],pattern=/\[\[(KiKou|KinKi):([^\r\n]+)\r?\n([\s\S]*?)\]\]/g;
    let offset=0;
    for(const match of c.text.matchAll(pattern)){
      const before=c.text.slice(offset,match.index).trim();
      if(before) blocks.push({text:before});
      blocks.push({family:match[1],code:match[2].trim(),text:match[3].trim()});
      offset=match.index+match[0].length;
    }
    if(blocks.length){const after=c.text.slice(offset).trim();if(after) blocks.push({text:after});c.artBlocks=blocks;}
    return c;
  }
  function faceRules(text='') {
    const body=String(text??'').replace(/^[ \t]*[（(][^\r\n]*[）)][ \t]*(?:\r?\n|$)/gm,'')
      .replace(/([。！？])[ \t]*[（(][^（）()\r\n]*[）)](?=[ \t]*$)/gm,'$1')
      .replace(/^(【[^】\r\n]+】)[ \t]*(?=(?:(?:我方|己方|对方|敌方)?[装气命]|间距|虚|距|灰尘|场外|迷失|资金流|\/\*[^*\r\n]+\*\/)[ \t]*(?:[→↔←]|\/\*[→↔←]\*\/))/gm,'$1\n')
      .trim();
    return body.split(/(『[^』]*』|「[^」]*」|《[^》]*》)/g)
      .map((part,i)=>i%2?part:part.replace(/([。！？])(?=(?:若|如果|否则|另外)[^\r\n])/g,'$1\n')).join('');
  }
  const inlineRoot='assets/digital/diy/inline-icons/';
  const glyphs={
    装:'s_aura',气:'s_flare',命:'s_life',虚:'dust',距:'distance',间距:'distance',
    我方装:'s_aura',我方气:'s_flare',我方命:'s_life',对方装:'o_aura',对方气:'o_flare',对方命:'o_life',
    SS:'s_flow',资金流:'s_flow',场外:'outside',游戏外:'outside',迷失:'lost',虚无:'dust','→':'arrow','←':'arrow','↔':'t_arrow'
  };
  const inlineTerms=/\/\*([^*\r\n]+)\*\/|《[^》]*》|「[^」]*」|攻击距离|距离|装附|装饰|安装|组装|装备|虚拟树|虚路|虚空|虚鱼|虚影|虚幻|生命|致命|命运|命名|命令|使命|气魄|气合|气焰|气势|气息|聚气|气场|天气|运气|种子结晶|资金流|场外|游戏外|迷失|间距|SS|[装气命虚距→↔]/g;
  async function ruleRuns(text='') {
    text=String(text??'').replace(/\/\*裂伤\*\/([0-9XYx-]+\/[0-9XYx-]+)?/g,(_,damage)=>'{'+(damage||'')+'}');
    text=text.replace(/([→↔←])((?:(?:我方|己方|对方|敌方)?[装气命]|间距|场外|迷失|资金流|此牌|虚))（([0-5])）/g,'/*$1$3*/$2');
    const runs=[];
    let offset=0,zoneOwner='',zoneEnd=-1;
    for(const m of text.matchAll(inlineTerms)){
      const term=m[1]?.trim()||m[0];
      const transfer=/^([→↔←])([0-5])$/.exec(term);
      const zone=!m[1]&&/^[装气命]$/.test(term);
      const owner=zone&&(/(我方|己方|对方|敌方|对手)(?:的)?$/.exec(text.slice(offset,m.index))||
        (zoneOwner&&/^[ \t]*(?:、|或|和|与|及|以及)[ \t]*$/.test(text.slice(zoneEnd,m.index))?['',zoneOwner]:null));
      if(zone){zoneOwner=owner?owner[1]:'我方';zoneEnd=m.index+m[0].length;}
      const key=(owner?owner[1]+term:term).replace(/^己方/,'我方').replace(/^(敌方|对手)/,'对方');
      const arrow=transfer && (transfer[1]==='↔'?'t_arrow':'arrow')+(transfer[2]==='0'?'':'_'+transfer[2]);
      const gear=/^齿轮([RBGPTXY])$/.exec(key);
      const path=gear?root+'variant_size/g_'+gears[gear[1]]+'.png':arrow?inlineRoot+arrow+'.png':key==='种子结晶'||key==='种子'?root+'common/seed.png':
        Object.hasOwn(glyphs,key)?inlineRoot+glyphs[key]+'.png':'';
      if(!path) continue;
      const start=owner?m.index-owner[0].length:m.index;
      const end=m.index+m[0].length;
      if(start>offset) runs.push({text:text.slice(offset,start)});
      const icon=load(path);
      runs.push({text:owner?text.slice(start,end):term,icon,zone:!!glyphs[key]&&!/arrow/.test(glyphs[key]),
        petals:Boolean(transfer&&transfer[2]!=='0'),reversed:transfer?.[1]==='←'||key==='←'});
      offset=end;
    }
    if(offset<text.length) runs.push({text:text.slice(offset)});
    return Promise.all(runs.map(async part=>({...part,icon:await part.icon})));
  }
  const ruleWidth=.96;
  // At 34 px the inner stroke thickens the ink by 0.5 px per side.
  // The outer stroke leaves a visible 3 px halo beyond that ink.
  function paintRuleText(g,text,x,y,width,size) {
    if(!text || width<=0) return;
    g.save();
    const ink=g.fillStyle;
    g.lineJoin='round';
    g.strokeStyle=ink.startsWith('#fff')?'#352633':'#fffefa';
    g.lineWidth=7*size/34;
    g.strokeText(text,x,y,width);
    g.strokeStyle=ink;
    g.lineWidth=size/34;
    g.strokeText(text,x,y,width);
    g.fillText(text,x,y,width);
    g.restore();
  }
  function wrapRules(g,runs,width,size,gearCard=false){
    const paragraphs=[[]], measures=new Map();
    for(const part of runs){
      if(part.icon){
        const ratio=part.icon.width/(part.petals?99:part.icon.height);
        const compact=['场外','游戏外','迷失'].includes(part.text);
        const imageWidth=Math.min(width,compact?size*1.72:part.zone?(gearCard?Math.min(size*4,size*1.35*ratio):size*4):size*(part.petals?1.72:1.04)*ratio);
        paragraphs.at(-1).push({...part,width:imageWidth,height:imageWidth/ratio});
      }else{
        const tokens=part.text.match(/【[^】{}\r\n]+】|\{[^{}\s]*\}|[0-9XY]+(?:[–/－-][0-9XY－]+)+|\d+(?:及(?:以上|以下))?|[\s\S]/gu)||[];
        for(const char of tokens){
          if(char==='\n'){paragraphs.push([]);continue;}
          if(/[{}]/.test(char)){
            const left=char.startsWith('{'),right=char.endsWith('}'),text=char.replace(/[{}]/g,'');
            paragraphs.at(-1).push({text,left,right,width:g.measureText(text).width*ruleWidth+(left+right)*size*.54});
            continue;
          }
          if(!measures.has(char)) measures.set(char,g.measureText(char).width*ruleWidth);
          paragraphs.at(-1).push({text:char,width:measures.get(char)});
        }
      }
    }
    const closing=/^[，。、；：！？）》」』】〕〉”’,.!?;:%％]/;
    const opening=/[（《「『【〔〈“‘(]$/;
    const lines=[];
    for(const tokens of paragraphs){
      if(!tokens.length){lines.push([]);continue;}
      const canReflow=tokens.filter(token=>token.icon||token.text.trim()).length>1;
      const costs=Array(tokens.length+1).fill(Infinity), breaks=[];
      costs[tokens.length]=0;
      for(let start=tokens.length-1;start>=0;start--){
        let used=0, visible=0, first, last;
        for(let end=start;end<tokens.length;end++){
          const token=tokens[end];
          used+=token.width;
          if(used>width&&end>start) break;
          if(token.icon||token.text.trim()){
            first??=token;
            last=token;
            visible+=token.zone?4:token.icon?1:[...token.text.trim()].length;
          }
          // Prefer balanced lines; preserve explicit single-character paragraphs.
          const singleton=canReflow&&visible===1;
          const badStart=first&&!first.icon&&closing.test(first.text);
          const badEnd=last&&!last.icon&&opening.test(last.text);
          const ragged=end===tokens.length-1?0:(width-used)/width;
          const cost=costs[end+1]+1+ragged*ragged*.2+
            (singleton?100:0)+(badStart||badEnd?10000:0);
          if(cost<costs[start]){costs[start]=cost;breaks[start]=end+1;}
        }
      }
      for(let start=0;start<tokens.length;){
        const end=breaks[start],line=[];
        for(const token of tokens.slice(start,end)){
          const last=line.at(-1);
          if(!token.icon&&!token.left&&!token.right&&last&&!last.icon&&!last.left&&!last.right){last.text+=token.text;last.width+=token.width;}
          else line.push({...token});
        }
        lines.push(line);start=end;
      }
    }
    return lines;
  }
  const gears={R:'atk',B:'act',G:'eha',P:'rea',T:'tho',X:'x',Y:'y'};
  // Positions in Steam's KiKouEffectFrame prefab, relative to the effect frame.
  const mainGearSlots=[[62,-31],[34,-29],[9,-12],[-7,13],[-11,41],[1,71]];
  const sideGearSlots={1:[[89,-22]],2:[[102,-45],[129,-45]],3:[[102,-45],[129,-45],[133,-17]]};
  function gearRecipe(code='') {
    const match=/^([RBGPTXY]+)(?:(\d+)(?:,(\d+))?)?$/.exec(code);
    if(!match) return null;
    const symbols=[...match[1]];
    const main=[...'RBGX'].flatMap(symbol=>symbols.filter(value=>value===symbol));
    const side=[...'PTY'].flatMap(symbol=>symbols.filter(value=>value===symbol));
    if(main.length>7||side.length>3) return null;
    const slots=main.length===7?[[89,-22],...mainGearSlots]:mainGearSlots;
    return {symbols:match[1],height:Number(match[2])||90,
      gems:[...main.map((symbol,i)=>({symbol,position:slots[i]})),
        ...side.map((symbol,i)=>({symbol,position:sideGearSlots[side.length][i]}))]};
  }
  const artPart=name=>load(root+name+'.png');
  const loadRecovery=c=>Promise.all(recovery(c).map(async ([label,text])=>{
    const mark=await artPart(label==='再起'?'common/resurgence':'common/resurgence_immedate');
    return {mark,runs:await ruleRuns((mark?'':label+'：')+faceRules(text))};
  }));
  async function loadRuleArt({family,code,text},adagami=false) {
    let mark, gearIcons, gear, recipe, level, label='';
    if(family==='Plan'){
      label=code==='Divine'?'神算':'鬼谋';
      mark=await artPart('fixed_size_sp/plan_'+(code==='Divine'?1:2));
    }else if(family==='KiKou'){
      recipe=gearRecipe(code);
      label='机巧：'+(recipe?.symbols||code);
      if(recipe){
        [mark,gear,...gearIcons]=await Promise.all([artPart('variant_size/kikou_frame'),
          artPart('variant_size/gear'+(adagami?'_adagami':'')),
          ...recipe.gems.map(({symbol})=>artPart('variant_size/g_'+gears[symbol]))]);
        if(!gear||gearIcons.some(icon=>!icon)) mark=null;
      }
    }else if(family==='KinKi'){
      const match=code.match(/^(\d+)([SML])$/);
      if(match){
        level=match[1];
        label='禁忌+'+level;
        mark=await artPart('fixed_size_sp/kinki_'+match[2].toLowerCase());
      }
    }
    return {family,mark,gear,gearIcons,recipe,level,runs:await ruleRuns((!mark&&label?label+'\n':'')+faceRules(text))};
  }
  // Keep both ends of the printed strip in proportion. Only its blank middle changes width.
  function recoveryStrip(g,mark,x,y,width,height){
    const ratio=height/99, left=120*ratio, right=24*ratio;
    g.drawImage(mark,104,873,120,99,x,y,left,height);
    g.drawImage(mark,224,873,471,99,x+left,y,width-left-right,height);
    g.drawImage(mark,695,873,24,99,x+width-right,y,right,height);
  }
  function gearFrame(g,mark,x,y,width,height){
    const edge=Math.min(18*width/563,height/2);
    g.drawImage(mark,0,0,563,18,x,y,width,edge);
    g.drawImage(mark,0,18,563,162,x,y+edge,width,height-edge*2);
    g.drawImage(mark,0,180,563,18,x,y+height-edge,width,edge);
  }
  function drawRules(g,runs,x,top,width,height,maxSize,conditions=[],effects=[],stripOverhang=58){
    g.textAlign='left';g.textBaseline='top';
    const blocks=[{runs,maxSize},...effects.map(block=>({...block,maxSize})),
      ...conditions.map(block=>({...block,maxSize:30,condition:true}))].filter(block=>block.runs.length || block.mark);
    const gearCount=effects.filter(b=>b.family==='KiKou'&&b.mark).length;
    let scale=1;
    for(;;){
      let total=0;
      for(const block of blocks){
        block.size=block.maxSize*scale;
        g.font='500 '+block.size+'px '+cardText;
        block.heading=0;
        // The crown sits on the top edge. Below it only the narrow left arc occupies the panel.
        block.gearScale=.90*scale/Math.sqrt(gearCount||1);
        const kikou=block.family==='KiKou'&&block.mark;
        block.inset=block.mark?(kikou?32*block.gearScale+7:block.family==='Transform'?28:block.family==='KinKi'?54*width/563:65):0;
        const strip=block.condition&&block.mark;
        let stripHeight=99*scale;
        for(;;){
          if(strip) block.inset=Math.max(0,120*stripHeight/99-stripOverhang+10);
          if(gearCount&&!block.mark)block.inset=Math.max(0,165-x);
          const textWidth=Math.max(1,width-block.inset-(kikou?12:0));
          block.lines=block.runs.length?wrapRules(g,block.runs,textWidth,block.size,gearCount>0):[];
          block.heights=block.lines.map(line=>Math.max(block.size*1.13,...line.map(part=>part.height||0)));
          block.height=block.heights.reduce((sum,value)=>sum+value,0);
          block.boxHeight=block.mark?Math.max((strip?99:54)*scale,block.heading+block.height+12*scale):block.height+(block.condition?8:0);
          if(!strip||block.boxHeight<=stripHeight||block.boxHeight>150) break;
          stripHeight=block.boxHeight;
        }
        if(strip&&block.boxHeight>150) total=Infinity;
        if(block.mark&&block.family==='KinKi')
          block.boxHeight=Math.max(block.mark.height*width/563*scale,block.height+56*width/563*scale);
        if(kikou){
          block.heading=17*block.gearScale;
          block.boxHeight=Math.max(block.recipe.height*width/563*scale,105*block.gearScale,block.heading+block.height+12*scale);
        }
        block.gap=kikou?Math.max(0,83*block.gearScale-(block===blocks[0]?40:0)):0;
        total+=block.gap;
        total+=block.boxHeight;
      }
      if(total<=height) break;
      scale*=.96;
    }
    let y=top;
    const conditionHeight=blocks.filter(block=>block.condition).reduce((sum,block)=>sum+block.boxHeight,0);
    let firstCondition=true;
    for(const {lines,heights,size,condition,family,mark,gear,gearIcons,recipe,gearScale,gap,heading,inset,level,boxHeight,height:contentHeight} of blocks){
      if(condition&&firstCondition){
        y=top+height-conditionHeight;
        firstCondition=false;
      }
      y+=gap;
      const end=y+boxHeight;
      const ink=g.fillStyle;
      if(mark){
        if(condition) recoveryStrip(g,mark,x-stripOverhang,y,width+stripOverhang+27,boxHeight);
        else if(family==='KinKi') g.drawImage(mark,x-10*width/563,y,582*width/563,boxHeight);
        else if(family==='KiKou') gearFrame(g,mark,x,y,width,boxHeight);
        else g.drawImage(mark,x,y,width,boxHeight);
        if(family==='KiKou'){
          g.drawImage(gear,x-30*gearScale,y-80*gearScale,209*gearScale,183*gearScale);
          gearIcons.forEach((icon,i)=>{
            const [left,top]=recipe.gems[i].position;
            const ratio=Math.min(25/icon.width,25/icon.height)*gearScale;
            const w=icon.width*ratio,h=icon.height*ratio;
            g.drawImage(icon,x+left*gearScale+(25*gearScale-w)/2,y+(top-9)*gearScale+(25*gearScale-h)/2,w,h);
          });
        }else if(family==='KinKi'){
          g.fillStyle='#fff4ea';
          g.save();g.textAlign='center';g.textBaseline='middle';
          g.font='900 '+30*width/563+'px '+cardSerif;
          g.fillText('+'+level,x+28*width/563,y+boxHeight/2,42*width/563);
          g.restore();
          g.fillStyle='#fff4ea';
        }
        y+=heading+(boxHeight-heading-contentHeight)/2;
      }else if(condition){
        g.fillRect(x,y,width,1.5);
        y+=8;
      }
      g.font='500 '+size+'px '+cardText;
      lines.forEach((line,i)=>{
        let next=x+inset;
        for(const part of line){
          if(part.icon){
            const imageY=y+(heights[i]-part.height)/2;
            if(part.reversed){g.save();g.translate(next*2+part.width,0);g.scale(-1,1);}
            if(part.petals) g.drawImage(part.icon,0,17,part.icon.width,99,next,imageY,part.width,part.height);
            else g.drawImage(part.icon,next,imageY,part.width,part.height);
            if(part.reversed) g.restore();
          }else{
            const cy=y+heights[i]/2;
            const left=part.left?size*.54:0, right=part.right?size*.54:0;
            if(part.left)thorn(g,next,cy-size*.54,size*.56,size*1.08);
            if(part.right)thorn(g,next+part.width,cy-size*.54,-size*.56,size*1.08);
            paintRuleText(g,part.text,next+left,cy-size*1.13/2,part.width-left-right,size);
          }
          next+=part.width;
        }
        y+=heights[i];
      });
      y=end;
      g.fillStyle=ink;
    }
  }
  const stamp=new WeakMap();
  const modificationFrame='assets/digital/cards/cp.webp';
  async function drawModification(canvas,c,formName,resolution,token) {
    const blocks=c.artBlocks?.filter(block=>block.family==='CP');
    const text=blocks?.length?blocks.map(block=>block.text):faceRules(c.text).split(/^[壹贰叁肆][ \t]*$/m).filter(part=>part.trim());
    const [frame,runs]=await Promise.all([load(modificationFrame),Promise.all(text.slice(0,4).map(t=>ruleRuns(faceRules(t)))),cardFonts]);
    if(stamp.get(canvas)!==token) return false;
    canvas.width=resolution;canvas.height=Math.round(1024*resolution/733);
    const g=canvas.getContext('2d');g.scale(canvas.width/733,canvas.height/1024);
    g.fillStyle='#222537';g.fillRect(0,0,733,1024);
    if(frame)g.drawImage(frame,0,0,733,1024);
    g.fillStyle='#fff5fa';
    g.textAlign='center';g.textBaseline='middle';g.font='900 41px '+cardSerif;
    g.fillText(c.name,366.5,70,500);
    runs.forEach((row,i)=>drawRules(g,row,203,156+i*211,474,103,34));
    g.textAlign='center';g.textBaseline='middle';g.font='500 20px '+cardText;
    g.fillText(footerLine(c,formName),366.5,998,595);
    return true;
  }
  async function drawUmbrella(canvas,c,formName,resolution,token,type) {
    const [art,frame,flare,sub,closeTop,openTop,closed,opened,states,conditions]=await Promise.all([
      load(c.art||c.image),artPart('fixed_size_sp/ub_'+type),c.kind==='special'?artPart('common/flare'):null,
      /对应/.test(c.type)?artPart('sc/reaction_sc'):/全力/.test(c.type)?artPart('sc/throughout_sc'):null,
      artPart('fixed_size_sp/ub_icon_close'),artPart('fixed_size_sp/ub_icon_open'),
      artPart('fixed_size_sp/close'),artPart('fixed_size_sp/open'),
      Promise.all(c.umbrella.map(state=>ruleRuns(faceRules(state.text)))),loadRecovery(c),cardFonts
    ]);
    if(stamp.get(canvas)!==token) return false;
    canvas.width=resolution;canvas.height=Math.round(1024*resolution/733);
    const g=canvas.getContext('2d');g.scale(canvas.width/733,canvas.height/1024);
    g.fillStyle='#ebdfe5';g.fillRect(0,0,733,1024);
    for(const layer of [art,frame,flare,sub]) if(layer)g.drawImage(layer,0,0,733,1024);
    g.textAlign='center';g.textBaseline='middle';g.fillStyle='#28202c';
    c.name.split(/\s*\/\s*/).forEach((title,i)=>{
      const size=Math.min(57,Math.floor(208/Math.max(1,[...title].length)));
      g.font='900 '+size+'px '+cardSerif;
      [...title].forEach((char,j)=>g.fillText(char,i?81:67,(i?339:120)+j*size));
    });
    let rangeX=85;
    c.umbrella.forEach((state,i)=>{
      if(state.range){
        const icon=i?openTop:closeTop;
        if(icon)g.drawImage(icon,rangeX,13,50,52);
        rangeX+=51;
        g.textAlign='left';g.textBaseline='middle';g.font='900 54px '+cardSerif;
        g.fillText(state.range,rangeX,41);
        const metrics=g.measureText(state.range);
        rangeX+=Math.max(metrics.width,metrics.actualBoundingBoxRight)+16;
      }
      g.textAlign='center';g.font='italic 900 70px '+cardSerif;
      if(type==='attack'&&c.laceration){
        g.save();g.translate(5,(i?919:737)-903*.8);g.scale(.8,.8);
        markedDamage(g,c.damage?c.damage.split('/'):state.damage);
        g.restore();
      }else state.damage.forEach((value,j)=>g.fillText(value,j?101:54,(i?919:737)+j*38,65));
      const marker=i?opened:closed, top=i?817:665;
      if(marker)g.drawImage(marker,144,top+10,72,72);
      drawRules(g,states[i],224,top+9,480,i?138:(conditions.length?78:140),34);
    });
    if(conditions.length)drawRules(g,[],162,752,530,63,34,conditions);
    g.textAlign='center';g.textBaseline='middle';
    if(flare&&c.costLaceration)markedCost(g,c.cost);
    else if(flare&&c.cost!==''){g.font='900 64px '+cardSerif;g.fillText(String(c.cost),685,37,72);}
    g.font='500 22px '+cardText;g.fillText(footerLine(c,formName),390,988,592);
    return true;
  }
  const missionFrame=c=>{
    const variant=/_p_([1-6])(_w)?(?:_|$)/.exec(c.id);
    const willed=Boolean(variant?.[2]);
    const once=(willed?['1','2','3','6']:['2','5']).includes(variant?.[1]);
    return 'assets/digital/cards/plot_'+(once?1:2)+(willed?'_w':'')+'.webp';
  };
  async function drawMission(canvas,c,formName,resolution,token) {
    const [frame,runs]=await Promise.all([load(missionFrame(c)),ruleRuns(faceRules(c.text)),cardFonts]);
    if(stamp.get(canvas)!==token) return false;
    const {width:W,height:H}=cardSize;
    canvas.width=resolution;canvas.height=Math.round(H*resolution/W);
    const g=canvas.getContext('2d');
    g.scale(canvas.width/W,canvas.height/H);
    g.fillStyle='#f4efe7';g.fillRect(0,0,W,H);
    if(frame) g.drawImage(frame,0,0,W,H);
    g.fillStyle='#3b2940';g.textAlign='center';g.textBaseline='middle';
    g.font='900 60px '+cardSerif;g.fillText(c.name,W/2,69,W-110);
    g.fillStyle='#352535';
    drawRules(g,runs,97,172,535,190,36);
    g.textAlign='center';g.textBaseline='middle';g.font='500 24px '+cardText;
    g.fillText(footerLine(c,formName),W/2,983,W-110);
    return true;
  }
  async function drawFortune(canvas,c,formName,resolution,token) {
    const [art,runs]=await Promise.all([load(c.art||c.image),ruleRuns(faceRules(c.text)),cardFonts]);
    if(stamp.get(canvas)!==token) return false;
    const {width:W,height:H}=fortuneSize;
    if(resolution===733) resolution=W;
    canvas.width=resolution;canvas.height=Math.round(H*resolution/W);
    const g=canvas.getContext('2d');
    g.scale(canvas.width/W,canvas.height/H);
    g.fillStyle='#211c30';g.fillRect(0,0,W,H);
    if(art) g.drawImage(art,0,0,W,H);
    if(c.art?.startsWith('data:')){
      g.fillStyle='#211c30a8';g.fillRect(0,0,W,H);
    }
    g.fillStyle='#fff2fb';g.textAlign='center';g.textBaseline='middle';
    g.font='800 62px '+cardSerif;g.fillText(c.name,W/2,76,W-130);
    g.font='700 24px '+sans;g.fillText('命运牌',W/2,173,W-180);
    drawRules(g,runs.map(run=>({...run,zone:false})),114,224,795,355,43);
    g.textAlign='center';g.textBaseline='middle';g.font='500 24px '+cardText;
    g.fillText(footerLine(c,formName),W/2,624,W-170);
    return true;
  }
  async function drawTransform(canvas,c,formName,resolution,token) {
    const sections=faceRules(c.text).split(/(?=^【[^】]+】)/m).filter(text=>text.trim()).map(text=>{
      const match=/^【([^】]+)】\s*([\s\S]*)$/.exec(text);
      return {title:match?.[1]||'',body:match?.[2]||text};
    });
    const [art,frame,rules]=await Promise.all([
      load(c.art||c.image),artPart('variant_size/transform_frame'),Promise.all(sections.map(section=>ruleRuns(section.body.replace(/([^\n])(?=(?:(?:我方|己方|对方|敌方)?[装气命]|虚|间距|距)[→↔←])/g,'$1\n')))),cardFonts
    ]);
    if(stamp.get(canvas)!==token) return false;
    if(resolution===733) resolution=1024;
    canvas.width=resolution;canvas.height=Math.round(733*resolution/1024);
    const g=canvas.getContext('2d');g.scale(canvas.width/1024,canvas.height/733);
    g.fillStyle='#eee7eb';g.fillRect(0,0,1024,733);
    if(art)g.drawImage(art,0,0,1024,733);
    g.fillStyle='#292538';
    if(!art||c.name!==c.englishName){
      g.fillStyle='#f6f1ed';g.fillRect(241,31,542,99);
      g.fillStyle='#292538';g.textAlign='center';g.textBaseline='middle';g.font='900 55px '+cardSerif;
      g.fillText(c.name,512,80,530);
    }
    let sectionY=260;
    const gap=8, sectionHeight=(396-gap*Math.max(0,rules.length-1))/Math.max(1,rules.length);
    rules.forEach((runs,i)=>{
      if(frame)g.drawImage(frame,284,sectionY,456,sectionHeight);
      const headingHeight=sectionHeight*48/195;
      g.textAlign='center';g.textBaseline='middle';g.font='700 26px '+sans;
      g.fillText(sections[i].title,512,sectionY+headingHeight/2,414);
      drawRules(g,runs.map(run=>({...run,zone:false})),302,sectionY+headingHeight+9,420,sectionHeight-headingHeight-21,26);
      sectionY+=sectionHeight+gap;
    });
    g.textAlign='center';g.textBaseline='middle';g.font='500 21px '+cardText;g.fillStyle='#fff4ec';
    g.fillText(footerLine(c,formName),512,700,880);
    return true;
  }
  // Traced from the closing thorn on Commons NA-24-shisui-O-N-2, reflected for the opening mark.
  const thornShape=new Path2D('M 74 0 Q 58 8 52 16 Q 52 22 41 29 Q 46 31 41 37 Q 38 46 32 42 Q 27 39 22 39 Q 13 37 0 18 Q 4 34 16 48 Q 17 44 24 46 Q 30 46 37 55 Q 42 61 47 61 Q 52 70 36 73 Q 45 75 51 81 Q 62 83 70 90 Q 84 99 100 100 Q 79 91 74 85 Q 62 78 56 71 Q 52 65 59 60 Q 38 53 47 40 Q 50 33 58 30 Q 56 17 74 0 Z');
  function thorn(g,x,y,w,h,outline=false){
    g.save();g.translate(x,y);g.scale(w/100,h/100);
    g.lineJoin='round';
    if(outline){g.lineWidth=8;g.strokeStyle='#fff9f0';g.stroke(thornShape);}
    g.lineWidth=outline?2:5;g.strokeStyle=g.fillStyle;g.stroke(thornShape);
    g.fill(thornShape);g.restore();
  }
  function markedDamage(g,values){
    if(!values.some(v=>String(v).trim()))return;
    g.fillStyle='#231d24';
    thorn(g,5,854,53,73,true);
    thorn(g,177,902,-53,73,true);
    g.font='italic 900 78px '+cardSerif;
    values.slice(0,2).forEach((v,i)=>g.fillText(v,i?109:59,i?939:890,43));
  }
  function markedCost(g,cost){
    if(!cost)return;
    g.fillStyle='#231d24';
    thorn(g,629,12,38,52,true);
    thorn(g,730,12,-38,52,true);
    g.font='900 54px '+cardSerif;
    g.fillText(cost,682,38,35);
  }
  function damageFields(c) {
    const damage=String(c.damage??'').trim(),cost=String(c.cost??'').trim();
    const marked=s=>s.includes('/*裂伤*/')||/^\{[^{}]+\}$/.test(s);
    const clean=s=>s.replace(/\/\*裂伤\*\/|[{}]/g,'').trim();
    return {damage:clean(damage),cost:clean(cost),
      laceration:Boolean(c.laceration||marked(damage)),costLaceration:Boolean(c.costLaceration||marked(cost))};
  }
  function printedFields(c){
    const {damage,cost,laceration,costLaceration}=damageFields(c);
    const format=(value,mark)=>value&&mark?'{'+value+'}':value;
    return {damage:format(damage,laceration),cost:format(cost,costLaceration)};
  }
  async function draw(canvas,c,formName='',resolution=733,requireImages=false) {
    c={...effectText(c),...damageFields(c)};
    const token={};stamp.set(canvas,token);
    if(c.type==='任务牌') return drawMission(canvas,c,formName,resolution,token);
    if(c.type==='命运牌') return drawFortune(canvas,c,formName,resolution,token);
    if(c.type==='改装零件') return drawModification(canvas,c,formName,resolution,token);
    if(c.type==='变形牌') return drawTransform(canvas,c,formName,resolution,token);
    const type=/攻击/.test(c.type)?'attack':/付与|附与|强化|付予/.test(c.type)?'enhance':'action';
    if(c.umbrella?.length===2) return drawUmbrella(canvas,c,formName,resolution,token,type);
    const special=c.kind==='special'||c.kind==='extra'&&c.specialFace, extra=c.kind==='extra'&&!special;
    const part=name=>load(root+name+'.png');
    const blocks=c.artBlocks||[];
    const adagami=c.extraType==='神座牌';
    const mainFrame=adagami?{attack:'adagami/attack_adagami',action:'adagami/action_adgami',enhance:'adagami/enhance_adagami'}[type]:
      /^不定/.test(c.type)?'common/variable':'common/'+type;
    const [art,frame,corner,sub,runs,conditions,effects,badge]=await Promise.all([
      load(c.art || c.image),part(mainFrame),special?part(adagami?'adagami/flare_adagami':'common/flare'):
        extra?part(adagami?'adagami/extend_adgami':'common/extend'):null,
      /对应/.test(c.type)?part(adagami?'sc/reaction_adagami_sc':'sc/reaction_sc'):
        /全力/.test(c.type)?part(adagami?'sc/throughout_adagami_sc':'sc/throughout_sc'):null,
      ruleRuns(blocks.length?'':faceRules(c.text)),loadRecovery(c),Promise.all(blocks.map(block=>loadRuleArt(block,adagami))),
      c.extraType==='毒牌'?part('sc/poison_sc'):null,cardFonts
    ]);
    if(stamp.get(canvas)!==token)return false;
    if(requireImages&&(!art||!frame||(special||extra)&&!corner||/对应|全力/.test(c.type)&&!sub))
      throw new Error(c.name+'的图片加载失败，请重试');
    const {width:W,height:H}=cardSize;
    canvas.width=resolution;canvas.height=Math.round(H*resolution/W);
    const g=canvas.getContext('2d');g.scale(canvas.width/W,canvas.height/H);
    g.fillStyle='#e4d9de';g.fillRect(0,0,W,H);
    if(art){const ratio=Math.max(W/art.width,H/art.height);g.drawImage(art,(W-art.width*ratio)/2,(H-art.height*ratio)/2,art.width*ratio,art.height*ratio);}
    if(frame)g.drawImage(frame,0,0,W,H);
    if(corner)g.drawImage(corner,0,0,W,H);
    if(sub)g.drawImage(sub,0,0,W,H);
    if(badge)g.drawImage(badge,0,0,W,H);
    g.textAlign='center';g.textBaseline='middle';g.fillStyle='#28202c';
    const title=[...c.name],titleSize=Math.min(64,Math.floor(465/Math.max(1,title.length)));
    g.font='900 '+titleSize+'px '+cardSerif;
    g.strokeStyle=g.fillStyle;g.lineWidth=1.1;
    if(c.englishName&&c.name===c.englishName){
      g.save();
      g.translate(56,102);
      g.rotate(Math.PI/2);
      g.textAlign='left';
      g.font='900 58px '+cardSerif;
      g.fillText(c.name,0,0,465);
      g.restore();
    }else{
      title.forEach((ch,i)=>{
        const y=105+i*titleSize;
        g.strokeText(ch,56,y);
        g.fillText(ch,56,y);
      });
    }
    function number(value,x,y,size,width,style='') {
      if(value==null||value==='') return;
      g.font=(style==='damage'?'italic ':'')+'900 '+size+'px '+cardSerif;
      g.fillStyle='#322335';
      if(style==='range'){
        g.lineJoin='round';g.strokeStyle='#fffaf2';g.lineWidth=5;
        g.strokeText(String(value),x,y,width);
      }
      g.fillText(String(value),x,y,width);
    }
    if(special&&c.costLaceration)markedCost(g,c.cost);
    else if(special&&c.cost==='市价'){
      number('市',685,22,33,63);
      number('价',685,52,33,63);
    }else if(special)number(c.cost,685,37,64,72);
    const range=Array.isArray(c.range)?c.range.join('、'):c.range;
    if(range){g.textAlign='left';number(range,106,41,60,288,'range');g.textAlign='center';}
    if(type==='attack'){
      const values=c.damage.split('/');
      if(c.laceration)markedDamage(g,values);
      else values.slice(0,2).forEach((value,i)=>{
        const x=i?121:61,y=i?952:903;
        number(value,x,y,86,72,'damage');
      });
    }
    if(type==='enhance')number(c.charge,86,895,80,72);
    g.fillStyle='#30232e';
    // Reserve the outer tip of the damage thorn, including beside a recovery strip.
    if(type==='attack'&&c.laceration)drawRules(g,runs,182,722,510,233,34,conditions,effects,0);
    else if(effects.some(b=>b.family==='KiKou'&&b.mark)){
      const left=type==='action'?150:162;
      drawRules(g,runs,left,715,700-left,246,44,conditions,effects);
    }
    else drawRules(g,runs,162,722,530,233,34,conditions,effects);
    g.textAlign='center';g.textBaseline='middle';g.font='500 22px '+cardText;g.fillStyle='#49384b';
    g.fillText(footerLine(c,formName),390,988,592);
    return true;
  }
  const deckWidth=1900,deckHeight=920;
  async function paintDeck(g,forms,cards,title,seasonLabel,scale) {
    const W=deckWidth,H=deckHeight,side=355,w=140;
    const [portraits, faces]=await Promise.all([
      Promise.all(forms.map(async f=>{
        const img=await load(f.portrait||f.thumb);
        if(!img) throw new Error(f.name+'的图片加载失败，请重试');
        return img;
      })),
      Promise.all(cards.map(async ({f,c})=>{
        if(c.fullFace&&c.image) {
          const face=await load(c.image);
          if(face) return {c,face};
        }
        const face=document.createElement('canvas');
        await draw(face,c,f.name,Math.max(240,Math.ceil(w*scale)),true);
        return {c,face};
      }))
    ]);
    const background=g.createLinearGradient(0,0,W,H);
    background.addColorStop(0,'#211b30');
    background.addColorStop(.55,'#433149');
    background.addColorStop(1,'#26243c');
    g.fillStyle=background;g.fillRect(0,0,W,H);
    function portrait(img,x,w,h,opacity,cover) {
      if(!img) return;
      const scale=(cover?Math.max:Math.min)(w/img.width,h/img.height);
      const iw=img.width*scale,ih=img.height*scale;
      g.save();
      g.beginPath();g.rect(x,0,w,H);g.clip();
      g.globalAlpha=opacity;
      if(cover) g.filter='grayscale(1) contrast(1.2)';
      g.drawImage(img,x+(w-iw)/2,h-ih,iw,ih);
      g.restore();
    }
    portraits.forEach((img,i)=>portrait(img,i?W/2:0,W/2,H,.19,true));
    portraits.forEach((img,i)=>portrait(img,i?W-side:0,side,810,1,false));
    const panel=side+8,panelWidth=W-panel*2;
    g.fillStyle='#201a2bec';g.fillRect(panel,46,panelWidth,H-92);
    g.strokeStyle='#956b86';g.lineWidth=2;g.strokeRect(panel,46,panelWidth,H-92);
    const label=(text,x,y,size,color,maxWidth=W,bold=false)=>{
      g.font=(bold?'bold ':'')+size+'px '+sans;
      g.textAlign='center';g.textBaseline='middle';g.fillStyle=color;
      g.fillText(text,x,y,maxWidth);
    };
    label(seasonLabel,W/2,83,22,'#db9eb9',panelWidth-42,true);
    label(title,W/2,132,42,'#fff4fa',panelWidth-80,true);
    forms.forEach((f,i)=>{
      const x=i?W-side/2:side/2;
      label(f.name,x,848,29,'#fff4fa',side-36,true);
    });
    for(const [kind,heading,y] of [['normal','通常牌',195],['special','王牌',535]]) {
      const row=faces.filter(({c})=>c.kind===kind), gap=15;
      label(heading,W/2,y,28,'#f0c9d8',panelWidth,true);
      if(!row.length) label('尚未选牌',W/2,y+110,24,'#c3aebb',panelWidth);
      const start=(W-row.length*(w+gap)+gap)/2;
      row.forEach(({c,face},i)=>{
        const x=start+i*(w+gap),top=y+28,h=w*cardSize.height/cardSize.width;
        g.fillStyle='#65495e';g.fillRect(x-2,top-2,w+4,h+65);
        g.drawImage(face,x,top,w,h);
        if(face instanceof HTMLCanvasElement) face.width=face.height=0;
        g.fillStyle='#f8e9ef';g.fillRect(x,top+h,w,61);
        g.font='bold 24px '+sans;
        const size=Math.floor(24*Math.min(1,(w-10)/g.measureText(c.name).width));
        label(c.name,x+w/2,top+h+30,size,'#382339',w-10,true);
      });
    }
  }
  async function deckCanvas(panels,seasonLabel,name,scale=1) {
    if(!panels.length) throw new Error('请先选择女神');
    // Keep a three-panel sheet below 16 million pixels on mobile.
    if(panels.length>1) scale=Math.min(scale,1.7);
    const canvas=document.createElement('canvas'),heading=panels.length>1&&name?98:0;
    const height=heading+deckHeight*panels.length+12*(panels.length-1);
    canvas.width=Math.round(deckWidth*scale);canvas.height=Math.round(height*scale);
    const g=canvas.getContext('2d');
    g.scale(scale,scale);
    g.fillStyle='#191526';g.fillRect(0,0,deckWidth,height);
    if(heading) {
      g.font='bold 42px '+sans;g.textBaseline='middle';g.textAlign='center';
      g.fillStyle='#fff4fa';g.fillText(name,deckWidth/2,heading/2,deckWidth-90);
    }
    g.translate(0,heading);
    for(const {forms,cards} of panels) {
      const title=panels.length===1&&name?name:forms.map(f=>f.name).join(' · ');
      await paintDeck(g,forms,cards,title,seasonLabel,scale);
      g.translate(0,deckHeight+12);
    }
    return canvas;
  }
  const hdDeckCanvas=(panels,seasonLabel,name)=>deckCanvas(panels,seasonLabel,name,3);
  async function deckImage(panels,seasonLabel,name) {
    const canvas=await hdDeckCanvas(panels,seasonLabel,name);
    return new Promise((resolve,reject)=>canvas.toBlob(blob=>{
      canvas.width=canvas.height=0;
      blob?resolve(blob):reject(new Error('导出卡组图片失败'));
    },'image/png'));
  }
  function preloadFrames() {
    for(const frame of ['common/attack','common/action','common/enhance','common/flare','sc/reaction_sc','sc/throughout_sc'])
      load(root+frame+'.png');
  }
  globalThis.CardPainter={draw,deckCanvas,hdDeckCanvas,deckImage,cardSizeFor,preloadFrames,missionFrame,modificationFrame,canRecover,recovery,effectText,artFallback,damageFields,printedFields};
})();
