from pathlib import Path
from playwright.sync_api import sync_playwright
import json
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=__import__("os").getenv("CHROMIUM_PATH"),args=['--no-sandbox'])
 t=b.new_page(viewport={'width':360,'height':800})
 t.set_default_timeout(2500)
 errors=[]
 t.on('pageerror',lambda x:errors.append(str(x)))
 t.on('dialog',lambda d:(errors.append('popup'),d.dismiss()))
 base='https://bitelens-phone-test.vercel.app'
 meals=[]
 def route(r):
  req=r.request
  path=req.url.split('.app/')[1]
  if path.startswith('phone/'):return r.fulfill(path='phone-test/client/assets/'+path[6:])
  if path.startswith('product/'):
   return r.fulfill(status=503 if path.endswith('003') else 404,json={})
  if path.endswith('auth/register'):return r.fulfill(status=409,json={})
  if path.endswith('auth/login'):return r.fulfill(json={'token':'test','user':{'id':'demo','email':'demo@example.org'}})
  if 'tracker?' in path:return r.fulfill(json={'records':{},'energy':{}})
  if req.method=='PUT':meals.append(req.post_data_json);return r.fulfill(json=meals[-1])
  return r.fulfill(json=meals)
 t.route(base+'/**',route)
 t.add_init_script("window.BiteScanner={start:()=>window.dispatchEvent(new CustomEvent('biteScan',{detail:'denied'}))};window.BiteStore={read:k=>localStorage.getItem(k),save:(k,v)=>{localStorage.setItem(k,v);return true},remove:k=>localStorage.removeItem(k)}")
 t.goto(base+'/phone/index.html')
 def tap(x):t.get_by_text(x,exact=True).first.click()
 def has(x):
  t.get_by_text(x,exact=False).first.wait_for()
  print(x,flush=True)
 def fill(k,v):t.get_by_label(k,exact=True).fill(v)
 tap('Create account');has('Enter an email address')
 fill('Email','test@example.org');fill('Password','foo');tap('Create account');has('Use at least 12 characters for your new')
 fill('Password','12345678901234');tap('Create account');has('already uses')
 tap('Sign in');has('Your meals');tap('Scan');tap('Open camera');has('Camera access is off')
 fill('Barcode digits','000');tap('Find product');has('Use 8, 12')
 fill('Barcode digits','8901491101839');tap('Find product');has('check digit')
 fill('Barcode digits','3017620422003');tap('Find product');has('database is unreachable')
 fill('Barcode digits','4006381333931');tap('Find product');has('No listing')
 tap('Enter label manually');tap('Save meal');has('Enter a food name')
 fill('Food','My snack');tap('Save meal');has('Enter the energy')
 fill('Energy (kcal)','155');tap('Save meal');has('Meal saved')
 tap('Scan');fill('Barcode digits','4006381333931');tap('Find product');has('Saved label on this phone')
 assert t.get_by_label('Food',exact=True).input_value()=='My snack'
 tap('Scan');fill('Barcode digits','8901491101837');tap('Find product');has('Built-in example')
 tap('Add');tap('Build recipe');tap('Save recipe');has('Enter a recipe name')
 tap('More');tap('Save targets');has('Enter an energy target')
 tap('Trends');fill('Steps','-3');tap('Save check-in');has('Enter a whole step count')
 tap('Diary');tap('Remove');tap('Keep');has('My snack')
 assert not errors,errors
 print('PASS')
