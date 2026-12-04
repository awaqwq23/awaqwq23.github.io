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
  const serif='"Noto Serif SC","Songti SC",SimSun,serif';
  const sans='"Microsoft YaHei","PingFang SC","Noto Sans CJK SC",sans-serif';
  function wrap(ctx,text,width) {
    const out=[];
    for(const para of String(text||'').split('\n')){
      let line='';
      for(const char of para){if(line && ctx.measureText(line+char).width>width){out.push(line);line='';}line+=char;}
      out.push(line);
    }
    return out;
  }
  const stamp=new WeakMap();
  async function draw(canvas,c,formName='',resolution=733,requireImages=false) {
    const token={};stamp.set(canvas,token);
    const type=/攻击/.test(c.type)?'attack':/付与|附与|强化|付予/.test(c.type)?'enhance':'action';
    const special=c.kind==='special', extra=c.kind==='extra';
    const part=name=>load(root+name+'.png');
    const [art,frame,corner,sub]=await Promise.all([
      load(c.art || c.image),part('common/'+type),special?part('common/flare'):extra?part('common/extend'):null,
      /对应/.test(c.type)?part('sc/reaction_sc'):/全力/.test(c.type)?part('sc/throughout_sc'):null
    ]);
    if(stamp.get(canvas)!==token)return false;
    if(requireImages&&(!art||!frame||(special||extra)&&!corner||/对应|全力/.test(c.type)&&!sub))
      throw new Error(c.name+'的图片加载失败，请重试');
    const W=733,H=1024;
    canvas.width=resolution;canvas.height=Math.round(H*resolution/W);
    const g=canvas.getContext('2d');g.scale(canvas.width/W,canvas.height/H);
    g.fillStyle='#e4d9de';g.fillRect(0,0,W,H);
    if(art){const ratio=Math.max(W/art.width,H/art.height);g.drawImage(art,(W-art.width*ratio)/2,(H-art.height*ratio)/2,art.width*ratio,art.height*ratio);}
    if(frame)g.drawImage(frame,0,0,W,H);
    if(corner)g.drawImage(corner,0,0,W,H);
    if(sub)g.drawImage(sub,0,0,W,H);
    g.textAlign='center';g.textBaseline='middle';g.fillStyle='#28202c';
    const titleSize=Math.min(56,Math.floor(455/Math.max(1,[...c.name].length)));
    g.font='bold '+titleSize+'px '+serif;
    [...c.name].forEach((ch,i)=>g.fillText(ch,56,105+i*titleSize));
    function number(value,x,y,size) {
      g.font='bold '+size+'px '+serif;g.lineJoin='round';g.strokeStyle='#fffaf2';g.lineWidth=6;g.fillStyle='#322335';
      g.strokeText(String(value),x,y);g.fillText(String(value),x,y);
    }
    if(special)number(c.cost??'',685,37,49);
    const range=Array.isArray(c.range)?c.range.join('、'):c.range;
    if(range){g.textAlign='left';number(range,106,41,36);g.textAlign='center';}
    if(type==='attack'&&c.damage){const [a,l]=String(c.damage).split('/');number(a,61,903,48);number(l??'',121,954,48);}
    if(type==='enhance'&&c.charge!=null)number(c.charge,86,895,48);
    g.fillStyle='#352936';g.textAlign='left';
    const top=745,bottom=954;
    let size=31,lines;
    do{g.font=size+'px '+sans;lines=wrap(g,c.text,530);if(lines.length*size*1.22<=bottom-top)break;size--;}while(size>=9);
    lines.forEach((line,i)=>g.fillText(line,162,top+i*size*1.22,532));
    g.textAlign='center';g.font='20px '+sans;g.fillStyle='#544859';g.fillText([formName,c.id].filter(Boolean).join('  ·  '),390,988,592);
    return true;
  }
  async function deckImage(forms,cards,title,seasonLabel) {
    const W=1900,H=920,side=355;
    const canvas=document.createElement('canvas');
    canvas.width=W;canvas.height=H;
    const g=canvas.getContext('2d');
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
      const start=(W-row.length*(w+gap)+gap)/2;
      row.forEach(({c,face},i)=>{
        const x=start+i*(w+gap),top=y+28,h=w*1024/733;
        g.fillStyle='#65495e';g.fillRect(x-2,top-2,w+4,h+65);
        g.drawImage(face,x,top,w,h);
        g.fillStyle='#f8e9ef';g.fillRect(x,top+h,w,61);
        g.font='bold 24px '+sans;
        if(g.measureText(c.name).width<=w-10){
          label(c.name,x+w/2,top+h+30,24,'#382339',w-10,true);
        }else{
          const chars=[...c.name],middle=Math.ceil(chars.length/2);
          label(chars.slice(0,middle).join(''),x+w/2,top+h+18,22,'#382339',w-10,true);
          label(chars.slice(middle).join(''),x+w/2,top+h+43,22,'#382339',w-10,true);
        }
      });
    }
    return new Promise((resolve,reject)=>canvas.toBlob(blob=>
      blob?resolve(blob):reject(new Error('导出卡组图片失败')),'image/png'));
  }
  globalThis.CardPainter={draw,deckImage};
})();
