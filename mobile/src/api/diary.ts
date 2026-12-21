import * as Secure from 'expo-secure-store';
import type { Food, Recipe } from '../data/foods';
export type Session = { id: string; email: string; token: string };
export type Meal = Food & { fibre?: number | null; baseGrams: number; day: string; slot: string; id: string };
export type Checkin = { weight: number | null; water: number; steps: number | null };
export type Stats = {
  energy: Record<string, number>;
  records: Record<string, Recipe | Checkin | { calories: number; protein: number }>;
};
const base = process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, '');
export async function api<T>(
  s: Session | null,
  path: string,
  method = 'GET',
  data?: unknown,
): Promise<T> {
  if (!base?.startsWith('https://') && !(__DEV__ && base?.startsWith('http://')))
    throw Error('Configure EXPO_PUBLIC_API_URL for this build.');
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 25000);
  try {
    const r = await fetch(base + '/api/v1/' + path, {
      credentials: 'omit',
      method,
      signal: abort.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(s ? { Authorization: 'Bearer ' + s.token, 'X-Diary-Owner': s.id } : {}),
      },
      body: JSON.stringify(data),
    });
    if(!r.ok){
      const auth=path.startsWith('auth/')
      const retry=Number(r.headers.get('retry-after'))
      if(path==='photo'&&r.status===429&&retry>0){
        const delay=retry<60?retry+' seconds':Math.ceil(retry/60)+' min'
        throw Error('Scan limit reached. Try again in '+delay+' or add manually.')
      }
      const message:Record<number,string>={
        400:auth?'Check your email and password length.':path.startsWith('diary')?'Check the food name, grams and nutrition values.':'Check your numbers and try again.',
        401:s?'Session expired. Sign in again to sync your diary.':'Email or password didn’t match. Try again or create an account.',
        403:'Access denied. Sign in again.',
        404:'This entry is no longer available. Reload the diary.',
        409:path==='auth/register'?'An account already uses this email. Sign in instead.':'The diary changed during sync. Reload it and try again.',
        413:path==='photo'?'Image too large. Choose a smaller picture.':'This entry or account is too large. Reduce it and retry.',
        422:'Choose a clear JPEG with at least 224 pixels per side.',
        502:path==='photo'?'Analysis failed. Retry or add manually.':'Sync failed. Retry shortly.',
        429:path==='photo'?'Scan limit reached. Try later or add manually.':'Too many attempts. Wait a minute and try again.',
        503:path==='photo'?'Photo estimates are unavailable. Search or add manually.':'Sync is temporarily unavailable. Please retry shortly.'
      }
      throw Error(message[r.status]??'The service could not complete your request. Try again shortly.')
    }
    return r.status === 204 ? (undefined as T) : await r.json();
  } catch(e){
    if(abort.signal.aborted)throw Error('The request timed out. Check your connection and retry.')
    if(e instanceof TypeError)throw Error('Could not reach BiteLens. Check your connection and try again.')
    throw e
  } finally {
    clearTimeout(timer);
  }
}
// Serialized per process. One encrypted record per pending addition.
let tail = Promise.resolve();
export function queue(s: Session, add?: Meal) {
  const task = tail.then(async () => {
    const key = 'pending.' + s.id;
    const ids: string[] = JSON.parse((await Secure.getItemAsync(key)) ?? '[]');
    if (add && !ids.includes(add.id)) {
      if (ids.length >= 30) throw Error('Sync your 30 pending meals first.');
      await Secure.setItemAsync(key + '.' + add.id, JSON.stringify(add));
      ids.push(add.id);
      await Secure.setItemAsync(key, JSON.stringify(ids));
    }
    while (ids.length) {
      const item = key + '.' + ids[0];
      const raw = await Secure.getItemAsync(item);
      if (!raw) throw Error('Could not open the offline entry.');
      try {
        await api(s, 'diary/' + ids[0], 'PUT', JSON.parse(raw));
      } catch (e) {
        if (add) return ids.length;
        throw e;
      }
      ids.shift();
      await Secure.setItemAsync(key, JSON.stringify(ids));
      await Secure.deleteItemAsync(item);
    }
    return 0;
  });
  tail = task.then(
    () => {},
    () => {},
  );
  return task;
}
