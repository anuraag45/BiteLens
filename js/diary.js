import { foods, blend } from '../mobile/src/data/foods.ts';
let recipes = [];
const el = (id) => document.getElementById(id);
const form = el('meal'),
  account = el('account'),
  day = el('day');
const field = (key) => form.elements.namedItem(key);
const nutrients = ['calories', 'protein', 'carbs', 'fat', 'fibre'];
const numbers = ['grams', 'baseGrams', ...nutrients];
const draft = new URLSearchParams(location.hash.slice(1));
if (location.hash) history.replaceState(null, '', location.pathname);
const now = new Date();
day.value = new Date(now - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
let owner,
  entryID,
  generation = 0;
for (const key of numbers) {
  Object.assign(field(key), {
    type: 'number',
    min: nutrients.includes(key) ? '0' : '0.1',
    max: key === 'calories' ? '100000' : '10000',
    step: 'any',
  });
}
function message(text = '') {
  el('notice').textContent = text;
}
async function api(path, method = 'GET', data) {
  const headers = { 'Content-Type': 'application/json' };
  if (owner) headers['X-Diary-Owner'] = owner;
  const r = await fetch('/api/v1/' + path, {
    method,
    headers,
    body: JSON.stringify(data),
    cache: 'no-store',
  });
  let errorCode;
  if (r.status === 403 || r.status === 409) {
    try {
      errorCode = (await r.json())?.error;
    } catch {}
  }
  if (r.status === 401 || (r.status === 409 && owner && errorCode === 'owner_mismatch')) {
    if (owner) location.reload();
    throw Error('Check your email and password.');
  }
  if (r.status === 409 && path === 'account/delete' && errorCode === 'concurrent_update')
    throw Error('Your account was updated in another request. Please try again.');
  if (r.status === 409 && errorCode === 'concurrent_update')
    throw Error('That change conflicted with another update. Please try again.');
  if (r.status === 403 && path === 'account/delete' && errorCode === 'invalid_password')
    throw Error('Incorrect password. Your account was not deleted.');
  if (r.status === 403)
    throw Error('Request was rejected. Please try again.');
  if (r.status === 400 && path === 'account/delete')
    throw Error('Enter your current password (at least 12 characters).');
  if (r.status === 400 && path === 'auth/register')
    throw Error('Use a valid email and a password of at least 12 characters and at most 72 bytes.');
  if (!r.ok)
    throw Error(
      {
        400: 'Check the portion and label values.',
        409: 'Email already registered. Try signing in.',
        429: 'Too many attempts. Please wait a minute.',
      }[r.status] || 'Request failed. Please retry.',
    );
  return r.status === 204 ? null : r.json();
}
function read() {
  const data = Object.fromEntries(new FormData(form));
  for (const k of numbers) data[k] = data[k] === '' ? null : Number(data[k]);
  return { ...data, day: day.value };
}
const amount = (m, k) => (m[k] == null ? null : (m[k] * m.grams) / m.baseGrams);
const round = (n) => Number(n.toFixed(1));
function preview() {
  const m = read(),
    kcal = amount(m, 'calories');
  el('preview').textContent =
    Number.isFinite(kcal) && m.grams > 0 ? round(kcal) + ' kcal in portion' : '';
}
function populate(m = {}, edit = false) {
  form.reset();
  for (const key of ['name', 'slot', ...numbers]) if (m[key] != null) field(key).value = m[key];
  entryID = edit ? m.id : crypto.randomUUID();
  el('heading').textContent = edit ? 'Edit portion' : 'Add food';
  preview();
}
form.onreset = () => {
  el('options').replaceChildren();
  entryID = crypto.randomUUID();
  el('heading').textContent = 'Add food';
  queueMicrotask(preview);
};
form.oninput = preview;
field('name').addEventListener('input', () => {
  const q = field('name').value.trim().toLowerCase();
  el('options').replaceChildren();
  if (!q) return;
  const results = [...recipes, ...foods].filter((f) => f.name.toLowerCase().includes(q)).slice(0, 4);
  if (results.length) node('small', 'Estimates per 100 g · check your portion', el('options'));
  results.forEach((f) =>
    button(el('options'), f.name, () => {
      const id = entryID,
        slot = field('slot').value;
      const editing = el('heading').textContent === 'Edit portion';
      populate({ ...f, id, slot }, editing);
      field('grams').focus();
    }),
  );
});
for (const n of [0.5, 1, 1.5, 2])
  button(el('portions'), n + '×', () => {
    field('grams').value = round(Number(field('baseGrams').value) * n);
    preview();
  });
function node(tag, text, parent) {
  const n = document.createElement(tag);
  n.textContent = text;
  parent.append(n);
  return n;
}
function button(parent, label, action) {
  const b = node('button', label, parent);
  b.type = 'button';
  b.onclick = async () => {
    b.disabled = true;
    try {
      await action();
    } catch (e) {
      message(e.message);
    } finally {
      b.disabled = false;
    }
  };
}
async function refresh() {
  const current = ++generation;
  message();
  for (const id of ['items', 'totals', 'missing', 'recent', 'bars', 'target']) el(id).replaceChildren();
  if (!day.value) return message('Choose a date.');
  const url = 'diary?day=' + day.value;
  const [list, recent, overview] = await Promise.all([
    api(url),
    api(url + '&recent=1'),
    api('tracker?end=' + day.value),
  ]);
  if (current !== generation) return;
  recipes = Object.entries(overview.records)
    .filter(([id]) => id.length === 36)
    .map(([, r]) => blend(r));
  const goals = overview.records.goals;
  el('target').textContent = goals
    ? 'Daily target · ' + goals.calories + ' kcal · ' + goals.protein + ' g protein'
    : '';
  el('bars').replaceChildren();
  for (let n = 6; n >= 0; n--) {
    const date = new Date(day.value + 'T12:00:00Z');
    date.setUTCDate(date.getUTCDate() - n);
    const iso = date.toISOString().slice(0, 10);
    const row = node('div', '', el('bars'));
    const kcal = overview.energy[iso];
    node('span', iso.slice(5), row);
    const bar = node('meter', '', row);
    bar.max = Math.max(1, ...Object.values(overview.energy));
    bar.value = kcal ?? 0;
    bar.setAttribute('aria-label', iso);
    node('strong', kcal ?? '—', row);
  }
  for (const key of nutrients) {
    const cell = node(
      'div',
      key === 'calories' ? 'Energy' : key[0].toUpperCase() + key.slice(1),
      el('totals'),
    );
    const complete = list.every((m) => m[key] != null);
    node(
      'strong',
      complete
        ? round(list.reduce((n, m) => n + amount(m, key), 0)) + (key === 'calories' ? ' kcal' : ' g')
        : '—',
      cell,
    );
    if (!complete)
      el('missing').textContent = 'A dash means at least one meal is missing that nutrient.';
  }
  if (!list.length) node('p', 'No meals logged for this date.', el('items'));
  for (const m of list) {
    const row = node('article', '', el('items'));
    node('strong', m.name, row);
    node('p', m.slot + ' · ' + m.grams + ' g · ' + round(amount(m, 'calories')) + ' kcal', row);
    const actions = node('div', '', row);
    actions.className = 'row';
    button(actions, 'Edit', () => {
      populate(m, true);
      field('grams').focus();
    });
    button(actions, 'Remove', async () => {
      if (!confirm('Remove ' + m.name + ' from this day?')) return;
      await api('diary/' + m.id, 'DELETE');
      if (entryID === m.id) populate();
      await refresh();
    });
  }
  const seen = new Set();
  for (const m of recent) {
    if (seen.has(m.name)) continue;
    seen.add(m.name);
    button(el('recent'), m.name, () => {
      populate(m);
      field('grams').focus();
    });
    if (seen.size === 6) break;
  }
}
day.onchange = () => {
  populate();
  refresh().catch((e) => message(e.message));
};
form.onsubmit = async (e) => {
  e.preventDefault();
  if (!day.reportValidity()) return;
  el('save').disabled = true;
  const id = entryID;
  try {
    await api('diary/' + id, 'PUT', read());
    if (id === entryID) populate();
    await refresh();
  } catch (err) {
    message(err.message);
  } finally {
    el('save').disabled = false;
  }
};
async function openBook(user) {
  owner = user.id;
  account.hidden = true;
  account.reset();
  el('book').hidden = false;
  el('identity').textContent = user.email;
  populate(Object.fromEntries(draft));
  await refresh();
}
account.onsubmit = async (e) => {
  e.preventDefault();
  const mode = e.submitter.value;
  const data = Object.fromEntries(new FormData(account));
  if (mode === 'register' && data.password.length < 12) return message('Use at least 12 characters.');
  try {
    await openBook((await api('auth/' + mode, 'POST', data)).user);
  } catch (err) {
    message(err.message);
  }
};
el('logout').onclick = async () => {
  try {
    await api('auth/logout', 'POST');
    location.replace(location.pathname);
  } catch (e) {
    message(e.message);
  }
};
const accountNotice = (text = '') => {
  el('account-notice').textContent = text;
};
const setAccountBusy = (busy) => {
  for (const id of ['export-account', 'delete-account-open', 'delete-account-confirm', 'delete-account-cancel']) {
    el(id).disabled = busy;
  }
};
el('export-account').onclick = async () => {
  setAccountBusy(true);
  accountNotice();
  try {
    const data = await api('account/export');
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'bitelens-diary-export.json';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    accountNotice('Your data export has started.');
  } catch (e) {
    accountNotice(e.message);
  } finally {
    setAccountBusy(false);
  }
};
el('delete-account-open').onclick = () => {
  accountNotice();
  el('delete-account-form').hidden = false;
  el('delete-account-password').focus();
};
el('delete-account-cancel').onclick = () => {
  el('delete-account-form').reset();
  el('delete-account-form').hidden = true;
  accountNotice();
};
el('delete-account-form').onsubmit = async (e) => {
  e.preventDefault();
  const password = el('delete-account-password').value;
  if (password.length < 12) return accountNotice('Enter your current password (at least 12 characters).');
  setAccountBusy(true);
  accountNotice();
  try {
    await api('account/delete', 'POST', { password });
    owner = undefined;
    el('delete-account-form').reset();
    location.replace(location.pathname);
  } catch (err) {
    accountNotice(err.message);
  } finally {
    setAccountBusy(false);
  }
};
window.addEventListener('pageshow', (e) => {
  if (e.persisted) location.reload();
});
document.addEventListener('visibilitychange', async () => {
  if (!document.hidden && owner) {
    try {
      if ((await api('auth/me')).user.id !== owner) location.reload();
    } catch {
      location.reload();
    }
  }
});
api('auth/me')
  .then(({ user }) => openBook(user))
  .catch((e) => {
    if (!owner) account.hidden = false;
    if (e.message !== 'Check your email and password.')
      message('Could not load the diary. Check the connection and reload.');
  });
