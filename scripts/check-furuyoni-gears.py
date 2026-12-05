"""Native Kururu gear regression. Usage: python scripts/check-furuyoni-gears.py [AFTER_URL] [BEFORE_URL]
Optional BEFORE_URL compares shared action cards without fixing exact design dimensions.
"""
import json
import os
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

PROBE = r"""async()=>{
 const result=[], issues=[], seen=new Set();
 for(const season of FURUYONI.seasons.filter(s=>['na-s10-2','re-s1-2'].includes(s.id))){
  for(const form of season.forms.filter(f=>/^10_kururu_(o|a1|a2)$/.test(f.id))){
   for(const card of form.cards){
    if(!/KiKou/.test(JSON.stringify(card))||seen.has(card.id))continue;
    seen.add(card.id);
    const canvas=document.createElement('canvas'), g=canvas.getContext('2d'), events=[];
    const draw=g.drawImage.bind(g),fill=g.fillText.bind(g);
    const point=(x,y)=>new DOMPoint(x,y).matrixTransform(g.getTransform());
    g.drawImage=function(im,...a){
      let x,y,w,h;
      if(a.length===2)[x,y,w,h]=[...a,im.width,im.height];
      else if(a.length===4)[x,y,w,h]=a;
      else [x,y,w,h]=a.slice(4);
      const p=point(x,y),q=point(x+w,y+h);
      events.push({kind:'image',src:im.src||'',im,args:a,x:Math.min(p.x,q.x),y:Math.min(p.y,q.y),w:Math.abs(q.x-p.x),h:Math.abs(q.y-p.y)});
      draw(im,...a);
    };
    g.fillText=function(t,x,y,max){
      const m=g.measureText(t),sx=max===undefined?1:Math.min(1,max/m.width),p=point(x-m.actualBoundingBoxLeft*sx,y-m.actualBoundingBoxAscent),q=point(x+m.actualBoundingBoxRight*sx,y+m.actualBoundingBoxDescent);
      events.push({kind:'text',text:String(t),font:parseFloat(g.font.match(/[\d.]+px/)[0]),x:p.x,y:p.y,w:q.x-p.x,h:q.y-p.y});
      fill(t,x,y,...(max===undefined?[]:[max]));
    };
    await CardPainter.draw(canvas,card,form.name,733,true);
    const frames=events.filter(e=>e.src?.includes('/kikou_frame.'));
    if(!frames.length){issues.push(card.id+': no gear frame rendered');continue;}
    const panels=[];
    for(let n=0;n<frames.length;n+=3){
      const slices=frames.slice(n,n+3),box={x:slices[0].x,y:slices[0].y,w:slices[0].w,h:slices.reduce((a,e)=>a+e.h,0)};
      const content=events.filter(e=>e.kind==='text'&&e.font<=46&&e.y+e.h>box.y+2&&e.y<box.y+box.h-2);
      for(const e of content){
        if(e.x<box.x-2||e.x+e.w>box.x+box.w+2||e.y<box.y-2||e.y+e.h>box.y+box.h+2)issues.push(card.id+': text exceeds gear panel '+JSON.stringify(e));
      }
      panels.push({...box,fontMin:Math.min(...content.map(e=>e.font)),fontMax:Math.max(...content.map(e=>e.font)),texts:content.length});
    }
    // Test rendered gear ink rather than its transparent bounding box.
    const gears=events.filter(e=>/\/gear(?:_adagami)?\.png/.test(e.src||''));
    for(const gear of gears){
      const mask=document.createElement('canvas');mask.width=canvas.width;mask.height=canvas.height;
      mask.getContext('2d').drawImage(gear.im,gear.x,gear.y,gear.w,gear.h);
      const nearby=events.filter(e=>((e.kind==='text'&&e.font<=46)||(e.kind==='image'&&!/\/(?:g_|gear|kikou_frame)/.test(e.src||'')&&e.w<200))&&e.x<gear.x+gear.w&&e.x+e.w>gear.x&&e.y<gear.y+gear.h&&e.y+e.h>gear.y);
      for(const e of nearby){
        const x=Math.max(0,Math.ceil(e.x+1)),y=Math.max(0,Math.ceil(e.y+1)),w=Math.min(canvas.width-x,Math.floor(e.w-2)),h=Math.min(canvas.height-y,Math.floor(e.h-2));
        if(w<=0||h<=0)continue;
        const rgba=mask.getContext('2d').getImageData(x,y,w,h).data;
        let ink=0;for(let i=3;i<rgba.length;i+=4)if(rgba[i]>160)ink++;
        if(ink>2)issues.push(card.id+': '+(e.text||e.src)+' overlaps gear ink ('+ink+' pixels)');
      }
    }
    result.push({id:card.id,form:form.id,type:card.type,width:canvas.width,height:canvas.height,panels});
   }
  }
 }
 return {cards:result,issues};
}"""

with sync_playwright() as p:
    chrome=Path('C:/Program Files/Google/Chrome/Application/chrome.exe')
    browser=p.chromium.launch(executable_path=os.getenv('CHROME_PATH') or (str(chrome) if chrome.exists() else None))
    def probe(url):
        page=browser.new_page()
        page.goto(url.rstrip('/')+'/#/na-s10-2/cards/10_kururu_o')
        page.wait_for_function('window.CardPainter && window.FURUYONI')
        data=page.evaluate(PROBE)
        page.close()
        return data
    after=probe(sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:18742')
    assert after['cards'],'No actual gear cards exercised'
    assert {r['form'] for r in after['cards']} >= {'10_kururu_o','10_kururu_a1','10_kururu_a2'},'Missing O/A1/A2'
    assert any(len(r['panels'])>1 for r in after['cards']),'No multi-gear card exercised'
    assert all(r['width']==733 and r['height']==1024 for r in after['cards']),'Unexpected native resolution'
    if len(sys.argv)>2:
        before=probe(sys.argv[2]);old={r['id']:r for r in before['cards']};expanded=[]
        for row in after['cards']:
            if row['id'] not in old or '行动' not in row['type']:continue
            for a,b in zip(row['panels'],old[row['id']]['panels']):
                assert a['x']<=b['x']+2 and a['w']>=b['w']-2,(row['id'],'action panel shrank',a,b)
                if a['x']<b['x']-5 and a['w']>b['w']+5:expanded.append(row['id'])
        assert expanded,'No action panel expanded into prior left blank space'
        print('Expanded action panels:',len(set(expanded)))
    print(json.dumps(after,ensure_ascii=False,indent=2))
    assert not after['issues'],'\n'.join(after['issues'])
    browser.close()
    print('PASS: native gear bounds, O/A1/A2, multi-gear, text and icon separation')
