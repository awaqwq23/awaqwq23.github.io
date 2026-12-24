"""Usage: python scripts/check-furuyoni-laceration.py SITE_URL"""
import base64
import os
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright


with sync_playwright() as p:
    installed = Path("C:/Program Files/Google/Chrome/Application/chrome.exe")
    browser = p.chromium.launch(executable_path=os.getenv("CHROME_PATH") or (str(installed) if installed.exists() else None))
    page = browser.new_page(viewport={"width": 390, "height": 844})
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.goto(sys.argv[1].rstrip("/") + "/#/na-s10-2/diy/24_shisui_o")
    page.evaluate("""async () => {
      const check=(value,msg)=>{if(!value)throw Error(msg)};
      for(const season of FURUYONI.seasons.filter(s=>s.id.startsWith('na-'))){
        const cards=season.forms.find(f=>f.id==='24_shisui_o').cards;
        for(const c of cards){
          check(Boolean(c.laceration)===['n_2','n_4','s_2'].includes(c.poolSlot),c.id+' attack');
          check(Boolean(c.costLaceration)===['s_2','s_4'].includes(c.poolSlot),c.id+' cost');
        }
      }
      const base={name:'测试',type:'攻击',kind:'special',cost:'X',damage:'X/Y',laceration:false};
      async function face(patch){
        const canvas=document.createElement('canvas'),g=canvas.getContext('2d');
        const fill=g.fillText.bind(g);
        g.fillText=(t,...args)=>{check(!/[{}]/.test(t),'printed plain brace: '+t);fill(t,...args)};
        await CardPainter.draw(canvas,{...base,...patch});
        return canvas;
      }
      const get=(v,rect)=>v.getContext('2d').getImageData(...rect).data;
      const equal=(v,w,rect)=>{const b=get(w,rect);return get(v,rect).every((x,i)=>x===b[i])};
      const damage=[0,830,170,194], cost=[595,0,138,100];
      const normal=await face({}), attack=await face({damage:'{X/Y}'}), flare=await face({cost:'{X}'});
      check(!equal(normal,attack,damage)&&equal(normal,attack,cost),'attack only');
      check(!equal(normal,flare,cost)&&equal(normal,flare,damage),'cost only');
      const both=await face({damage:'{X/Y}',cost:'{X}'});
      check(equal(attack,both,damage)&&equal(flare,both,cost),'both');
      const flagged=await face({laceration:true,costLaceration:true});
      check(both.toDataURL()===flagged.toDataURL(),'syntax matches original flags');
      const recovery=await face({damage:'{X/Y}',recover:'我方命为3。'});
      check(equal(attack,recovery,[0,850,180,126]),'recovery overlaps damage');
      check(attack.toDataURL()===(await face({damage:'/*裂伤*/X/Y'})).toDataURL(),'legacy syntax');
      const inline=await face({text:'攻击{1/2}，花费{2}'});
      check(!equal(inline,await face({text:'攻击1/2，花费2'}),[165,720,520,230]),'inline');
    }""")
    page.select_option("#tool-form", "24_shisui_o")
    page.select_option("#tool-card", label="青莲绽裂")
    assert page.input_value("#ccost") == "{2}"
    assert page.input_value("#cdamage") == "{2/1}"
    page.fill("#cdamage", "2/1")
    assert page.input_value("#claceration") == "normal"
    page.select_option("#claceration", "laceration")
    assert page.input_value("#cdamage") == "{2/1}"
    page.select_option("#claceration", "normal")
    assert page.input_value("#cdamage") == "2/1"
    page.fill("#ccost", "2")
    page.fill("#cdamage", "{X/Y}")
    page.fill("#ccost", "{X}")
    assert page.input_value("#claceration") == "laceration"
    with page.expect_download() as download:
        page.click("#png")
    # The preview and the downloaded PNG must represent the same rendered bitmap.
    data = page.locator("#preview").evaluate("v=>v.toDataURL().split(',')[1]")
    assert download.value.path().read_bytes() == base64.b64decode(data)
    page.click(".diy-preview")
    meta = page.locator("#viewer[open] .meta").first.inner_text()
    assert "{X/Y}" in meta and "{X}" in meta, meta
    page.wait_for_function("document.querySelector('#large-face')?.width===733")
    assert page.locator("#large-face").evaluate("v=>v.toDataURL().split(',')[1]") == data
    assert not errors, errors
    browser.close()
    print("PASS: original cards, attack/cost independence, inline, DIY, details, PNG")
