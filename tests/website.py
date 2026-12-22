"""Run after npm run build with Playwright installed. Uses an isolated browser and local dist."""
import base64, os
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

base = 'https://bitelens.test'
root = Path('dist').resolve()
meals = {}
errors = []
links = set()

def serve(route):
    req = route.request
    path = urlparse(req.url).path
    if path.startswith('/api/v1/'):
        if path.endswith('auth/me'):
            return route.fulfill(status=401)
        if path.endswith('auth/login'):
            return route.fulfill(json={'user':{'id':'test','email':'test@example.org'}})
        if 'tracker' in path:
            return route.fulfill(json={'records':{},'energy':{}})
        if req.method=='PUT':
            meals[path]=dict(req.post_data_json,id=path.split('/')[-1])
            return route.fulfill(json=meals[path])
        if req.method=='DELETE':
            del meals[path]
            return route.fulfill(status=204)
        return route.fulfill(json=list(meals.values()))
    f = root / (path.strip('/') or 'index')
    if not f.suffix:
        f=f.with_suffix('.html')
    if root not in f.resolve().parents or not f.is_file():
        errors.append('Missing '+path)
        return route.fulfill(status=404)
    return route.fulfill(path=f)

with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
    t=b.new_page(viewport={'width':375,'height':812},service_workers='block', reduced_motion='reduce')
    t.set_default_timeout(3500)
    t.route(base+'/**',serve)
    t.on('pageerror',lambda e:errors.append(t.url+' '+str(e)))
    t.on('dialog',lambda d:d.accept())
    def go(path):
        t.goto(base+'/'+path,wait_until='domcontentloaded')
    def click(sel):
        t.locator(sel).first.click()
    for page in sorted(root.glob('*.html')):
        go(page.stem if page.stem!='index' else '')
        click('#mobile-tab-menu-btn')
        assert t.locator('#mobile-drawer.open').count()
        t.keyboard.press('Escape')
        assert not t.locator('#mobile-drawer.open').count()
        links.update(t.eval_on_selector_all('a[href]',"els=>els.map(e=>e.href)"))
        for width in (320,375,1024,1280):
            t.set_viewport_size({'width':width,'height':812})
            t.wait_for_timeout(80)
            if t.evaluate('document.documentElement.scrollWidth')>width+1:
                errors.append(f'Overflow {page} at {width}')
        print(page.name,errors,flush=True)
        t.set_viewport_size({'width':375,'height':812})
    for url in links:
        if not url.startswith(base):continue
        u=urlparse(url)
        f=root/(u.path.strip('/') or 'index')
        if not f.suffix:f=f.with_suffix('.html')
        if not f.exists() or (u.fragment and 'id="'+u.fragment+'"' not in f.read_text(encoding='utf8')):
            errors.append(url)
    go('health-calculator')
    t.fill('#bmi-weight','70')
    t.fill('#bmi-height-cm','175')
    print('BMI',t.inner_text('#bmi-value'))
    assert '22.9' in t.inner_text('#bmi-value') or '22.86' in t.inner_text('#bmi-value')
    click('#tab-btn-calorie')
    for k,v in [('age','25'),('weight','70'),('height-cm','175')]:t.fill('#cal-'+k,v)
    for i in range(5):
        t.select_option('#cal-activity',index=i)
        assert t.is_visible('#cal-result') and t.inner_text('#tdee-value').isdigit(),errors
    t.fill('#cal-age','16')
    assert t.is_visible('#cal-pediatric-banner') and not t.is_visible('#cal-result')
    go('dashboard#journal')
    click('.journal-item-chk')
    assert '380' in t.inner_text('#journal-cal-text')
    go('scan')
    click('#mode-upload-btn')
    label=t.evaluate('''() => {
        const c=document.createElement('canvas')
        c.width=950;c.height=220
        const ctx=c.getContext('2d')
        ctx.fillStyle='white';ctx.fillRect(0,0,950,220)
        ctx.fillStyle='black';ctx.font='52px Arial'
        ctx.fillText('Ingredients: Sugar, Salt, INS 330',30,110)
        return c.toDataURL().split(',')[1]
    }''')
    t.set_input_files('#label-file-input',dict(name='label.png',mimeType='image/png',buffer=base64.b64decode(label)))
    t.wait_for_selector('.ocr-bounding-box',timeout=25000)
    assert t.inner_text('#dossier-tier-badge') == 'Not enough data'
    assert not t.is_visible('#dossier-score-val')
    assert 'INS 330' in t.inner_text('#dossier-additives-section')
    click('.ocr-bounding-box')
    assert t.is_visible('#ocr-popover-tooltip')
    click('#mode-lab-btn')
    click('.lab-step-trigger:nth-child(2)')
    for item in t.locator('[data-scan-preset]').all():
        item.click()
        assert 'calories=' in t.get_attribute('#log-meal','href'),item.inner_text()
    click('#mode-barcode-btn')
    t.fill('#manual-barcode-input','8901491101837')
    click('#manual-barcode-decode-btn')
    t.wait_for_selector('#scan-dossier-card',state='visible')
    print(t.inner_text('#dossier-prod-name'),errors)
    assert 'INS 330' in t.inner_text('#dossier-additives-section')
    assert 'undefined' not in t.inner_text('#dossier-additives-section')
    click('#remember-scan')
    click('#log-meal')
    t.fill('[name=email]','test@example.org')
    t.fill('[name=password]','mock-password')
    click('[value=login]')
    t.wait_for_selector('#book')
    assert t.input_value('[name=calories]')=='558'
    t.fill('[name=fibre]','2')
    click('#save')
    click('#items button')
    assert t.input_value('[name=fibre]')=='2'
    t.locator('#items button').last.click()
    t.wait_for_selector('#items article',state='detached')
    go('dashboard')
    assert 'Kurkure' in t.inner_text('#scan-history-tbody')
    click('#clear-history-btn')
    t.reload()
    assert '0 Scans' in t.inner_text('#stat-total-scans')
    go('compare')
    assert t.locator('[data-compare-id]').count()>1
    for item in t.locator('[data-compare-id]').all():
        item.click()
        assert 'undefined' not in t.inner_text('body')
    go('additives')
    t.fill('#ins-search-input','330')
    click('[data-lang=gu]')
    assert '330' in t.inner_text('body')
    go('learn')
    click('[data-step="2"]')
    click('[data-step="3"]')
    assert 'unverified sample nutrition' in t.inner_text('#step-viewport')
    go('')
    with t.expect_download():
        click('#generate-whatsapp-card-btn')
    assert not errors, errors
    print('PASS',len(links),'links')
