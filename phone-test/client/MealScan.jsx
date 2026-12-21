import React, { useState, useEffect, useRef } from 'react';
import { Camera, ImagePlus, Trash2 } from 'lucide-react';
import { api } from '../../mobile/src/api/diary';
import { ingredients, weight, units, calculate, combine } from '../lib/nutrition';
import * as store from './store';

function jpeg(source, w, h) {
  if (Math.min(w, h) < 224 || w * h > 40000000)
    throw Error('Choose a clear photo between 224 px per side and 40 megapixels.');
  const canvas = document.createElement('canvas'),
    scale = Math.min(1, 896 / Math.max(w, h));
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  canvas.getContext('2d').drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.78);
}
function macros(n) {
  return ['protein', 'carbs', 'fat', 'fibre'].map((k) => n[k].toFixed(1) + ' g ' + k).join(' · ');
}
const recovery = {
  blur: 'Too blurry. Steady the phone and retake in brighter light.',
  nonfood: 'No meal detected. Frame the food closely.',
  unsupported: 'Could not identify this meal reliably. Try a closer angle or add manually.',
};
const valid = (d) =>
  d.name.trim() &&
  d.method.trim() &&
  d.parts.length &&
  d.parts.every((p) => +p.grams > 0 && +p.grams <= 4000) &&
  Number.isFinite(+d.factor) &&
  +d.amount > 0 &&
  +d.factor > 0 &&
  d.grams >= 1 &&
  d.grams <= 4000;
function editor(d) {
  return {
    ...d,
    key: crypto.randomUUID(),
    original: d.name.toLowerCase(),
    unit: 'g',
    amount: d.grams,
    factor: 1,
    checked: d.confidence !== 'low',
  };
}
function Dish({ dish: d, update, remove }) {
  const ok = valid(d);
  const choices = { ...units, piece: d.pieceGrams || d.grams };
  function change(parts) {
    const grams = weight(parts);
    update({ parts, grams, unit: 'g', amount: grams, factor: 1 });
  }
  return (
    <article>
      <div className="line">
        <strong>{d.confidence} confidence</strong>
        <button aria-label={'Remove ' + d.name} onClick={remove}>
          <Trash2 size={18} />
        </button>
      </div>
      <input
        aria-label="Dish"
        maxLength={60}
        value={d.name}
        onChange={(e) => update({ name: e.target.value })}
      />
      <p>{d.uncertainty}</p>
      <div className="line">
        <input
          type="number"
          aria-label="Quantity"
          value={d.amount}
          onChange={(e) => update({ amount: e.target.value, grams: +e.target.value * d.factor })}
        />
        <select
          aria-label="Portion unit"
          value={d.unit}
          onChange={(e) => {
            const unit = e.target.value,
              factor = choices[unit] || 1;
            update({ unit, factor, amount: Number((d.grams / factor).toFixed(3)) });
          }}
        >
          {Object.keys(choices).map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </div>
      {d.unit !== 'g' && (
        <label>
          Estimated grams per {d.unit}
          <input
            type="number"
            value={d.factor}
            onChange={(e) => update({ factor: e.target.value, grams: d.amount * e.target.value })}
          />
        </label>
      )}
      {ok ? (
        <>
          <b>
            {+d.grams.toFixed(1)} g · ~{Math.round(calculate(d).calories)} kcal
          </b>
          <p>{macros(calculate(d))}</p>
        </>
      ) : (
        <p role="alert">Check the dish, method and weights (1–4000 g per dish).</p>
      )}
      <details>
        <summary>Ingredients &amp; cooking</summary>
        <label>
          Cooking method
          <input maxLength={60} value={d.method} onChange={(e) => update({ method: e.target.value })} />
        </label>
        <p>
          Adjust oil, ghee and gravy ingredients to match cooking. Editing the recipe resets the portion to
          its ingredient weight.
        </p>
        {d.parts.map((p, i) => {
          const patch = (v) => change(d.parts.map((x, j) => (j === i ? { ...x, ...v } : x)));
          return (
            <div key={i}>
              <div className="line">
                <select
                  aria-label="Ingredient"
                  value={p.food}
                  onChange={(e) => patch({ food: e.target.value })}
                >
                  {Object.keys(ingredients)
                    .sort()
                    .map((k) => (
                      <option key={k}>{k}</option>
                    ))}
                </select>
                <input
                  aria-label="Ingredient grams"
                  type="number"
                  value={p.grams}
                  onChange={(e) => patch({ grams: e.target.value })}
                />
                g
                <button
                  aria-label={'Remove ' + p.food}
                  onClick={() => change(d.parts.filter((_, j) => j !== i))}
                >
                  ×
                </button>
              </div>
              <small>{ingredients[p.food][1]}</small>
            </div>
          );
        })}
        <button
          disabled={d.parts.length >= 12}
          onClick={() => change([...d.parts, { food: 'Oil', grams: '' }])}
        >
          + Ingredient
        </button>
      </details>
      {d.memory && (
        <button onClick={() => update({ ...d.memory, checked: true })}>
          Use saved recipe · {d.memory.name} ({d.memory.grams} g)
        </button>
      )}
      {!d.checked && (
        <button onClick={() => update({ checked: true })}>I checked this low-confidence dish</button>
      )}
    </article>
  );
}
export function MealScan({ session, day, manual, save }) {
  const video = useRef(null),
    stream = useRef(null),
    generation = useRef(0),
    file = useRef(null),
    lock = useRef(false);
  const [photo, setPhoto] = useState(''),
    [busy, setBusy] = useState(''),
    [error, setError] = useState(''),
    [live, setLive] = useState(false);
  const [rows, setRows] = useState([]),
    [id, setId] = useState(''),
    [slot, setSlot] = useState(
      ['Breakfast', 'Lunch', 'Snack', 'Dinner'][[11, 15, 18, 24].findIndex((h) => new Date().getHours() < h)],
    );
  async function recipeKey(name) {
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(session.id + '|' + name));
    return (
      'recipe.' +
      session.id +
      '.' +
      Array.from(new Uint8Array(bytes), (n) => n.toString(16).padStart(2, '0')).join('')
    );
  }
  function stop() {
    generation.current++;
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    setLive(false);
  }
  useEffect(() => {
    function hide() {
      if (document.hidden) stop();
    }
    document.addEventListener('visibilitychange', hide);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      stop();
    };
  }, []);
  async function camera() {
    stop();
    const n = generation.current;
    setError('');
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1600 } },
        audio: false,
      });
      if (generation.current !== n) return media.getTracks().forEach((t) => t.stop());
      stream.current = media;
      video.current.srcObject = media;
      setLive(true);
      await video.current.play();
    } catch {
      if (n === generation.current) {
        stop();
        setError('Allow camera access in Android settings or choose a gallery photo.');
      }
    }
  }
  function preview(image) {
    stop();
    setPhoto(image);
    setRows([]);
    setError('');
  }
  async function gallery(e) {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    stop();
    setBusy('Preparing photo…');
    try {
      if (f.size > 20000000 || !/^image\/(jpeg|png|webp)$/.test(f.type)) throw Error();
      const bitmap = await createImageBitmap(f);
      try {
        preview(jpeg(bitmap, bitmap.width, bitmap.height));
      } finally {
        bitmap.close();
      }
    } catch {
      setError('Choose a clear JPEG, PNG or WebP under 20 MB (224 px minimum, up to 40 MP).');
    } finally {
      setBusy('');
    }
  }
  async function analyze() {
    if (lock.current) return;
    lock.current = true;
    setError('');
    setBusy('Sending compressed photo…');
    const timer = setTimeout(() => setBusy('Identifying dishes and estimating portions…'), 1200);
    try {
      const result = await api(session, 'photo', 'POST', { image: photo.split(',')[1] });
      if (result.status !== 'ok') throw Error(recovery[result.status] || 'Try another photo.');
      clearTimeout(timer);
      setBusy('Calculating nutrients…');
      const items = await Promise.all(
        result.dishes.map(async (d) => {
          const item = editor(d);
          try {
            item.memory = JSON.parse(await store.getItemAsync(await recipeKey(item.original)));
          } catch {}
          return item;
        }),
      );
      setId(crypto.randomUUID());
      setRows(items);
    } catch (e) {
      setError(e.message);
    } finally {
      clearTimeout(timer);
      lock.current = false;
      setBusy('');
    }
  }
  const ready = rows.length > 0 && rows.every(valid) && weight(rows) <= 10000;
  const total = ready && combine(rows);
  async function confirm() {
    if (lock.current || !ready) return;
    lock.current = true;
    setBusy('Saving meal…');
    setError('');
    try {
      const grams = weight(rows);
      for (const { original, name, method, parts, grams } of rows) {
        await store.setItemAsync(
          await recipeKey(original || name.toLowerCase()),
          JSON.stringify({ name, method, parts, grams, amount: grams, unit: 'g', factor: 1 }),
        );
      }
      await save({
        id,
        day,
        slot,
        name: rows
          .map((d) => d.name.trim())
          .join(' + ')
          .slice(0, 120),
        grams,
        baseGrams: grams,
        ...total,
        source: 'photo',
      });
    } catch (e) {
      setError(e.message);
      lock.current = false;
      setBusy('');
    }
  }
  return (
    <section className="scan plate">
      <h2>{rows.length ? 'Review your plate' : 'Scan Meal'}</h2>
      <fieldset disabled={!!busy}>
        <video muted playsInline hidden={!live} ref={video} />
        {photo && <img src={photo} alt="Your meal" className={rows.length ? 'compact' : ''} />}
        {!rows.length && (
          <>
            <p>Fit the whole plate in good light. Include a spoon for scale and keep faces out.</p>
            {live ? (
              <button
                className="primary"
                onClick={() => {
                  const v = video.current;
                  try {
                    preview(jpeg(v, v.videoWidth, v.videoHeight));
                  } catch (e) {
                    setError(e.message);
                  }
                }}
              >
                Capture meal
              </button>
            ) : (
              <button className={photo ? '' : 'primary'} onClick={camera}>
                <Camera />
                {photo ? 'Retake' : 'Open camera'}
              </button>
            )}
            <input
              hidden
              ref={file}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={gallery}
            />
            <button
              onClick={() => {
                stop();
                file.current.click();
              }}
            >
              <ImagePlus />
              Choose from gallery
            </button>
            {!live && photo && (
              <>
                <p>
                  Analysis sends this photo to BiteLens and Google Gemini (free tier, Google may use
                  submissions to improve products). BiteLens does not store the image.
                </p>
                <button className="primary" onClick={analyze}>
                  Analyse meal
                </button>
              </>
            )}
          </>
        )}
        {!!rows.length && (
          <>
            <p>
              Estimates from USDA ingredients. Check portions and hidden fats. Confirmed recipes stay on this
              phone for your account.
            </p>
            {rows.map((d, i) => (
              <Dish
                key={d.key}
                dish={d}
                update={(v) => setRows(rows.map((x, j) => (i === j ? { ...x, ...v } : x)))}
                remove={() => setRows(rows.filter((x) => x !== d))}
              />
            ))}
            {rows.length < 12 && (
              <button
                onClick={() =>
                  setRows([
                    ...rows,
                    editor({
                      name: '',
                      method: '',
                      grams: 0,
                      confidence: 'manual',
                      parts: [{ food: 'Rice cooked', grams: '' }],
                    }),
                  ])
                }
              >
                + Missing dish
              </button>
            )}
            <div className="summary">
              {ready ? (
                <>
                  <strong>~{Math.round(total.calories)} kcal</strong>
                  <div>{macros(total)}</div>
                </>
              ) : (
                'Check portions and ingredients. Maximum 10 kg.'
              )}
            </div>
            <label>
              {day}
              <select value={slot} onChange={(e) => setSlot(e.target.value)}>
                {['Breakfast', 'Lunch', 'Snack', 'Dinner'].map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </label>
            <button className="primary" disabled={!ready || rows.some((d) => !d.checked)} onClick={confirm}>
              Save to diary
            </button>
            <button onClick={() => preview('')}>Start over</button>
          </>
        )}
      </fieldset>
      {busy && <p role="status">{busy}</p>}
      {error && <p role="alert">{error}</p>}
      {!busy && <button onClick={manual}>Add manually</button>}
    </section>
  );
}
