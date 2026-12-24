"""Usage: python scripts/check-furuyoni-general-manual.py SITE_URL"""
import os
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    installed = Path('C:/Program Files/Google/Chrome/Application/chrome.exe')
    browser = p.chromium.launch(executable_path=os.getenv('CHROME_PATH') or (str(installed) if installed.exists() else None))
    page = browser.new_page(viewport={'width': 390, 'height': 844})
    errors = []
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    base = sys.argv[1].rstrip('/')
    page.goto(base + '/#/na-s10-2/guides')
    page.get_by_role('link', name='阅读官方通用说明书').click()
    page.wait_for_selector('[data-guide-form="basic"]')
    assert page.locator('h1').inner_text() == '基础攻略'
    assert '新幕官方纸质规则书' in page.locator('#guide-printed').inner_text()
    assert page.locator('#guide-printed nav a').count() == 7
    assert all('#page=' in a.get_attribute('href') for a in page.locator('#guide-printed nav a').all())
    assert page.locator('.general-manual figure img').evaluate_all('imgs=>imgs.every(i=>Number(i.getAttribute("width"))>0&&Number(i.getAttribute("height"))>0)'), 'image space must be reserved before loading'
    sections = page.evaluate('FuruyoniGeneralManual.sections.map(s=>({id:s.id,title:s.title}))')
    assert sections
    for section in sections:
        page.goto(base + '/#/na-s10-2/guides/basic/' + section['id'])
        target = page.locator('#guide-' + section['id'])
        assert target.count() == 1
        assert target.locator('h2').inner_text() == section['title']
        assert abs(target.bounding_box()['y']) < 150 or page.evaluate('innerHeight+scrollY>=document.documentElement.scrollHeight-5')
    page.locator('#guide-printed details summary').click()
    images = page.locator('.general-manual figure img')
    assert images.count() > 0
    for img in images.all():
        img.scroll_into_view_if_needed()
        img.evaluate("img=>img.decode()")
        assert img.evaluate('img=>img.naturalWidth>0')
        assert img.locator('..').get_attribute('href') == img.get_attribute('src')
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'mobile horizontal overflow'
    page.set_viewport_size({'width': 1440, 'height': 1000})
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'desktop horizontal overflow'
    page.goto(base + '/#/re-s1-2/guides/basic')
    assert page.locator('[data-guide-form="basic"]').count() == 1
    assert '新幕' in page.locator('.general-manual').inner_text()
    assert '再演官方纸质规则书' in page.locator('#guide-printed').inner_text()
    assert page.locator('#guide-printed a').first.get_attribute('href').startswith('https://furuyoni.sekiseiro.com/re/rules/dl/saien_rulebook.pdf#page=')
    page.get_by_role('link', name='‹ 攻略目录').click()
    assert page.locator('#guide-basic').count() == 1
    assert not errors, errors
    browser.close()
    print('PASS: basic manual directory, deep links, images, mobile and desktop layout')
