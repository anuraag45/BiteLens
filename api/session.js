// Browser adapter for the phone-test service. The app keeps using bearer auth.
const service = 'https://bitelens-phone-test.vercel.app/api/v1/';
const cookie = '__Host-bitelens';
const flags = '; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=';
const ALLOWED_ERRORS = new Set(['invalid_password', 'owner_mismatch', 'concurrent_update']);
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  const path = req.query.route;
  if (typeof path !== 'string' || !/^(auth\/(login|register|me|logout)|account\/(export|delete)|diary(\/[a-f0-9-]{36})?|tracker)$/.test(path))
    return res.status(404).end();
  const write = req.method !== 'GET';
  if (write && (req.headers.origin !== 'https://' + req.headers.host ||
      !req.headers['content-type']?.startsWith('application/json'))) return res.status(403).end();
  const target = new URL(path, service);
  for (const k of ['day','recent','end']) {
    if (typeof req.query[k] === 'string') target.searchParams.set(k,req.query[k]);
  }
  const signingIn = path === 'auth/register' || path === 'auth/login';
  const headers = {'Content-Type':'application/json'};
  if (!signingIn) {
    const token = req.cookies?.[cookie];
    if (!token) return res.status(401).end();
    headers.Authorization = 'Bearer ' + token;
    if (req.headers['x-diary-owner']) headers['X-Diary-Owner'] = req.headers['x-diary-owner'];
  }
  try {
    const result = await fetch(target, {method:req.method, headers, redirect:'error',
      body:write && req.body ? JSON.stringify(req.body) : undefined, signal:AbortSignal.timeout(20000)});
    if (path === 'auth/logout' || (path === 'account/delete' && result.status === 204) || (!signingIn && result.status === 401))
      res.setHeader('Set-Cookie',cookie + '=' + flags + '0');
    if (result.status === 204) return res.status(204).end();
    if (!result.ok) {
      if (result.status === 403 || result.status === 409) {
        try {
          const payload = await result.json();
          if (ALLOWED_ERRORS.has(payload?.error))
            return res.status(result.status).json({ error: payload.error });
        } catch {}
      }
      return res.status(result.status).end();
    }
    const disposition = result.headers?.get?.('content-disposition');
    if (disposition) res.setHeader('Content-Disposition', disposition);
    const data = await result.json();
    if (signingIn) {
      if (!/^[a-f0-9]{64}\.[a-f0-9]{64}$/.test(data.token)) return res.status(502).end();
      res.setHeader('Set-Cookie',cookie + '=' + data.token + flags + '86400');
      return res.status(result.status).json({user:data.user});
    }
    return res.status(result.status).json(data);
  } catch { return res.status(502).end(); }
}
