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
