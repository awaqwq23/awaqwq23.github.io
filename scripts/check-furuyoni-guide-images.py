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
    coverage = page.evaluate("""() => {
      const g=FuruyoniGuideDecks, records=[...g.records,...g.articles,...g.wiki];
      const ids=new Set(FURUYONI.seasons.flatMap(s=>s.forms.flatMap(f=>f.cards.map(c=>c.id))));
      const seen=new Set();let count=0;
      for(const source of [FuruyoniJapaneseVoices,FuruyoniChineseVoices,g.reviews]){
        if(!Object.keys(source).length)throw Error('Empty reviews');
        for(const [id,entries] of Object.entries(source)){
          if(!ids.has(id))throw Error('Unknown face '+id);
          seen.add(id);
          for(const e of entries){
            if(!e.author||!e.edition||!e.title||!e.text||!e.url.startsWith('https://'))throw Error('Missing source '+id);
            if(e.build){
              const r=records.find(r=>e.build.endsWith('/record-'+r.id));
              if(!r||r.author!==e.author)throw Error('Wrong author or missing deck '+id);
              const code=r.version==='res1'?FuruyoniArchive.code(r):r.shareCode;
              const keys=Object.values(SakuraDecks.decode(FURUYONI,code).decks).flat();
              if(!keys.some(k=>JSON.parse(k)[1]===id))throw Error('Not in attributed deck '+id);
            }
            count++;
          }
        }
      }
      for(const [rid,roles] of Object.entries(FuruyoniDeckRoles)){
        const r=records.find(row=>row.id===rid);
        const names=new Set((r.branches||[r]).flatMap(b=>b.cards.map(c=>c.name)));
        for(const name of Object.keys(roles))if(!names.has(name))throw Error('Unmatched commentary '+rid+name);
      }
      return {count,faces:seen.size};
    }""")
    print('Attributed reviews:', coverage)
    page.set_viewport_size({'width': 390, 'height': 844})
    page.goto(URL+'#/re-s1-2/cards/01_yurina_a2')
    page.get_by_role('button', name='阿吽', exact=True).click()
    sections = page.locator('#viewer .detail-reviews > .source-review')
    authors = sections.locator('small b').all_text_contents()
    assert 'マリア' in authors and 'Zico' in authors and '云端栗子' in authors
    assert authors.count('マリア') == 1
    sections.filter(has_text='Zico').get_by_text('查看高清构筑和卡组码').click()
    page.locator('#guide-record-zico-20260915[open] .deck-image-zoom').first.wait_for()
    cases = [
        ('source-1', 'na-s10-2', 1440, '10_kururu_a2'),
        ('akasaki-20260524', 're-s1-2', 390, '11_thallya_a1'),
        ('jp-kohaku-yurina-megumi-fruit', 'na-s10-2', 1440, '19_megumi_o'),
        ('jp-book-pole-proof', 're-s1-2', 390, '07_shinra_o'),
        ('zico-20260915', 're-s1-2', 390, '01_yurina_a2'),
        ('zico-20260525', 're-s1-2', 1440, '02_saine_o'),
    ]
    for record_id, season, width, form_id in cases:
        record = page.evaluate("id => {const g=FuruyoniGuideDecks;return [...g.records,...g.articles,...g.wiki].find(r=>r.id===id)}", record_id)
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
            assert dimensions == ([5700, 2760] if len(record["forms"]) == 2 else [3230, 4899]), dimensions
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
