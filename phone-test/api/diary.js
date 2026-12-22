import { get, put, del, BlobPreconditionFailedError } from '@vercel/blob';
import { randomBytes, randomUUID, scrypt, createHash, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
const hash = (x) => createHash('sha256').update(x).digest('hex');
const derive = promisify(scrypt);
const validDate = (x) =>
  /^\d{4}-\d\d-\d\d$/.test(x) &&
  Number.isFinite(Date.parse(x)) &&
  new Date(x).toISOString().slice(0, 10) === x;
const uuid = (x) => /^[a-f0-9]{8}-([a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(x);
const num = (n, max = 10000) => Number.isFinite(n) && n >= 0 && n <= max;
const title = (x) => typeof x === 'string' && x.trim().length > 0 && x.length <= 120;
const buckets = new Map();
import { sanitize, reserve } from '../lib/photo.js';
import { projectQuota } from '../lib/quota.js';
import { provider, recognize, GeminiError } from '../lib/vision.js';

export default createHandler();
export function createHandler(storage = { get, put, del }, analyze = recognize) {
  return async function handler(req, res) {
    res.setHeader('Cache-Control', 'private, no-store');
    const send = (code, value = {}) => res.status(code).json(value);
    const path = String(req.query.route || '');
    const method = req.method;
    if (path === 'healthz')
      return send(200, { app: 'BiteLens', storage: Boolean(process.env.BLOB_READ_WRITE_TOKEN) });
    const photo = path === 'photo';
    if (photo && method !== 'POST') return send(405);
    const limit = photo ? 2110000 : 65536;
    if (
      Number(req.headers['content-length']) > limit ||
      Buffer.byteLength(JSON.stringify(req.body || {})) > limit
    )
      return send(413);
    let image;
    const model = photo && provider();
    const b = req.body || {};
    const login = path === 'auth/login' || path === 'auth/register';
    const accountExport = path === 'account/export';
    const accountDelete = path === 'account/delete';
    const rateLimit = (ip) => {
      const now = Date.now();
      for (const [k, v] of buckets) if (v.until < now) buckets.delete(k);
      const slot = buckets.get(ip) || { until: now + 60000, n: 0 };
      buckets.set(ip, slot);
      return ++slot.n <= 15;
    };
    let id, secret, email;
    if (login) {
      if (method !== 'POST') return send(405);
      email = String(b.email || '')
        .trim()
        .toLowerCase();
      if (
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        email.length > 254 ||
        typeof b.password !== 'string' ||
        b.password.length < 12 ||
        Buffer.byteLength(b.password) > 72
      )
        return send(400);
      if (!rateLimit(req.headers['x-real-ip'] || 'unknown')) return send(429);
      id = hash(email);
    } else {
      if (accountExport && method !== 'GET') return send(405);
      if (accountDelete && method !== 'POST') return send(405);
      const m = /^Bearer ([a-f0-9]{64})\.([a-f0-9]{64})$/.exec(req.headers.authorization || '');
      if (!m) return send(401);
      [, id, secret] = m;
      if (accountDelete) {
        if (typeof b.password !== 'string' || b.password.length < 12 || Buffer.byteLength(b.password) > 72)
          return send(400);
        if (!rateLimit(req.headers['x-real-ip'] || 'unknown')) return send(429);
      }
    }
    const key = 'test-accounts/' + id + '.json';
    try {
      for (let attempt = 0; attempt < 3; attempt++) {
        const item = await storage.get(key, { access: 'private', useCache: false });
        let a = item ? await new Response(item.stream).json() : null;
        let answer = {},
          status = 200;
        if (login) {
          if (path === 'auth/register') {
            if (a) return send(409);
            const salt = randomBytes(16).toString('hex');
            a = {
              user: { email, id: randomUUID() },
              salt,
              digest: (await derive(b.password, salt, 64)).toString('hex'),
              sessions: [],
              meals: {},
              records: {},
            };
            status = 201;
          } else if (
            !a ||
            !timingSafeEqual(Buffer.from(a.digest, 'hex'), await derive(b.password, a.salt, 64))
          )
            return send(401);
          secret = randomBytes(32).toString('hex');
          a.sessions = a.sessions.filter((x) => x.until > Date.now()).slice(-4);
          a.sessions.push({ key: hash(secret), until: Date.now() + 86400000 });
          answer = { token: id + '.' + secret, user: a.user };
        } else {
          if (!a || !a.sessions.some((x) => x.key === hash(secret) && x.until > Date.now())) return send(401);
          if (path === 'auth/me') return send(200, { user: a.user });
          if (req.headers['x-diary-owner'] !== a.user.id) return send(409, { error: 'owner_mismatch' });
          if (accountExport) {
            res.setHeader('Content-Disposition', 'attachment; filename="bitelens-diary-export.json"');
            return send(200, {
              exportedAt: new Date().toISOString(),
              user: { id: a.user.id, email: a.user.email },
              meals: a.meals || {},
              records: a.records || {},
              scans: a.scans || [],
            });
          }
          if (accountDelete) {
            if (!timingSafeEqual(Buffer.from(a.digest, 'hex'), await derive(b.password, a.salt, 64)))
              return send(403, { error: 'invalid_password' });
            try {
              await storage.del(key, { ifMatch: item.blob.etag });
            } catch (e) {
              if (e instanceof BlobPreconditionFailedError) continue;
              throw e;
            }
            return res.status(204).end();
          }
          if (photo) {
            if (!model) return send(503);
            if (!reserve(a)) {
              const wait =
                Math.max((a.scans.at(-3) || 0) + 60000, (a.scans.at(-12) || 0) + 86400000) - Date.now();
              res.setHeader('Retry-After', String(Math.max(1, Math.ceil(wait / 1000))));
              return send(429);
            }
            try {
              image ??= await sanitize(b.image);
            } catch {
              return send(422);
            }
          } else if (path === 'auth/logout' && method === 'POST')
            a.sessions = a.sessions.filter((x) => x.key !== hash(secret));
          else if (path === 'diary' && method === 'GET') {
            const all = Object.values(a.meals).reverse();
            return send(
              200,
              req.query.recent === '1' ? all.slice(0, 30) : all.filter((x) => x.day === req.query.day),
            );
          } else if (path === 'tracker' && method === 'GET') {
            if (!validDate(req.query.end)) return send(400);
            const end = Date.parse(req.query.end),
              inWeek = (d) => Date.parse(d) <= end && Date.parse(d) >= end - 6 * 86400000;
            const energy = {};
            for (const x of Object.values(a.meals))
              if (inWeek(x.day)) energy[x.day] = (energy[x.day] || 0) + (x.calories * x.grams) / x.baseGrams;
            for (const d in energy) energy[d] = Math.round(energy[d]);
            return send(200, {
              energy,
              records: Object.fromEntries(
                Object.entries(a.records).filter(([k]) => !validDate(k) || inWeek(k)),
              ),
            });
          } else {
            const [area, k, extra] = path.split('/');
            const meal = area === 'diary';
            if (
              extra ||
              (!meal && area !== 'tracker') ||
              !(uuid(k) || (!meal && (k === 'goals' || validDate(k))))
            )
              return send(404);
            const target = meal ? a.meals : a.records;
            if (method === 'DELETE') {
              delete target[k];
              status = 204;
            } else if (method === 'PUT') {
              if (meal) {
                if (b.source === 'photo' && target[k]) return send(200, target[k]);
                if (b.fibre != null && !num(b.fibre, b.baseGrams)) return send(400);
                if (
                  !validDate(b.day) ||
                  !title(b.name) ||
                  !['Breakfast', 'Lunch', 'Dinner', 'Snack'].includes(b.slot) ||
                  !num(b.grams) ||
                  b.grams < 0.1 ||
                  !num(b.baseGrams) ||
                  b.baseGrams < 0.1 ||
                  !num(b.calories, 10 * b.baseGrams) ||
                  ['fat', 'protein', 'carbs'].some((x) => b[x] != null && !num(b[x], b.baseGrams))
                )
                  return send(400);
                b.id = k;
              } else if (k === 'goals') {
                if (!num(b.calories, 20000) || !b.calories || !num(b.protein, 1000)) return send(400);
              } else if (validDate(k)) {
                if (
                  !num(b.water, 30000) ||
                  (b.weight != null && !num(b.weight, 1000)) ||
                  (b.steps != null && !num(b.steps, 500000))
                )
                  return send(400);
              } else if (
                !title(b.name) ||
                !num(b.yield) ||
                !b.yield ||
                !Array.isArray(b.parts) ||
                !b.parts.length ||
                b.parts.length > 60 ||
                b.parts.some((p) => !title(p.name) || !num(p.grams) || !num(p.calories, 1000))
              )
                return send(400);
              target[k] = b;
              answer = b;
            } else return send(405);
          }
        }
        const body = JSON.stringify(a);
        if (Buffer.byteLength(body) > 1500000) return send(413);
        try {
          await storage.put(key, body, {
            access: 'private',
            contentType: 'application/json',
            addRandomSuffix: false,
            ...(item ? { allowOverwrite: true, ifMatch: item.blob.etag } : { allowOverwrite: false }),
          });
        } catch (e) {
          if (e instanceof BlobPreconditionFailedError) continue;
          throw e;
        }
        if (photo) {
          const start = Date.now();
          let outcome = 'failed';
          try {
            const { usage, ...result } = await analyze(image, model, fetch, () =>
              projectQuota(storage, model.model),
            );
            outcome = result.status;
            return send(200, result);
          } catch (error) {
            if (error instanceof GeminiError) {
              if (error.status === 429) {
                outcome = 'limited';
                if (error.upstream) await projectQuota(storage, model.model, error.retryAfter);
                res.setHeader('Retry-After', String(error.retryAfter));
                return send(429);
              }
              if ([401, 403, 503].includes(error.status)) {
                outcome = error.status === 503 ? 'unavailable' : 'authorization_failed';
                return send(503);
              }
            }
            return send(502);
          } finally {
            console.info(
              JSON.stringify({ event: 'meal_scan', model: model.model, outcome, ms: Date.now() - start }),
            );
          }
        }
        return status === 204 ? res.status(204).end() : send(status, answer);
      }
      return send(409, { error: 'concurrent_update' });
    } catch (e) {
      console.error('Storage operation failed', e.name);
      return send(502);
    }
  };
}
