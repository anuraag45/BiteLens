"""Run against an isolated local API and Vite server with Python Playwright."""
import os
import uuid
from playwright.sync_api import sync_playwright, expect


def register(page):
    page.fill('[name=email]', f'{uuid.uuid4()}@example.org')
    page.fill('[name=password]', 'Local test password 123')
    page.click('[value=register]')
    expect(page.locator('#totals strong').first).to_be_visible()


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
    page = browser.new_page(viewport={'width': 390, 'height': 844})
    page.goto('http://127.0.0.1:5173/scan.html')
    page.set_default_timeout(4000)
    page.click('#mode-barcode-btn')
    page.fill('#manual-barcode-input', '8901491101837')
    page.click('#manual-barcode-decode-btn')
    page.click('#log-meal[href*="#"]')
    register(page)
    expect(page.locator('[name=calories]')).to_have_value('558')
    page.fill('[name=grams]', '50')
    page.click('#save')
    page.get_by_role('button', name='Edit', exact=True).click()
    page.fill('[name=grams]', '25')
    page.click('#save')
    expect(page.locator('#items')).to_contain_text('139.5 kcal')
    assert page.evaluate('document.documentElement.scrollWidth') <= 390
    page.click('#recent button')
    page.click('#save')
    expect(page.locator('#items article')).to_have_count(2)
    page.click('#logout')
    register(page)
    expect(page.locator('#items')).to_contain_text('No meals logged')
    expect(page.locator('#recent button')).to_have_count(0)
    browser.close()
