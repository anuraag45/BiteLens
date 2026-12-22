import { projectQuota } from '../lib/quota.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { BlobPreconditionFailedError } from '@vercel/blob';
import { createHandler } from '../api/diary.js';
import { sanitize, reserve } from '../lib/photo.js';
import { validate, provider, recognize } from '../lib/vision.js';
import { combine } from '../lib/nutrition.js';

const image = (
  await sharp({ create: { width: 320, height: 320, channels: 3, background: 'white' } })
    .withMetadata()
    .jpeg()
    .toBuffer()
).toString('base64');
const dish = (name, parts) => ({
  name,
  method: 'cooked',
  confidence: 'medium',
  uncertainty: 'Oil uncertain',
  pieceGrams: 0,
  parts: Object.entries(parts).map(([food, grams]) => ({ food, grams })),
});
const plate = {
  status: 'ok',
  dishes: [
    dish('Dal rice', { 'Rice cooked': 100, 'Lentils cooked': 100, Oil: 5 }),
    dish('Roti', { Roti: 35 }),
  ],
};
test('mixed thali uses ingredient weights and portion scaling', () => {
  const { dishes } = validate(plate);
  assert.equal(combine(dishes).calories, 394.15);
  assert.equal(combine(dishes).fibre, 10.02);
  dishes[0].grams *= 2;
  assert.equal(combine(dishes).calories, 684.35);
});
test('Indian recipe inputs and invalid provider output', () => {
  for (const [name, parts] of Object.entries({
    Dhokla: { Besan: 40, Water: 60 },
    Idli: { 'Rice flour': 30, 'Urad dry': 10, Water: 60 },
    Rajma: { 'Rajma cooked': 90, Ghee: 10 },
  }))
    assert.ok(validate({ status: 'ok', dishes: [dish(name, parts)] }).dishes[0].nutrients.fibre > 0);
  for (const status of ['nonfood', 'blur', 'unsupported']) {
    assert.deepEqual(validate({ status, dishes: [] }), { status, dishes: [] });
    assert.throws(() => validate({ ...plate, status }));
  }
  for (const parts of [{ Unknown: 100 }, { Oil: -1 }, { Oil: 5000 }, {}])
    assert.throws(() => validate({ status: 'ok', dishes: [dish('invalid', parts)] }));
});
test('rejects malformed data and strips metadata', async () => {
  await assert.rejects(sanitize('bad'));
  await assert.rejects(sanitize('/9j/AAAA'));
  const meta = await sharp(Buffer.from(await sanitize(image), 'base64')).metadata();
  assert.equal(meta.exif, undefined);
  assert.equal(meta.icc, undefined);
});
test('rolling daily limit expires', () => {
  const a = {};
  for (let i = 0; i < 12; i++) assert.ok(reserve(a, i * 60001));
  assert.equal(reserve(a, 800000), false);
  assert.ok(reserve(a, 86400001));
});
process.env.GEMINI_API_KEY = 'test';
test('Gemini rejects incomplete responses and bounds retries', async () => {
  {
    const p = provider();
    let calls = 0;
    const raw = JSON.stringify(plate);
    const body = { candidates: [{ finishReason: 'STOP', content: { parts: [{ text: raw }] } }] };
    assert.equal((await recognize(image, p, async () => Response.json(body))).dishes.length, 2);
    await assert.rejects(recognize(image, p, async () => Response.json({})));
    await assert.rejects(
      recognize(image, p, async () => {
        calls++;
        return new Response(null, { status: 503 });
      }),
    );
    assert.equal(calls, 2);
  }
});
test('authentication, account isolation, concurrent quotas and idempotent offline replay', async () => {
  const db = new Map();
  let calls = 0;
  const handler = createHandler(
    {
      async get(key) {
        const item = db.get(key);
        return item && { stream: item.body, blob: { etag: item.etag } };
      },
      async put(key, body, options) {
        if (db.get(key)?.etag !== options.ifMatch) throw new BlobPreconditionFailedError();
        db.set(key, { body, etag: crypto.randomUUID() });
      },
    },
    async () => {
      calls++;
      return validate(plate);
    },
  );
  async function request(route, s, body = {}, method = 'POST') {
    const res = {
      setHeader() {},
      status(n) {
        this.code = n;
        return this;
      },
      json(data) {
        return { code: this.code, data };
      },
    };
    return handler(
      {
        method,
        query: { route, day: '2026-01-02' },
        headers: { authorization: 'Bearer ' + s?.token, 'x-diary-owner': s?.user.id },
        body,
      },
      res,
    );
  }
  const register = async (email) =>
    (await request('auth/register', null, { email, password: 'a long test phrase' })).data;
  const a = await register('a@example.org'),
    b = await register('b@example.org');
  const scan = (s) => request('photo', s, { image });
  assert.equal((await scan(null)).code, 401);
  assert.equal((await scan({ ...a, user: b.user })).code, 409);
  assert.equal((await request('photo', a, { image: 'bad' })).code, 422);
  const attempts = await Promise.all([scan(a), scan(a), scan(a)]);
  assert.deepEqual(
    attempts.map((x) => x.code),
    [200, 200, 200],
  );
  assert.equal((await scan(a)).code, 429);
  assert.equal((await scan(b)).code, 200);
  assert.equal(calls, 4);
  const meal = {
    name: 'Thali',
    source: 'photo',
    day: '2026-01-02',
    slot: 'Lunch',
    grams: 240,
    baseGrams: 240,
    ...combine(validate(plate).dishes),
  };
  const path = 'diary/' + crypto.randomUUID();
  const save = () => request(path, a, meal, 'PUT');
  await Promise.all([save(), save()]);
  await request(path, a, { ...meal, name: 'Edited', source: undefined }, 'PUT');
  await save();
  const list = async (s) => (await request('diary', s, {}, 'GET')).data;
  assert.deepEqual(
    (await list(a)).map((m) => m.name),
    ['Edited'],
  );
  assert.deepEqual(await list(b), []);
  assert.ok(!JSON.stringify([...db.values()]).includes(image));
});

test('429 respects retry delay and never retries or falls through', async () => {
  let calls = 0;
  await assert.rejects(
    recognize(image, provider(), async () => {
      calls++;
      return Response.json({ error: { details: [{ retryDelay: '43s' }] } }, { status: 429 });
    }),
    (e) => e.status === 429 && e.retryAfter === 43 && e.upstream,
  );
  assert.equal(calls, 1);
});
test('separate workers share project windows and provider cooldown', async () => {
  let entry;
  const db = {
    get: async () => entry,
    put: async (_, stream, opts) => {
      if (entry?.blob.etag !== opts.ifMatch) throw new BlobPreconditionFailedError();
      entry = { stream, blob: { etag: crypto.randomUUID() } };
    },
  };
  const reserveAt = (now, block = 0) => projectQuota(db, 'test', block, now);
  await Promise.all([reserveAt(0), reserveAt(0), reserveAt(0)]);
  await reserveAt(0);
  await reserveAt(0);
  await assert.rejects(reserveAt(1000), (e) => e.retryAfter === 59);
  await reserveAt(60000, 120);
  await assert.rejects(reserveAt(61000), (e) => e.retryAfter === 119);
  for (let i = 0; i < 15; i++) await reserveAt(180000 + i * 61000);
  await assert.rejects(reserveAt(1200000), (e) => e.status === 429);
  await reserveAt(86400001);
});
test('unsplit thali produces no nutrition', () => {
  const plate = validate({ status: 'ok', dishes: [dish('Gujarati Thali Spread', { Roti: 100 })] });
  assert.deepEqual(plate, { status: 'unsupported', dishes: [] });
});

function createMockEnv(analyzeFn = async () => validate(plate)) {
  const db = new Map();
  let getHook = null;
  let delHook = null;
  let putHook = null;
  const storage = {
    async get(key) {
      if (getHook) await getHook(key);
      const item = db.get(key);
      return item && { stream: item.body, blob: { etag: item.etag } };
    },
    async put(key, body, options) {
      if (putHook) await putHook(key, options);
      if (options?.ifMatch !== undefined) {
        if (db.get(key)?.etag !== options.ifMatch) throw new BlobPreconditionFailedError();
      } else if (options?.allowOverwrite === false && db.has(key)) {
        throw new BlobPreconditionFailedError();
      }
      db.set(key, { body, etag: crypto.randomUUID() });
    },
    async del(key, options) {
      if (delHook) await delHook(key, options);
      const current = db.get(key);
      if (!current || options?.ifMatch !== current.etag) throw new BlobPreconditionFailedError();
      db.delete(key);
    },
  };
  const handler = createHandler(storage, analyzeFn);
  async function request(route, s, body = {}, method = 'POST', extraHeaders = {}) {
    const headersOut = {};
    const res = {
      setHeader(k, v) {
        headersOut[k.toLowerCase()] = v;
      },
      status(n) {
        this.code = n;
        return this;
      },
      json(data) {
        return { code: this.code, data, headers: headersOut };
      },
      end() {
        return { code: this.code, data: undefined, headers: headersOut };
      },
    };
    const headers = {
      ...(s ? { authorization: 'Bearer ' + s.token, 'x-diary-owner': s.user.id } : {}),
      ...extraHeaders,
    };
    return handler({ method, query: { route, day: '2026-01-02' }, headers, body }, res);
  }
  return {
    db,
    request,
    setHooks({ get, put, del }) {
      getHook = get || null;
      putHook = put || null;
      delHook = del || null;
    },
  };
}

function deferred() {
  let resolve;
  const promise = new Promise((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

test('account export enforces auth, omits secrets, and sets download headers', async () => {
  const { db, request } = createMockEnv();
  const pw = 'a long test phrase';
  const a = (await request('auth/register', null, { email: 'exp@example.org', password: pw })).data;
  const b = (await request('auth/register', null, { email: 'other@example.org', password: pw })).data;
  const mealId = crypto.randomUUID();
  const meal = {
    name: 'Oats',
    day: '2026-01-02',
    slot: 'Breakfast',
    grams: 100,
    baseGrams: 100,
    calories: 380,
  };
  assert.equal((await request('diary/' + mealId, a, meal, 'PUT')).code, 200);
  assert.equal((await request('tracker/goals', a, { calories: 2000, protein: 100 }, 'PUT')).code, 200);

  assert.equal((await request('account/export', null, {}, 'GET')).code, 401);
  const wrongOwner = await request('account/export', { ...a, user: b.user }, {}, 'GET');
  assert.equal(wrongOwner.code, 409);
  assert.deepEqual(wrongOwner.data, { error: 'owner_mismatch' });
  assert.equal((await request('account/export', a, {}, 'POST')).code, 405);

  // Expire session and verify 401
  const [key, rec] = [...db.entries()][0];
  const parsed = JSON.parse(rec.body);
  const expired = structuredClone(parsed);
  expired.sessions = expired.sessions.map((s) => ({ ...s, until: Date.now() - 1000 }));
  const keyA = [...db.entries()].find(([, v]) => JSON.parse(v.body).user.id === a.user.id)[0];
  const recA = db.get(keyA);
  db.set(keyA, { ...recA, body: JSON.stringify({ ...JSON.parse(recA.body), sessions: JSON.parse(recA.body).sessions.map((s) => ({ ...s, until: Date.now() - 1000 })) }) });
  assert.equal((await request('account/export', a, {}, 'GET')).code, 401);
  db.set(key, rec);
  db.set(keyA, recA);

  const exported = await request('account/export', a, {}, 'GET');
  assert.equal(exported.code, 200);
  assert.equal(exported.headers['cache-control'], 'private, no-store');
  assert.match(exported.headers['content-disposition'], /attachment; filename="bitelens-diary-export\.json"/);
  assert.deepEqual(exported.data.user, a.user);
  assert.equal(exported.data.meals[mealId].name, 'Oats');
  assert.deepEqual(exported.data.records.goals, { calories: 2000, protein: 100 });
  assert.deepEqual(exported.data.scans, []);
  assert.ok(Date.parse(exported.data.exportedAt) > 0);
  assert.equal('salt' in exported.data, false);
  assert.equal('digest' in exported.data, false);
  assert.equal('sessions' in exported.data, false);
});

test('account deletion validates password, rate limits, invalidates all sessions, and isolates users', async () => {
  const { db, request } = createMockEnv();
  const pw = 'a long test phrase';
  const a1 = (await request('auth/register', null, { email: 'del@example.org', password: pw })).data;
  const a2 = (await request('auth/login', null, { email: 'del@example.org', password: pw })).data;
  const b = (await request('auth/register', null, { email: 'keep@example.org', password: pw })).data;
  assert.equal(db.size, 2);

  assert.equal((await request('account/delete', null, { password: pw })).code, 401);
  assert.equal((await request('account/delete', a1, { password: pw }, 'GET')).code, 405);
  assert.equal((await request('account/delete', { ...a1, user: b.user }, { password: pw })).code, 409);
  assert.equal((await request('account/delete', a1, {})).code, 400);
  assert.equal((await request('account/delete', a1, { password: 'short' })).code, 400);
  const wrongPw = await request('account/delete', a1, { password: 'wrong password phrase' });
  assert.equal(wrongPw.code, 403);
  assert.deepEqual(wrongPw.data, { error: 'invalid_password' });
  assert.equal(db.size, 2);

  // Rate limit on delete (use distinct IP)
  let limited = false;
  for (let i = 0; i < 16; i++) {
    const r = await request('account/delete', a1, { password: 'wrong password phrase' }, 'POST', { 'x-real-ip': '10.0.0.99' });
    if (r.code === 429) limited = true;
  }
  assert.ok(limited);

  const deleted = await request('account/delete', a1, { password: pw }, 'POST', { 'x-real-ip': '10.0.0.1' });
  assert.equal(deleted.code, 204);
  assert.equal(db.size, 1);

  for (const s of [a1, a2]) {
    assert.equal((await request('auth/me', s, {}, 'GET')).code, 401);
    assert.equal((await request('diary', s, {}, 'GET')).code, 401);
    assert.equal((await request('account/export', s, {}, 'GET')).code, 401);
  }
  assert.equal((await request('auth/login', null, { email: 'del@example.org', password: pw }, 'POST', { 'x-real-ip': '10.0.0.2' })).code, 401);
  assert.equal((await request('auth/me', b, {}, 'GET')).code, 200);

  // Same-email re-registration creates a brand-new isolated account
  const fresh = (await request('auth/register', null, { email: 'del@example.org', password: pw }, 'POST', { 'x-real-ip': '10.0.0.3' })).data;
  assert.notEqual(fresh.user.id, a1.user.id);
  assert.equal((await request('auth/me', a1, {}, 'GET')).code, 401);
  assert.equal((await request('diary', fresh, {}, 'GET')).data.length, 0);
});

test('account deletion handles concurrency, conflicts, and storage errors deterministically', async () => {
  const pw = 'a long test phrase';
  const meal = {
    name: 'Dal',
    day: '2026-01-02',
    slot: 'Lunch',
    grams: 150,
    baseGrams: 100,
    calories: 120,
  };

  // 1. Delete wins before concurrent PUT: PUT gets 401 and does not recreate blob
  {
    const { db, request, setHooks } = createMockEnv();
    const s = (await request('auth/register', null, { email: 'c1@example.org', password: pw }, 'POST', { 'x-real-ip': '10.1.0.1' })).data;
    const bothRead = deferred();
    const delDone = deferred();
    let reads = 0;
    setHooks({
      async get() {
        reads++;
        if (reads === 2) bothRead.resolve();
        if (reads <= 2) await bothRead.promise;
      },
      async put() {
        await delDone.promise;
      },
      async del() {
        queueMicrotask(() => delDone.resolve());
      },
    });
    const [putRes, delRes] = await Promise.all([
      request('diary/' + crypto.randomUUID(), s, meal, 'PUT'),
      request('account/delete', s, { password: pw }, 'POST', { 'x-real-ip': '10.1.0.2' }),
    ]);
    assert.equal(delRes.code, 204);
    assert.equal(putRes.code, 401);
    assert.equal(db.size, 0);
  }

  // 2. Concurrent PUT wins first: delete retries on ETag mismatch and deletes cleanly
  {
    const { db, request, setHooks } = createMockEnv();
    const s = (await request('auth/register', null, { email: 'c2@example.org', password: pw }, 'POST', { 'x-real-ip': '10.1.0.3' })).data;
    const bothRead = deferred();
    const putDone = deferred();
    let reads = 0;
    setHooks({
      async get() {
        reads++;
        if (reads === 2) bothRead.resolve();
        if (reads <= 2) await bothRead.promise;
      },
      async put() {
        queueMicrotask(() => putDone.resolve());
      },
      async del() {
        await putDone.promise;
      },
    });
    const [putRes, delRes] = await Promise.all([
      request('diary/' + crypto.randomUUID(), s, meal, 'PUT'),
      request('account/delete', s, { password: pw }, 'POST', { 'x-real-ip': '10.1.0.4' }),
    ]);
    assert.equal(putRes.code, 200);
    assert.equal(delRes.code, 204);
    assert.equal(db.size, 0);
  }

  // 3. Delete wins before concurrent login: login returns 401 and does not recreate blob
  {
    const { db, request, setHooks } = createMockEnv();
    const s = (await request('auth/register', null, { email: 'c3@example.org', password: pw }, 'POST', { 'x-real-ip': '10.1.0.5' })).data;
    const bothRead = deferred();
    const delDone = deferred();
    let reads = 0;
    setHooks({
      async get() {
        reads++;
        if (reads === 2) bothRead.resolve();
        if (reads <= 2) await bothRead.promise;
      },
      async put() {
        await delDone.promise;
      },
      async del() {
        queueMicrotask(() => delDone.resolve());
      },
    });
    const [loginRes, delRes] = await Promise.all([
      request('auth/login', null, { email: 'c3@example.org', password: pw }, 'POST', { 'x-real-ip': '10.1.0.6' }),
      request('account/delete', s, { password: pw }, 'POST', { 'x-real-ip': '10.1.0.7' }),
    ]);
    assert.equal(delRes.code, 204);
    assert.equal(loginRes.code, 401);
    assert.equal(db.size, 0);
  }

  // 4. Delete wins before concurrent photo scan: photo returns 401, does not call provider or recreate blob
  {
    let visionCalls = 0;
    const { db, request, setHooks } = createMockEnv(async () => {
      visionCalls++;
      return validate(plate);
    });
    const s = (await request('auth/register', null, { email: 'c4@example.org', password: pw }, 'POST', { 'x-real-ip': '10.1.0.8' })).data;
    const bothRead = deferred();
    const delDone = deferred();
    let reads = 0;
    setHooks({
      async get() {
        reads++;
        if (reads === 2) bothRead.resolve();
        if (reads <= 2) await bothRead.promise;
      },
      async put() {
        await delDone.promise;
      },
      async del() {
        queueMicrotask(() => delDone.resolve());
      },
    });
    const [photoRes, delRes] = await Promise.all([
      request('photo', s, { image }),
      request('account/delete', s, { password: pw }, 'POST', { 'x-real-ip': '10.1.0.9' }),
    ]);
    assert.equal(delRes.code, 204);
    assert.equal(photoRes.code, 401);
    assert.equal(visionCalls, 0);
    assert.equal(db.size, 0);
  }

  // 5. Concurrent duplicate deletes: one 204, one 401
  {
    const { db, request } = createMockEnv();
    const s = (await request('auth/register', null, { email: 'c5@example.org', password: pw }, 'POST', { 'x-real-ip': '10.1.0.10' })).data;
    const results = await Promise.all([
      request('account/delete', s, { password: pw }, 'POST', { 'x-real-ip': '10.1.0.11' }),
      request('account/delete', s, { password: pw }, 'POST', { 'x-real-ip': '10.1.0.12' }),
    ]);
    assert.deepEqual(results.map((r) => r.code).sort(), [204, 401]);
    assert.equal(db.size, 0);
  }

  // 6. Three consecutive ETag conflicts return 409 without unconditional deletion
  {
    const { db, request, setHooks } = createMockEnv();
    const s = (await request('auth/register', null, { email: 'c6@example.org', password: pw }, 'POST', { 'x-real-ip': '10.1.0.13' })).data;
    setHooks({
      async del() {
        throw new BlobPreconditionFailedError();
      },
    });
    const res = await request('account/delete', s, { password: pw }, 'POST', { 'x-real-ip': '10.1.0.14' });
    assert.equal(res.code, 409);
    assert.deepEqual(res.data, { error: 'concurrent_update' });
    assert.equal(db.size, 1);
  }

  // 7. Non-precondition storage failure returns 502 (never false 204)
  {
    const { db, request, setHooks } = createMockEnv();
    const s = (await request('auth/register', null, { email: 'c7@example.org', password: pw }, 'POST', { 'x-real-ip': '10.1.0.15' })).data;
    setHooks({
      async del() {
        throw new Error('storage down');
      },
    });
    const res = await request('account/delete', s, { password: pw }, 'POST', { 'x-real-ip': '10.1.0.16' });
    assert.equal(res.code, 502);
    assert.equal(db.size, 1);
  }
});

test('session proxy enforces origin, forwards export headers, and clears cookie on delete', async (t) => {
  const proxy = (await import('../../api/session.js')).default;
  const token = 'a'.repeat(64) + '.' + 'b'.repeat(64);
  const callProxy = async (route, method, headers = {}, body) => {
    const out = {};
    const res = {
      setHeader(k, v) {
        out[k.toLowerCase()] = v;
      },
      status(n) {
        this.code = n;
        return this;
      },
      json(data) {
        return { code: this.code, data, headers: out };
      },
      end() {
        return { code: this.code, headers: out };
      },
    };
    return proxy(
      {
        method,
        query: { route },
        cookies: { '__Host-bitelens': token },
        headers: { host: 'bitelens.example', ...headers },
        body,
      },
      res,
    );
  };

  // Cross-origin delete rejected
  const cross = await callProxy('account/delete', 'POST', {
    origin: 'https://evil.example',
    'content-type': 'application/json',
  }, { password: 'a long test phrase' });
  assert.equal(cross.code, 403);

  // Export forwards attachment header and no-store
  t.mock.method(globalThis, 'fetch', async () =>
    new Response(JSON.stringify({ user: { id: 'u1', email: 'a@example.org' } }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Content-Disposition': 'attachment; filename="bitelens-diary-export.json"',
      },
    }),
  );
  const exp = await callProxy('account/export', 'GET');
  assert.equal(exp.code, 200);
  assert.equal(exp.headers['cache-control'], 'private, no-store');
  assert.equal(exp.headers['content-disposition'], 'attachment; filename="bitelens-diary-export.json"');

  // Wrong password (403) forwards allowlisted error code and preserves cookie
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ error: 'invalid_password', detail: 'should_be_stripped' }, { status: 403 }),
  );
  const badPw = await callProxy('account/delete', 'POST', {
    origin: 'https://bitelens.example',
    'content-type': 'application/json',
  }, { password: 'wrong password phrase' });
  assert.equal(badPw.code, 403);
  assert.deepEqual(badPw.data, { error: 'invalid_password' });
  assert.equal(badPw.headers['set-cookie'], undefined);

  // Unknown 403 error code is NOT forwarded
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ error: 'secret_internal_reason' }, { status: 403 }),
  );
  const unknown403 = await callProxy('account/delete', 'POST', {
    origin: 'https://bitelens.example',
    'content-type': 'application/json',
  }, { password: 'wrong password phrase' });
  assert.equal(unknown403.code, 403);
  assert.equal(unknown403.data, undefined);

  // Allowlisted 409 codes (owner_mismatch and concurrent_update) are forwarded
  for (const code of ['owner_mismatch', 'concurrent_update']) {
    t.mock.method(globalThis, 'fetch', async () =>
      Response.json({ error: code, extra: 'ignored' }, { status: 409 }),
    );
    const conflict = await callProxy('account/delete', 'POST', {
      origin: 'https://bitelens.example',
      'content-type': 'application/json',
    }, { password: 'a long test phrase' });
    assert.equal(conflict.code, 409);
    assert.deepEqual(conflict.data, { error: code });
  }

  // Non-allowlisted 409 error code is stripped
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ error: 'unexpected_conflict' }, { status: 409 }),
  );
  const unknown409 = await callProxy('account/delete', 'POST', {
    origin: 'https://bitelens.example',
    'content-type': 'application/json',
  }, { password: 'a long test phrase' });
  assert.equal(unknown409.code, 409);
  assert.equal(unknown409.data, undefined);

  // Successful delete (204) clears cookie
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 204 }));
  const okDel = await callProxy('account/delete', 'POST', {
    origin: 'https://bitelens.example',
    'content-type': 'application/json',
  }, { password: 'a long test phrase' });
  assert.equal(okDel.code, 204);
  assert.match(okDel.headers['set-cookie'], /^__Host-bitelens=;.*Max-Age=0$/);
});
