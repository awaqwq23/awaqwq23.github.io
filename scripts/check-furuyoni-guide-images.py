"""Usage: python scripts/check-furuyoni-guide-images.py URL (GUIDE_TEST_PROXY optional)."""
import os
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright


URL = sys.argv[1].rstrip('/') + '/'
with sync_playwright() as p:
    chrome = Path('C:/Program Files/Google/Chrome/Application/chrome.exe')
    options = {'executable_path': os.environ.get('CHROME_PATH') or (str(chrome) if chrome.exists() else None)}
    if os.environ.get('GUIDE_TEST_PROXY'):
        options['proxy'] = {'server': os.environ['GUIDE_TEST_PROXY'], 'bypass': '127.0.0.1,localhost'}
    browser = p.chromium.launch(**options)
    context = browser.new_context(permissions=['clipboard-read', 'clipboard-write'])
    page = context.new_page()
    page.set_default_timeout(120000)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(URL, wait_until='domcontentloaded')
    page.wait_for_function('window.FuruyoniGuideDecks && window.FuruyoniArchive')
    # Compare every decoded card against the attributed source, including all three branches.
    totals = page.evaluate(r"""() => {
      const G=FuruyoniGuideDecks, rows=[...G.records,...G.articles,...G.wiki];
      let codes=0,groups=0;
      for(const r of rows)for(const [code,adapted] of [[r.version==='res1'?FuruyoniArchive.code(r):r.shareCode,false],[r.adaptedShareCode,true]]){
        if(!code){if(!adapted)throw Error('Missing original '+r.id);continue;}
        const d=SakuraDecks.decode(FURUYONI,code),s=FURUYONI.seasons.find(s=>s.id===d.season);
        if(JSON.stringify([...d.forms].sort())!==JSON.stringify([...r.forms].sort()))throw Error('Forms '+r.id);
        const actual=Object.values(d.decks).map(keys=>keys.map(k=>{const [f,id]=JSON.parse(k),c=s.forms.find(x=>x.id===f).cards.find(c=>c.id===id);return [f,adapted?id:c.poolSlot,c.kind].join('|');}).sort().join('\n')).sort();
        const expected=(r.branches||[r]).map(b=>b.cards.map(c=>[c.formId,adapted?c.adaptedCardId:c.slot,c.kind].join('|')).sort().join('\n')).sort();
        if(JSON.stringify(actual)!==JSON.stringify(expected))throw Error('Cards '+r.id+' adapted='+adapted);
        codes++;groups+=actual.length;
      }
      return {records:rows.length,codes,groups};
    }""")
    print('All-code card comparison:', totals)
    cases = [('source-1', 'na-s10-2', 1440), ('akasaki-20260524', 're-s1-2', 390)]
    for record_id, season, width in cases:
        record = page.evaluate("id => {const g=FuruyoniGuideDecks;return [...g.records,...g.articles].find(r=>r.id===id)}", record_id)
        form_id = '10_kururu_a2' if record_id == 'source-1' else '11_thallya_a1'
        route = URL + '#/' + season + '/guides/' + form_id + '/record-' + record_id
        variants = [False, True] if record.get('adaptedShareCode') else [False]
        for adapted in variants:
            page.set_viewport_size({'width': width, 'height': 900})
            page.goto(route)
            root = page.locator('[data-guide-record="' + record_id + '"]').first
            root.locator(':scope > .guide-deck-preview').wait_for()
            assert record['author'] in root.inner_text()
            assert root.locator('a[href="' + record['sourceUrl'] + '"]').count()
            assert root.locator('.guide-deck-notes p').count(), record_id
            notes = page.evaluate('r => window.FuruyoniDeckNotes?.[r.id] || r.authorExcerpt', record)
            assert ''.join(root.locator('.guide-deck-notes p').all_text_contents()) == ''.join(notes.splitlines())
            if adapted:
                area = root.locator('.guide-adapted')
                area.evaluate('e => e.open=true')
            else:
                area = root
            preview = area.locator(':scope > .guide-deck-preview').first
            preview.scroll_into_view_if_needed()
            canvas = preview.locator('canvas')
            canvas.wait_for()
            assert canvas.evaluate('c => c.width') >= 1900
            preview.locator('button').click()
            hd = page.locator('.large-deck-image canvas')
            hd.wait_for()
            dimensions = hd.evaluate('c => [c.width,c.height]')
            assert dimensions == ([5700, 2760] if width == 1440 else [3230, 4899]), dimensions
            for label in ['适应宽度', '放大', '原尺寸']:
                button = page.locator('.guide-zoom-tools').get_by_role('button', name=label, exact=True)
                button.click()
                assert button.get_attribute('aria-pressed') == 'true'
            page.locator('#viewer .close').click()
            code = preview.get_attribute('data-guide-code')
            actions = area.locator(':scope > .guide-deck-actions').first
            actions.locator('[data-copy-guide]').click()
            page.wait_for_function('code => navigator.clipboard.readText().then(text => text===code)', arg=code)
            decoded = page.evaluate('code => SakuraDecks.decode(FURUYONI,code)', code)
            actions.locator('[data-import-guide]').click()
            page.wait_for_url('**/#/' + decoded['season'] + '/decks**')
            assert page.locator('#season').input_value() == decoded['season']
            assert page.locator('[data-form][aria-pressed="true"]').count() == len(decoded['forms'])
            assert '通常牌 7/7' in page.locator('#deck-counts').inner_text()
            assert '王牌 3/3' in page.locator('#deck-counts').inner_text()
            assert all(len(cards) == 10 for cards in decoded['decks'].values())
            for pair in page.locator('[data-pair]').all():
                pair.click()
                assert '通常牌 7/7' in page.locator('#deck-counts').inner_text()
                assert '王牌 3/3' in page.locator('#deck-counts').inner_text()
            page.locator('[data-act="share"]').click()
            assert page.locator('#code').input_value() == code
            print('PASS:', record_id, 'adapted' if adapted else 'original', dimensions, decoded['season'])
    assert not errors, errors
    browser.close()
