"""Run on a disposable database only. Creates accounts and test data."""
import concurrent.futures
import json
import os
import urllib.request
import urllib.error
import uuid

base = os.getenv('TEST_API', 'http://127.0.0.1:8080') + '/api/v1/'
client = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def request(path, account=None, method='GET', data=None, status=200):
    headers = {'Content-Type': 'application/json'}
    if account:
        headers.update({'Authorization': 'Bearer '+account['token'],
                        'X-Diary-Owner': account['user']['id']})
    req = urllib.request.Request(base+path, json.dumps(data).encode() if data else None,
                                 headers, method=method)
    try:
        res = client.open(req, timeout=10)
    except urllib.error.HTTPError as e:
        res = e
    assert res.status == status, (path, res.status, status)
    return json.loads(res.read() or b'null') if status < 400 else None


def register():
    return request('auth/register', None, 'POST',
                   dict(email=f'{uuid.uuid4()}@example.org', password=uuid.uuid4().hex), 201)


a, b = register(), register()
day = '2026-12-21'
item = 'diary/'+str(uuid.uuid4())
meal = dict(day=day, name='Rice', grams=50, baseGrams=100, calories=130, slot='Lunch')
with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
    list(pool.map(lambda _: request(item, a, 'PUT', meal), range(32)))
assert len(request('diary?day='+day, a)) == 1
assert request('diary?day='+day, b) == []
request(item, b, 'DELETE', status=404)
request('tracker/goals', a, 'PUT', dict(calories=2000, protein=90))
request('tracker/'+day, a, 'PUT', dict(weight=76.5, water=500, steps=2020))
recipe = str(uuid.uuid4())
request('tracker/'+recipe, a, 'PUT', {'name': 'Rice', 'yield': 100, 'parts': [meal]})
request('tracker/goals', a, 'PUT', dict(calories=-3), 400)
stats = request('tracker?end='+day, a)
assert stats['energy'][day] == 65 and stats['records'][day]['steps'] == 2020
assert stats['records'][recipe]['parts'][0]['name'] == 'Rice'
assert request('tracker?end='+day, b) == dict(energy={}, records={})
request('tracker/'+recipe, a, 'DELETE', status=204)
request('auth/logout', a, 'POST')
request('diary?day='+day, a, status=401)
print('Concurrent retries, totals, recipes, isolation, validation and revocation passed')
