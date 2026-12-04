"""Check a running 女神牌谱 site. Usage: python scripts/check-furuyoni-guides.py URL"""
import os
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright


with sync_playwright() as playwright:
    chrome = os.environ.get("CHROME_PATH")
    installed = Path("C:/Program Files/Google/Chrome/Application/chrome.exe")
    browser = playwright.chromium.launch(executable_path=chrome or (str(installed) if installed.exists() else None))
    page = browser.new_page(viewport={"width": 390, "height": 844})
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    url = sys.argv[1].rstrip("/") + "/"
    page.goto(url + "#/re-s1-2/guides/03_himika_a1/reviews", wait_until="domcontentloaded")

    # Current and archived reviews switch places with their actual card faces.
    cannon = page.locator("#guide-card-re_03_himika_o_n_3_s1_2")
    assert "Mr_ManGoo" in cannon.locator(":scope > dd").first.inner_text()
    old = cannon.locator("details").filter(has_text="云端栗子")
    assert old.count() == 1 and not old.evaluate("d => d.open")
    old.locator("summary").click()
    face = old.locator(".review-face canvas")
    face.scroll_into_view_if_needed()
    page.wait_for_function("c => c.width === 330", arg=face.element_handle())
    old.locator(".guide-card-name").click()
    assert "5–8" in page.locator("#viewer[open] .meta").first.inner_text()
    page.locator("#viewer .close").click()
    assert old.evaluate("d => d.open")

    jump = page.locator("#guide-card-na_03_himika_o_n_5")
    text = jump.locator(":scope > dd").first.inner_text()
    assert "Mr_ManGoo" in text and "云端栗子" in text
    assert "O" in page.locator("#guide-assessment h3").first.inner_text()
    assert "A1" in page.locator("#guide-assessment h3").last.inner_text()
    page.select_option("#season", "na-s10-2")
    current = page.locator("#guide-card-na_03_himika_o_n_3")
    assert "云端栗子" in current.locator(":scope > dd").first.inner_text()
    assert "Mr_ManGoo" in current.locator("details").all_text_contents()[-1]
    current.locator(":scope > dt .guide-card-name").click()
    detail = page.locator("#viewer .detail-version").filter(has_text="Mr_ManGoo")
    assert not detail.evaluate("d => d.open")
    detail.locator("summary").click()
    page.wait_for_function("c => c.width === 420", arg=detail.locator("canvas").element_handle())
    page.locator("#viewer .close").click()

    page.goto(url + "#/re-s1-2/guides/04_tokoyo_a1/card-na_04_tokoyo_a1_n_5_s3")
    retired = page.locator("#guide-card-na_04_tokoyo_a1_n_5_s3")
    assert retired.evaluate("row => row.closest('details').open")
    assert retired.locator(".source-review").count() == 2
    retired.locator(".guide-card-name").click()
    assert page.locator("#viewer #large-face").evaluate("async img => { await img.decode(); return img.naturalWidth === 340 }")
    page.locator("#viewer .close").click()
    page.goto(url + "#/re-s1-2/guides/04_tokoyo_a2/card-na_04_tokoyo_a2_n_2")
    unchanged = page.locator("#guide-card-re_04_tokoyo_a2_n_3")
    assert unchanged.is_visible() and "云端栗子" in unchanged.locator(":scope > dd").first.inner_text()
    page.goto(url + "#/na-s10-2/guides/08_hagane_a1/card-na_08_hagane_a1_s_1")
    repeat = page.locator("#guide-card-na_08_hagane_a1_s_1 > dd").first.locator(".source-review").filter(has_text="云端栗子")
    assert len(set(repeat.locator("a").evaluate_all("links => links.map(a => a.href)"))) >= 2

    for width in [320, 390, 1440]:
        page.set_viewport_size({"width": width, "height": 844})
        assert page.evaluate("document.documentElement.scrollWidth === innerWidth"), width

    # Exercise every legacy form route, including AA1 and O1/O2/O3.
    counts = page.evaluate("""async () => {
      let routes=0, guides=0, cards=0;
      for (const s of FURUYONI.seasons.filter(s=>!s.archive)) {
        const seen=new Set();
        for (const f of s.forms) {
          const route='#/'+s.id+'/guides/'+f.id+'/reviews';
          if (location.hash!==route) {
            const ready=new Promise(resolve=>window.addEventListener('hashchange',resolve,{once:true}));
            location.hash=route;
            await ready;
          }
          const page=document.querySelector('[data-guide-form]');
          if(page?.dataset.guideForm!==f.id) throw Error(route+' route');
          routes++;
          if(seen.has(f.base)) continue;
          seen.add(f.base);
          guides++;
          const forms=s.forms.filter(x=>x.base===f.base);
          const ids=new Set(forms.flatMap(x=>x.cards.map(c=>c.id)));
          const rows=[...page.querySelectorAll('#guide-reviews > section > dl > .review-row')];
          if(rows.length!==ids.size || rows.some(row=>!ids.has(row.id.slice(11)))) throw Error(route+' card pool');
          const anchors=[...page.querySelectorAll('[id]')].map(n=>n.id);
          if(new Set(anchors).size!==anchors.length) throw Error(route+' duplicate anchor');
          if(page.querySelector('#guide-reviews details[open]')) throw Error(route+' open history');
          if(page.querySelectorAll('#guide-builds > .guide-decks').length!==forms.length) throw Error(route+' builds');
          cards+=rows.length;
        }
      }
      return {routes,guides,cards};
    }""")
    assert not errors, errors
    print(counts, "current and historical cards, dialogs, links, and responsive layout passed")
    browser.close()
