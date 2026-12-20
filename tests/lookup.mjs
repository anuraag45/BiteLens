import assert from 'node:assert/strict';
import { lookupBarcodeTelemetry as lookup } from '../js/analyze.js';

for (const status of [429, 503, 404, 200]) {
  globalThis.fetch = async () => new Response('{', {status});
  const result = lookup('0000000000009');
  if (status === 404) assert.equal(await result, null);
  else await assert.rejects(result);
}
globalThis.fetch = async () => { throw new Error('timeout'); };
await assert.rejects(lookup('0000000000009'), /unavailable/);
