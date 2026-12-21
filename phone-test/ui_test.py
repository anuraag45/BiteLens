from pathlib import Path
from playwright.sync_api import sync_playwright
import json
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=__import__("os").getenv("CHROMIUM_PATH"),args=['--no-sandbox','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream'])
 t=b.new_page(viewport={'width':360,'height':800})
 t.set_default_timeout(2500)
 errors=[]
 t.on('pageerror',lambda x:errors.append(str(x)))
 t.on('dialog',lambda d:(errors.append('popup'),d.dismiss()))
 base='https://bitelens-phone-test.vercel.app'
 meals=[]
 offline=[]
 scans=['nonfood','blur','ok','ok']
 def route(r):
  req=r.request
  path=req.url.split('.app/')[1]
  if path.startswith('phone/'):return r.fulfill(path='phone-test/client/assets/'+path[6:])
  if path.startswith('product/'):
   return r.fulfill(status=503 if path.endswith('003') else 404,json={})
  if path.endswith('auth/register'):return r.fulfill(status=409,json={})
  if path.endswith('auth/login'):return r.fulfill(json={'token':'test','user':{'id':'demo','email':'demo@example.org'}})
  if 'tracker?' in path:return r.fulfill(json={'records':{},'energy':{}})
  if path.endswith('/photo'):
   assert req.post_data_json['image'].startswith('/9j/')
   status=scans.pop(0)
   dish=dict(name='Rice',method='Steamed',confidence='low',uncertainty='Check the oil',grams=100,pieceGrams=0,parts=[dict(food='Rice cooked',grams=100)])
   return r.fulfill(json=dict(status=status,dishes=[dish] if status=='ok' else []))
  if req.method=='PUT' and offline:return r.abort()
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
 tap('Sign in');has('Your meals');tap('Barcode');tap('Open camera');has('Camera access is off')
 fill('Barcode digits','000');tap('Find product');has('Use 8, 12')
 fill('Barcode digits','8901491101839');tap('Find product');has('check digit')
 fill('Barcode digits','3017620422003');tap('Find product');has('database is unreachable')
 fill('Barcode digits','4006381333931');tap('Find product');has('No listing')
 tap('Enter label manually');tap('Save meal');has('Enter a food name')
 fill('Food','My snack');tap('Save meal');has('Enter the energy')
 fill('Energy (kcal)','155');tap('Save meal');has('Meal saved')
 tap('Diary');tap('Barcode');fill('Barcode digits','4006381333931');tap('Find product');has('Saved label on this phone')
 assert t.get_by_label('Food',exact=True).input_value()=='My snack'
 tap('Diary');tap('Barcode');fill('Barcode digits','8901491101837');tap('Find product');has('Built-in example')
 tap('Add');tap('Build recipe');tap('Save recipe');has('Enter a recipe name')
 tap('More');tap('Save targets');has('Enter an energy target')
 tap('Trends');fill('Steps','-3');tap('Save check-in');has('Enter a whole step count')
 tap('Diary');tap('Remove');tap('Keep');has('My snack')
 tap('Scan Meal')
 tap('Open camera')
 t.locator("video").evaluate("v=>v.videoWidth || new Promise(ok=>v.onloadedmetadata=()=>ok(true))")
 tap('Capture meal');has('Retake')
 tap('Retake');has('Capture meal')
 def upload():
  import base64
  data=t.evaluate("()=>{const c=document.createElement('canvas');c.width=c.height=360;return c.toDataURL('image/jpeg').split(',')[1]}")
  t.locator('input[type=file]').set_input_files(dict(name='test.jpg',mimeType='image/jpeg',buffer=base64.b64decode(data)))
  tap('Analyse meal')
 upload();has('No meal detected')
 tap('Analyse meal');has('Too blurry')
 tap('Analyse meal');has('Review your plate')
 assert t.get_by_text('Save to diary',exact=True).is_disabled()
 tap('I checked this low-confidence dish')
 t.get_by_label('Portion unit').select_option('katori')
 fill('Quantity','2');has('390 kcal')
 tap('Ingredients & cooking');fill('Cooking method','Boiled')
 tap('+ Ingredient');t.get_by_label('Ingredient grams').last.fill('5');has('174 kcal')
 offline.append(True)
 tap('Save to diary');has('Saved on this phone')
 offline.clear();tap('Sync now');has('Synced with your account')
 assert len(meals)==2 and meals[-1]['calories']==174.2 and meals[-1]['fibre']==0.4
 tap('Scan Meal');upload();has('Use saved recipe')
 t.get_by_text('Use saved recipe',exact=False).click();has('174 kcal')
 assert not errors,errors
 print('PASS')
