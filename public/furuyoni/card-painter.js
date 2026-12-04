(() => {
  'use strict';
  const cache=new Map();
  function load(url) {
    if(!url)return Promise.resolve(null);
    if(!cache.has(url))cache.set(url,new Promise(resolve=>{
      const image=new Image();image.onload=()=>resolve(image);
      image.onerror=()=>{cache.delete(url);resolve(null);};
      image.src=url;
    }));
    return cache.get(url);
  }
  const root='assets/digital/diy/parts/';
  const cardSize=Object.freeze({width:733,height:1024});
  const fortuneSize=Object.freeze({width:1024,height:733});
  const cardSizeFor=c=>c.type==='命运牌'?fortuneSize:cardSize;
  const serif='"Noto Serif SC","Source Han Serif SC","Songti SC",SimSun,serif';
  const sans='"Microsoft YaHei","PingFang SC","Noto Sans CJK SC",sans-serif';
  const cardSerif='"Noto Serif SC Card",'+serif;
  const cardSans='"Noto Sans SC Card",'+sans;
  const cardFonts=Promise.allSettled([
    new FontFace('Noto Serif SC Card','url(assets/fonts/card-serif-black.woff2)',{weight:'900'}),
    new FontFace('Noto Sans SC Card','url(assets/fonts/card-sans-bold.woff2)',{weight:'700'})
  ].map(font=>font.load().then(loaded=>document.fonts.add(loaded))));
  const canRecover=c=>(c.kind==='special'||c.kind==='extra'&&c.extraSpecial)&&!['任务牌','命运牌'].includes(c.type);
  const recovery=c=>canRecover(c)?[['再起',c.recover],['即再起',c.immediateRecover]].filter(([,condition])=>condition?.trim()):[];
  function faceRules(text='') {
    return String(text??'').replace(/^[ \t]*[（(][^\r\n]*[）)][ \t]*(?:\r?\n|$)/gm,'')
      .replace(/([。！？])[ \t]*[（(][^（）()\r\n]*[）)](?=[ \t]*$)/gm,'$1')
      .replace(/^(【[^】\r\n]+】)[ \t]*(?=(?:(?:我方|对方)?[装气命]|间距|虚|距|灰尘|\/\*[^*\r\n]+\*\/)[ \t]*(?:[→↔←]|\/\*[→↔←]\*\/))/gm,'$1\n')
      .trim();
  }
  const inlineRoot='assets/digital/diy/inline-icons/';
  const glyphs={
    装:'s_aura',气:'s_flare',命:'s_life',虚:'dust',距:'distance',间距:'distance',
    我方装:'s_aura',我方气:'s_flare',我方命:'s_life',对方装:'o_aura',对方气:'o_flare',对方命:'o_life',
    SS:'s_flow',资金流:'s_flow','→':'arrow','↔':'t_arrow'
  };
  const inlineTerms=/\/\*([^*\r\n]+)\*\/|《[^》]*》|「[^」]*」|攻击距离|距离|装附|装饰|安装|装备|虚路|虚空|虚鱼|虚影|虚幻|生命|致命|命运|命名|命令|使命|气魄|气合|气焰|气势|气息|聚气|气场|天气|运气|种子结晶|资金流|间距|SS|[装气命虚距→↔]/g;
  async function ruleRuns(text='') {
    text=String(text??'');
    const runs=[];
    let offset=0;
    for(const m of text.matchAll(inlineTerms)){
      const term=m[1]?.trim()||m[0];
      const owner=!m[1]&&/^[装气命]$/.test(term)&&/(我方|对方|对手)(?:的)?$/.exec(text.slice(offset,m.index));
      const key=owner?(owner[1]==='我方'?'我方':'对方')+term:term;
      const path=key==='种子结晶'||key==='种子'?root+'common/seed.png':
        Object.hasOwn(glyphs,key)?inlineRoot+glyphs[key]+'.png':'';
      if(!path) continue;
      const start=owner?m.index-owner[0].length:m.index;
      const end=m.index+m[0].length;
      if(start>offset) runs.push({text:text.slice(offset,start)});
      const icon=load(path);
      runs.push({text:owner?text.slice(start,end):term,icon,zone:!!glyphs[key]&&!/arrow/.test(glyphs[key])});
      offset=end;
    }
    if(offset<text.length) runs.push({text:text.slice(offset)});
    return Promise.all(runs.map(async part=>({...part,icon:await part.icon})));
  }
  function wrapRules(g,runs,width,size){
    const paragraphs=[[]], measures=new Map();
    for(const part of runs){
      if(part.icon){
        const ratio=part.icon.width/part.icon.height;
        const imageWidth=Math.min(width,part.zone?size*4:size*1.04*ratio);
        paragraphs.at(-1).push({...part,width:imageWidth,height:imageWidth/ratio});
      }else{
        for(const char of part.text){
          if(char==='\n'){paragraphs.push([]);continue;}
          if(!measures.has(char)) measures.set(char,g.measureText(char).width);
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
            visible+=token.zone?4:1;
          }
          // Prefer balanced lines; preserve explicit single-character paragraphs.
          const singleton=canReflow&&visible===1;
          const badStart=first&&!first.icon&&closing.test(first.text);
          const badEnd=last&&!last.icon&&opening.test(last.text);
          const ragged=(width-used)/width;
          const cost=costs[end+1]+1+ragged*ragged*.2+
            (singleton?100:0)+(badStart||badEnd?10000:0);
          if(cost<costs[start]){costs[start]=cost;breaks[start]=end+1;}
        }
      }
      for(let start=0;start<tokens.length;){
        const end=breaks[start],line=[];
        for(const token of tokens.slice(start,end)){
          const last=line.at(-1);
          if(!token.icon&&last&&!last.icon){last.text+=token.text;last.width+=token.width;}
          else line.push({...token});
        }
        lines.push(line);start=end;
      }
    }
    return lines;
  }
  function drawRules(g,runs,x,top,width,height,maxSize,conditions=[]){
    g.textAlign='left';g.textBaseline='top';
    const blocks=[{runs,maxSize},...conditions.map(runs=>({runs,maxSize:30,condition:true}))].filter(block=>block.runs.length);
    const gap=8;
    let scale=1;
    for(;;){
      let total=0;
      for(const block of blocks){
        block.size=block.maxSize*scale;
        g.font='700 '+block.size+'px '+cardSans;
        block.lines=wrapRules(g,block.runs,width,block.size);
        block.heights=block.lines.map(line=>Math.max(block.size*1.13,...line.map(part=>part.height||0)));
        block.height=block.heights.reduce((sum,value)=>sum+value,0);
        total+=block.height+(block.condition?gap:0);
      }
      if(total<=height) break;
      scale*=Math.min(.96,height/total);
    }
    let y=top;
    const conditionHeight=blocks.filter(block=>block.condition).reduce((sum,block)=>sum+block.height+gap,0);
    let firstCondition=true;
    for(const {lines,heights,size,condition} of blocks){
      if(condition){
        if(firstCondition){
          y=top+height-conditionHeight;
          g.fillRect(x,y,width,1.5);
          firstCondition=false;
        }
        y+=gap;
      }
      g.font='700 '+size+'px '+cardSans;
      lines.forEach((line,i)=>{
        let next=x;
        for(const part of line){
          if(part.icon) g.drawImage(part.icon,next,y+(heights[i]-part.height)/2,part.width,part.height);
          else g.fillText(part.text,next,y+(heights[i]-size*1.13)/2,part.width||width);
          next+=part.width;
        }
        y+=heights[i];
      });
    }
  }
  const stamp=new WeakMap();
  const missionFrame=c=>root+'fixed_size_sp/plan_'+(/_w(?:_|$)/.test(c.id)?'2':'1')+'.png';
  async function drawMission(canvas,c,formName,resolution,token) {
    const [frame,runs]=await Promise.all([load(missionFrame(c)),ruleRuns(faceRules(c.text)),cardFonts]);
    if(stamp.get(canvas)!==token) return false;
    const {width:W,height:H}=cardSize;
    canvas.width=resolution;canvas.height=Math.round(H*resolution/W);
    const g=canvas.getContext('2d');
    g.scale(canvas.width/W,canvas.height/H);
    g.fillStyle='#efe6dc';g.fillRect(0,0,W,H);
    g.strokeStyle='#ab916f';g.lineWidth=3;g.strokeRect(24,24,W-48,H-48);
    g.fillStyle='#3b2940';g.textAlign='center';g.textBaseline='middle';
    g.font='700 34px '+sans;g.fillText('任务牌',W/2,125);
    g.font='800 76px '+serif;g.fillText(c.name,W/2,248,W-110);
    if(frame) g.drawImage(frame,54,348,W-108,(W-108)*frame.height/frame.width);
    g.fillStyle='#fff8f0';g.fillRect(54,500,W-108,330);
    g.fillStyle='#352535';
    drawRules(g,runs,84,530,565,280,43);
    g.textAlign='center';g.textBaseline='middle';g.font='600 24px '+serif;
    g.fillText([formName,c.footer??c.id].filter(Boolean).join('  ·  '),W/2,908,W-110);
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
    g.font='800 62px '+serif;g.fillText(c.name,W/2,76,W-130);
    g.font='700 24px '+sans;g.fillText('命运牌',W/2,173,W-180);
    drawRules(g,runs,114,224,795,355,43);
    g.textAlign='center';g.textBaseline='middle';g.font='600 24px '+serif;
    g.fillText([formName,c.footer??c.id].filter(Boolean).join('  ·  '),W/2,624,W-170);
    return true;
  }
  async function draw(canvas,c,formName='',resolution=733,requireImages=false) {
    const token={};stamp.set(canvas,token);
    if(c.type==='任务牌') return drawMission(canvas,c,formName,resolution,token);
    if(c.type==='命运牌') return drawFortune(canvas,c,formName,resolution,token);
    const type=/攻击/.test(c.type)?'attack':/付与|附与|强化|付予/.test(c.type)?'enhance':'action';
    const special=c.kind==='special', extra=c.kind==='extra';
    const part=name=>load(root+name+'.png');
    const [art,frame,corner,sub,runs,conditions]=await Promise.all([
      load(c.art || c.image),part('common/'+type),special?part('common/flare'):extra?part('common/extend'):null,
      /对应/.test(c.type)?part('sc/reaction_sc'):/全力/.test(c.type)?part('sc/throughout_sc'):null,
      ruleRuns(faceRules(c.text)),Promise.all(recovery(c).map(([label,text])=>ruleRuns(label+'：'+faceRules(text)))),cardFonts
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
    g.textAlign='center';g.textBaseline='middle';g.fillStyle='#28202c';
    const title=[...c.name],titleSize=Math.min(64,Math.floor(465/Math.max(1,title.length)));
    g.font='900 '+titleSize+'px '+cardSerif;
    g.strokeStyle=g.fillStyle;g.lineWidth=1.1;
    title.forEach((ch,i)=>{
      const y=105+i*titleSize;
      g.strokeText(ch,56,y);
      g.fillText(ch,56,y);
    });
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
    if(special)number(c.cost,685,37,64,72);
    const range=Array.isArray(c.range)?c.range.join('、'):c.range;
    if(range){g.textAlign='left';number(range,106,41,60,288,'range');g.textAlign='center';}
    if(type==='attack'&&c.damage){const [a,l]=String(c.damage).split('/');number(a,61,903,86,72,'damage');number(l,121,952,86,72,'damage');}
    if(type==='enhance')number(c.charge,86,895,80,72);
    g.fillStyle='#30232e';
    drawRules(g,runs,162,722,530,233,34,conditions);
    g.textAlign='center';g.textBaseline='middle';g.font='600 22px '+serif;g.fillStyle='#49384b';
    g.fillText([formName,c.footer??c.id].filter(Boolean).join('  ·  '),390,988,592);
    return true;
  }
  async function paintDeck(forms,cards,title,seasonLabel,scale) {
    const W=1900,H=920,side=355;
    const canvas=document.createElement('canvas');
    canvas.width=W*scale;canvas.height=H*scale;
    const g=canvas.getContext('2d');
    g.scale(scale,scale);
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
        await draw(face,c,f.name,240,true);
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
      const row=faces.filter(({c})=>c.kind===kind), w=140, gap=15;
      label(heading,W/2,y,28,'#f0c9d8',panelWidth,true);
      if(!row.length) label('尚未选牌',W/2,y+110,24,'#c3aebb',panelWidth);
      const start=(W-row.length*(w+gap)+gap)/2;
      row.forEach(({c,face},i)=>{
        const x=start+i*(w+gap),top=y+28,h=w*cardSize.height/cardSize.width;
        g.fillStyle='#65495e';g.fillRect(x-2,top-2,w+4,h+65);
        g.drawImage(face,x,top,w,h);
        g.fillStyle='#f8e9ef';g.fillRect(x,top+h,w,61);
        g.font='bold 24px '+sans;
        const size=Math.floor(24*Math.min(1,(w-10)/g.measureText(c.name).width));
        label(c.name,x+w/2,top+h+30,size,'#382339',w-10,true);
      });
    }
    return canvas;
  }
  async function deckCanvas(panels,seasonLabel,name,scale=1) {
    const images=await Promise.all(panels.map(({forms,cards})=>
      paintDeck(forms,cards,panels.length===1&&name?name:forms.map(f=>f.name).join(' · '),seasonLabel,scale)
    ));
    let canvas=images[0];
    if(images.length>1) {
      canvas=document.createElement('canvas');
      const width=images[0].width,gap=12*scale,heading=name?98*scale:0;
      canvas.width=width;
      canvas.height=heading+images.reduce((height,image)=>height+image.height,0)+gap*(images.length-1);
      const g=canvas.getContext('2d');
      g.fillStyle='#191526';g.fillRect(0,0,width,canvas.height);
      if(name) {
        g.font='bold '+42*scale+'px '+sans;g.textBaseline='middle';g.textAlign='center';
        g.fillStyle='#fff4fa';g.fillText(name,width/2,heading/2,width-90*scale);
      }
      let y=heading;
      for(const image of images) {
        g.drawImage(image,0,y);
        y+=image.height+gap;
      }
    }
    return canvas;
  }
  async function deckImage(panels,seasonLabel,name) {
    const canvas=await deckCanvas(panels,seasonLabel,name);
    return new Promise((resolve,reject)=>canvas.toBlob(blob=>
      blob?resolve(blob):reject(new Error('导出卡组图片失败')),'image/png'));
  }
  function preloadFrames() {
    for(const frame of ['common/attack','common/action','common/enhance','common/flare','sc/reaction_sc','sc/throughout_sc'])
      load(root+frame+'.png');
  }
  globalThis.CardPainter={draw,deckCanvas,deckImage,cardSizeFor,preloadFrames,missionFrame,canRecover,recovery};
})();
