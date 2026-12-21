import { BlobPreconditionFailedError } from '@vercel/blob';
import { GeminiError } from './vision.js';

// A shared ledger avoids multiplying the budget by the number of serverless workers.
// Use sliding windows so midnight resets and changes in project timezone are safe.
export async function projectQuota(storage, model, blockSeconds = 0, now = Date.now()) {
  const key = 'scan-budget/' + model + '.json';
  for (let attempt = 0; attempt < 5; attempt++) {
    const item = await storage.get(key, { access: 'private', useCache: false });
    const state = item ? await new Response(item.stream).json() : { calls: [], until: 0 };
    state.calls = state.calls.filter((t) => t > now - 86400000).sort((a, b) => a - b);
    if (blockSeconds) {
      state.until = Math.max(state.until, now + 1000 * blockSeconds);
    } else {
      const limit = (name, cap) => {
        const value = Number(process.env[name]);
        return Number.isInteger(value) && value > 0 ? Math.min(value, cap) : cap;
      };
      const minute = limit('GEMINI_RPM', 5),
        day = limit('GEMINI_RPD', 20);
      const next = Math.max(
        state.until,
        (state.calls.at(-minute) ?? -Infinity) + 60000,
        (state.calls.at(-day) ?? -Infinity) + 86400000,
      );
      if (next > now) throw new GeminiError(429, Math.ceil((next - now) / 1000));
      state.calls.push(now);
    }
    try {
      await storage.put(key, JSON.stringify(state), {
        access: 'private',
        contentType: 'application/json',
        addRandomSuffix: false,
        ...(item ? { allowOverwrite: true, ifMatch: item.blob.etag } : { allowOverwrite: false }),
      });
      return;
    } catch (e) {
      if (!(e instanceof BlobPreconditionFailedError)) throw e;
    }
  }
  throw new GeminiError(503);
}
