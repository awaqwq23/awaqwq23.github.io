"""Check grouped zone icons on a running site: python scripts/check-furuyoni-zone-owners.py URL."""
import os
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright


with sync_playwright() as p:
    installed = Path("C:/Program Files/Google/Chrome/Application/chrome.exe")
    browser = p.chromium.launch(executable_path=os.environ.get("CHROME_PATH") or (str(installed) if installed.exists() else None))
    page = browser.new_page()
    page.goto((sys.argv[1] if len(sys.argv) > 1 else "http://localhost:18739").rstrip("/") + "/", wait_until="networkidle")
    result = page.evaluate("""async () => {
      const drawn=[], original=CanvasRenderingContext2D.prototype.drawImage;
      CanvasRenderingContext2D.prototype.drawImage=function(image,...args){
        if(image.src?.includes('/inline-icons/')) drawn.push(image.src.split('/').pop());
        return original.call(this,image,...args);
      };
      const check=async(text,expected,card={})=>{
        drawn.length=0;
        await CardPainter.draw(document.createElement('canvas'),{
          id:'zone-owner-check',name:'区域测试',kind:'normal',type:'行动',text,
          ...card
        });
        const zones=drawn.filter(x=>/^[so]_(aura|flare|life)\\.png$/.test(x));
        if(JSON.stringify(zones)!==JSON.stringify(expected.map(x=>x+'.png')))
          throw Error(text+' '+JSON.stringify(zones));
      };
      try {
        await check('对方装、气、命',['o_aura','o_flare','o_life']);
        await check('对方装或气或命',['o_aura','o_flare','o_life']);
        await check('我方装和气与命',['s_aura','s_flare','s_life']);
        await check('对手的装及气以及命',['o_aura','o_flare','o_life']);
        await check('对方装、我方气、命',['o_aura','s_flare','s_life']);
        await check('对方装。气与命',['o_aura','s_flare','s_life']);
        await check('对方装、生命、命运、气魄',['o_aura']);
        await check('其他女神的卡牌组装了此机巧。虚、我方装、对方气',['s_aura','o_flare']);
        const cards=[];
        for(const s of FURUYONI.seasons) for(const f of s.forms) for(const c of f.cards)
          if(c.name.includes('背离万象')||c.id==='na_24_shisui_o_n_7_s8_2') cards.push({season:s.id,c});
        for(const versions of Object.values(FURUYONI.lines)) for(const {c} of versions)
          if(c.name.includes('背离万象')||c.id==='na_24_shisui_o_n_7_s8_2') cards.push({season:'archive',c});
        if(!cards.some(({c})=>c.name.includes('背离万象'))) throw Error('Missing real card');
        for(const {c} of cards){
          drawn.length=0;
          await CardPainter.draw(document.createElement('canvas'),c);
          const zones=drawn.filter(x=>/^[so]_(aura|flare|life)\\.png$/.test(x));
          if(!zones.join(',').includes('o_aura.png,o_flare.png,o_life.png'))
            throw Error(c.id+' '+JSON.stringify(zones));
        }
        return {cases:8,cards:cards.map(({season,c})=>({season,id:c.id,name:c.name,fullFace:!!c.fullFace}))};
      } finally {CanvasRenderingContext2D.prototype.drawImage=original;}
    }""")
    kururu = page.evaluate("""async()=>{
      // Fixed expectations are from the actual card wording, independent of tokenizer regexes.
      const expected={
        na_10_kururu_o_n_1:['o_life'],na_10_kururu_o_n_4:['o_aura','o_life'],
        re_10_kururu_o_n_4:['o_aura','o_flare','o_life'],
        na_10_kururu_o_n_7:['dust'],na_10_kururu_o_s_1:['o_aura','s_aura'],
        re_10_kururu_o_s_1:['o_aura','s_aura'],
        na_10_kururu_o_s_2:['o_life'],na_10_kururu_o_s_2_s2:['o_life'],
        na_10_kururu_a1_n_1:['o_life'],na_10_kururu_a1_s_3_s8_2:['outside'],
        na_10_kururu_a1_s_3:['dust','dust'],na_10_kururu_a1_s_3_ex1:['s_flare'],
        na_10_kururu_a2_s_4:['dust','s_aura','dust']
      };
      const cards=new Map;
      for(const s of FURUYONI.seasons)for(const f of s.forms)
        if(f.id.startsWith('10_kururu'))for(const c of f.cards)cards.set(c.id,c);
      for(const versions of Object.values(FURUYONI.lines))for(const {c} of versions)
        if(c.id.includes('10_kururu'))cards.set(c.id,c);
      const glyphs=[],original=CanvasRenderingContext2D.prototype.drawImage,issues=[];
      CanvasRenderingContext2D.prototype.drawImage=function(im,...args){
        const match=/\\/inline-icons\\/([so]_(?:aura|flare|life|flow)|dust|distance|outside|lost)\\.png/.exec(im.src||'');
        if(match)glyphs.push(match[1]);
        return original.call(this,im,...args);
      };
      try{
        for(const c of cards.values()){
          glyphs.length=0;await CardPainter.draw(document.createElement('canvas'),c,'',733,true);
          const want=expected[c.id]||[];
          if(JSON.stringify(glyphs)!==JSON.stringify(want))issues.push({id:c.id,name:c.name,expected:want,actual:[...glyphs]});
        }
      }finally{CanvasRenderingContext2D.prototype.drawImage=original}
      if(!cards.has('na_10_kururu_a2_n_1')||!cards.has('na_10_kururu_a2_s_4'))throw Error('Missing laser/deep connection cards');
      return {cards:cards.size,issues};
    }""")
    print(kururu)
    assert not kururu['issues'], kururu['issues']
    print(result)
    browser.close()
