import packages from './src/data/packages.json';
import React, { useState, useRef, useEffect } from 'react';
import {
  Text,
  TextInput,
  View,
  ScrollView,
  Pressable,
  Platform,
  KeyboardAvoidingView,
  Alert,
  AppState,
  RefreshControl,
  ActivityIndicator,
  StatusBar,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Secure from 'expo-secure-store';
import { randomUUID } from 'expo-crypto';
import {
  BookOpen,
  Plus,
  ChartNoAxesColumn,
  Settings2,
  ScanBarcode,
  Camera,
  ChevronLeft,
  ChevronRight,
  Utensils,
} from 'lucide-react-native';
import { api, queue, Session, Stats, Checkin, Meal } from './src/api/diary';
import { foods, Food, Recipe, keys, blend } from './src/data/foods';
import { INDIAN_PRODUCTS_CATALOG } from './src/data/catalog';
import { photo, steps, remind, silence } from './src/services/device';
import { Tools } from './Tools';
const ink = '#163d32',
  green = '#176549',
  mint = '#e3f3e9',
  paper = '#f6f7f2',
  muted = '#51695e';
function date(offset = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-');
}
const round = (n: number) => Math.round(n * 10) / 10;
const str = (n?: number | null) => (n == null ? '' : String(round(n)));
const error = (e: unknown) => (e instanceof Error ? e.message : 'Please retry.');
function Title({ children }: { children: React.ReactNode }) {
  return (
    <Text style={{ color: ink, fontSize: 21, fontWeight: '700', letterSpacing: -0.6 }}>{children}</Text>
  );
}
function Hint({ children }: { children: React.ReactNode }) {
  return <Text style={{ color: muted, lineHeight: 21, fontSize: 14 }}>{children}</Text>;
}
function Card({ children }: { children: React.ReactNode }) {
  return (
    <View
      style={{
        backgroundColor: 'white',
        padding: 18,
        gap: 13,
        borderRadius: 23,
        borderColor: '#e4ebe4',
        borderWidth: 1,
      }}
    >
      {children}
    </View>
  );
}
function Row({ children }: { children: React.ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9, flexWrap: 'wrap' }}>
      {children}
    </View>
  );
}
function Btn({
  title,
  on,
  solid = false,
  icon,
}: {
  title: string;
  on: () => void;
  solid?: boolean;
  icon?: React.ReactNode;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={on}
      style={({ pressed }) => ({
        opacity: pressed ? 0.65 : 1,
        backgroundColor: solid ? green : mint,
        paddingHorizontal: 15,
        minHeight: 48,
        borderRadius: 16,
        alignItems: 'center',
        justifyContent: 'center',
        flexDirection: 'row',
        gap: 7,
        maxWidth: '100%',
      })}
    >
      {icon}
      <Text style={{ fontWeight: '700', color: solid ? 'white' : ink, flexShrink: 1 }}>{title}</Text>
    </Pressable>
  );
}
function Field({
  label,
  value,
  set,
  numeric = false,
  secret = false,
}: {
  label: string;
  value: string;
  set: (v: string) => void;
  numeric?: boolean;
  secret?: boolean;
}) {
  return (
    <View style={{ gap: 5, minWidth: 115, flexGrow: 1 }}>
      <Hint>{label}</Hint>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={set}
        autoCapitalize="none"
        secureTextEntry={secret}
        keyboardType={numeric ? 'decimal-pad' : label === 'Email' ? 'email-address' : 'default'}
        style={{
          color: ink,
          fontSize: 17,
          padding: 12,
          minHeight: 49,
          backgroundColor: paper,
          borderRadius: 14,
          borderWidth: 1,
          borderColor: '#dce6dc',
        }}
      />
    </View>
  );
}
export default function App() {
  const [session, setSession] = useState<Session | null>(null),
    [ready, setReady] = useState(false),
    [tools, showTools] = useState(false);
  const [email, setEmail] = useState(''),
    [pass, setPass] = useState(''),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    Secure.getItemAsync('session')
      .then((v) => {
        if (v) setSession(JSON.parse(v));
      })
      .catch(() => {})
      .finally(() => setReady(true));
  }, []);
  async function login(mode: string) {
    if (busy) return;
    setBusy(true);
    try {
      const { token, user } = await api<{ token: string; user: Session }>(null, 'auth/' + mode, 'POST', {
        email: email.trim(),
        password: pass,
      });
      const s = { token, email: user.email, id: user.id };
      await Secure.setItemAsync('session', JSON.stringify(s));
      setPass('');
      setEmail('');
      setSession(s);
    } catch (e) {
      Alert.alert('Sign in', error(e));
    } finally {
      setBusy(false);
    }
  }
  if (tools) return <Tools close={() => showTools(false)} />;
  return (
    <SafeAreaProvider>
      <SafeAreaView style={{ flex: 1, backgroundColor: paper }}>
        <StatusBar barStyle="dark-content" backgroundColor={paper} />
        {!ready ? (
          <ActivityIndicator />
        ) : session ? (
          <Diary
            key={session.id}
            s={session}
            tools={() => showTools(true)}
            logout={async () => {
              try {
                await api(session, 'auth/logout', 'POST');
              } catch {
                Alert.alert(
                  'Signed out locally',
                  'Server sign-out was not confirmed. The remote session can remain valid until expiry.',
                );
              }
              await Secure.deleteItemAsync('session');
              await silence().catch(() => {});
              setSession(null);
            }}
          />
        ) : (
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ padding: 22, gap: 22, paddingTop: 54 }}
          >
            <Utensils color={green} size={36} />
            <Text style={{ fontSize: 38, fontWeight: '800', letterSpacing: -1.7, color: ink }}>
              BiteLens
            </Text>
            <Title>What’s on your plate?</Title>
            <Hint>
              Scan a label, build a recipe or log your usual breakfast. Your diary follows your account.
            </Hint>
            <Card>
              <Field label="Email" value={email} set={setEmail} />
              <Field label="Password" value={pass} set={setPass} secret />
              <Hint>New account? Use at least 12 characters.</Hint>
              {busy ? (
                <ActivityIndicator />
              ) : (
                <>
                  <Btn title="Sign in" solid on={() => login('login')} />
                  <Btn title="Create account" on={() => login('register')} />
                </>
              )}
            </Card>
            <Btn title="Explore label tools without signing in" on={() => showTools(true)} />
          </ScrollView>
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
type Screen = 'Diary' | 'Add' | 'Trends' | 'More' | 'Edit' | 'Scan' | 'Recipe';
function Diary({ s, tools, logout }: { s: Session; tools: () => void; logout: () => Promise<void> }) {
  const [tab, setTab] = useState<Screen>('Diary'),
    [offset, setOffset] = useState(0),
    day = date(offset);
  const [meals, setMeals] = useState<Meal[]>([]),
    [recent, setRecent] = useState<Meal[]>([]),
    [stats, setStats] = useState<Stats>({ records: {}, energy: {} });
  const [pending, setPending] = useState(false),
    [notice, setNotice] = useState(''),
    [loaded, setLoaded] = useState(''),
    [query, setQuery] = useState(''),
    [code, setCode] = useState('');
  const [permission, request] = useCameraPermissions();
  const scroll = useRef<ScrollView>(null),
    version = useRef(0),
    lock = useRef(false);
  const [weight, setWeight] = useState(''),
    [water, setWater] = useState(''),
    [count, setCount] = useState(''),
    [goal, setGoal] = useState(''),
    [protein, setProtein] = useState(''),
    [time, setTime] = useState('19:30');
  const [parts, setParts] = useState<Food[]>([]),
    [name, setName] = useState(''),
    [output, setOutput] = useState(''),
    [recipeId, setRecipeId] = useState('');
  const [suggestions, setSuggestions] = useState<{ name: string; grams: number }[]>([]);
  const [draft, setDraft] = useState<Record<string, string>>({}),
    [editing, setEditing] = useState(false);
  const goals = stats.records.goals as { calories: number; protein: number } | undefined;
  const recipes = Object.entries(stats.records).filter(([id]) => id.length === 36) as [string, Recipe][];
  const move = (screen: Screen) => {
    setTab(screen);
    scroll.current?.scrollTo({ y: 0, animated: false });
  };
  async function run(fn: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setPending(true);
    setNotice('');
    try {
      await fn();
    } catch (e) {
      setNotice(error(e));
    } finally {
      lock.current = false;
      setPending(false);
    }
  }
  async function refresh() {
    const rev = ++version.current;
    await queue(s);
    const [today, history, overview] = await Promise.all([
      api<Meal[]>(s, 'diary?day=' + day),
      api<Meal[]>(s, 'diary?day=' + day + '&recent=1'),
      api<Stats>(s, 'tracker?end=' + day),
    ]);
    if (rev !== version.current) return;
    setMeals(today);
    setRecent(history);
    setStats(overview);
    setLoaded(day);
    const now = overview.records[day] as Checkin | undefined;
    setWeight(str(now?.weight));
    setWater(str(now?.water));
    setCount(str(now?.steps));
    const g = overview.records.goals as typeof goals;
    setGoal(str(g?.calories));
    setProtein(str(g?.protein));
  }
  useEffect(() => {
    run(refresh);
  }, [day]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (v) => {
      if (v === 'active' && tab === 'Diary') run(refresh);
    });
    return () => sub.remove();
  }, [day, tab === 'Diary']);
  function edit(f: Partial<Meal>, update = false) {
    const hour = new Date().getHours();
    setDraft({
      id: update ? f.id! : randomUUID(),
      name: f.name ?? '',
      grams: str(f.grams ?? 100),
      baseGrams: str(f.baseGrams ?? 100),
      slot: f.slot ?? (hour < 11 ? 'Breakfast' : hour < 15 ? 'Lunch' : hour < 18 ? 'Snack' : 'Dinner'),
      ...Object.fromEntries(keys.map((k) => [k, f[k] == null ? '' : String(f[k])])),
    });
    setEditing(update);
    move('Edit');
  }
  function barcode(raw: string) {
    const packaged = packages.find((v) => v.barcode === raw.trim());
    if (packaged) {
      edit({ ...packaged, grams: 100, baseGrams: 100 });
      return;
    }
    const p = INDIAN_PRODUCTS_CATALOG.find((v) => v.barcode === raw.trim());
    if (!p || !/^\d+g$/.test(p.servingSize)) {
      setNotice('No matching gram-based label. Enter package values manually.');
      edit({});
      return;
    }
    const g = parseFloat(p.servingSize);
    edit({ ...p, grams: g, baseGrams: g });
  }
  async function save() {
    const m: Meal = {
      ...draft,
      id: draft.id,
      name: draft.name.trim(),
      slot: draft.slot,
      day,
      grams: +draft.grams,
      baseGrams: +draft.baseGrams,
      calories: +draft.calories,
      protein: draft.protein === '' ? null : +draft.protein,
      carbs: draft.carbs === '' ? null : +draft.carbs,
      fat: draft.fat === '' ? null : +draft.fat,
    };
    if (
      !m.name ||
      m.name.length > 120 ||
      !draft.calories.trim() ||
      ![m.grams, m.baseGrams].every((n) => n >= 0.1 && n <= 10000) ||
      keys.some(
        (k) =>
          m[k] != null &&
          (!Number.isFinite(m[k]) || m[k]! < 0 || m[k]! > m.baseGrams * (k === 'calories' ? 10 : 1)),
      )
    )
      throw Error('Check the name, grams and label values.');
    if (editing) await api(s, 'diary/' + m.id, 'PUT', m);
    else if (await queue(s, m)) {
      move('Diary');
      setNotice('Saved on this phone. Pull down to retry sync.');
      return;
    }
    move('Diary');
    await refresh();
  }
  const totals = keys.map((k) =>
    meals.some((m) => m[k] == null)
      ? null
      : round(meals.reduce((a, m) => a + (m[k]! * m.grams) / m.baseGrams, 0)),
  );
  const week = Array.from({ length: 7 }, (_, i) => date(offset + i - 6));
  const max = Math.max(1, ...Object.values(stats.energy));
  const match = foods.filter((f) => f.name.toLowerCase().includes(query.trim().toLowerCase()));
  const input = (k: string, label: string) => (
    <Field
      key={k}
      label={label}
      numeric={k !== 'name'}
      value={draft[k] ?? ''}
      set={(v) => setDraft({ ...draft, [k]: v })}
    />
  );
  function choosePhoto(camera: boolean) {
    Alert.alert(
      'Estimate a meal',
      'Send a resized meal photo to your configured vision service? Review all estimates before saving.',
      [
        { text: 'Cancel' },
        { text: 'Continue', onPress: () => run(async () => setSuggestions(await photo(s, camera))) },
      ],
    );
  }
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View
        style={{
          paddingHorizontal: 19,
          paddingVertical: 12,
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <Text style={{ fontSize: 23, color: ink, fontWeight: '800', letterSpacing: -1 }}>BiteLens</Text>
        {pending ? <ActivityIndicator color={green} /> : <Text style={{ color: muted }}>{day}</Text>}
      </View>
      {!!notice && (
        <Pressable onPress={() => setNotice('')}>
          <Text
            accessibilityRole="alert"
            style={{ backgroundColor: '#fff1d7', color: '#734916', padding: 14 }}
          >
            {notice} ×
          </Text>
        </Pressable>
      )}
      <ScrollView
        ref={scroll}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          tab === 'Diary' ? (
            <RefreshControl refreshing={pending} onRefresh={() => run(refresh)} />
          ) : undefined
        }
        contentContainerStyle={{ gap: 15, paddingHorizontal: 16, paddingBottom: 32 }}
      >
        {(tab === 'Diary' || tab === 'Trends') && (
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Pressable
              accessibilityLabel="Previous day"
              disabled={pending}
              style={{ padding: 12 }}
              onPress={() => setOffset(offset - 1)}
            >
              <ChevronLeft color={ink} />
            </Pressable>
            <Pressable onPress={() => !pending && setOffset(0)}>
              <Title>{offset === 0 ? 'Today' : offset === -1 ? 'Yesterday' : day}</Title>
            </Pressable>
            <Pressable
              accessibilityLabel="Next day"
              style={{ padding: 12 }}
              disabled={pending || offset === 0}
              onPress={() => setOffset(offset + 1)}
            >
              <ChevronRight color={offset === 0 ? '#b5c7ba' : ink} />
            </Pressable>
          </View>
        )}
        {tab === 'Diary' && (
          <>
            {loaded === day ? (
              <View style={{ backgroundColor: ink, borderRadius: 28, padding: 22, gap: 16 }}>
                <Text style={{ color: '#c6e6cb', fontWeight: '600' }}>ENERGY LOGGED</Text>
                <Text style={{ fontSize: 36, fontWeight: '700', color: 'white' }}>
                  {totals[0]}{' '}
                  <Text style={{ fontSize: 16 }}>{goals ? '/ ' + goals.calories + ' ' : ''}kcal</Text>
                </Text>
                {goals && (
                  <View style={{ height: 7, backgroundColor: '#446756', borderRadius: 5 }}>
                    <View
                      style={{
                        height: 7,
                        width: (Math.min(100, (100 * totals[0]!) / goals.calories) +
                          '%') as `${number}%`,
                        backgroundColor: '#bce598',
                        borderRadius: 5,
                      }}
                    />
                  </View>
                )}
                <Row>
                  {['Protein', 'Carbs', 'Fat'].map((k, i) => (
                    <View key={k} style={{ flexGrow: 1 }}>
                      <Text style={{ color: '#c6e6cb' }}>{k}</Text>
                      <Text style={{ color: 'white', fontWeight: '700', fontSize: 17 }}>
                        {totals[i + 1] ?? '—'} g
                      </Text>
                    </View>
                  ))}
                </Row>
                {totals.includes(null) && (
                  <Text style={{ color: 'white' }}>— Missing a label value</Text>
                )}
              </View>
            ) : (
              <Hint>Pull down to sync. You can queue new meals while offline.</Hint>
            )}
            <Btn title="Log a meal" icon={<Plus color="white" />} solid on={() => move('Add')} />
            <Row>
              <Btn icon={<ScanBarcode color={ink} />} title="Barcode" on={() => move('Scan')} />
              <Btn
                icon={<Camera color={ink} />}
                title="Photo"
                on={() => {
                  move('Add');
                  choosePhoto(true);
                }}
              />
            </Row>
            {loaded === day && (
              <>
                <Title>Your meals</Title>
                {!meals.length && (
                  <Hint>No meals yet. Try searching for roti or scanning a package.</Hint>
                )}
                {meals.map((m) => (
                  <Card key={m.id}>
                    <Hint>
                      {m.slot} · {m.grams} g
                    </Hint>
                    <Title>{m.name}</Title>
                    <Hint>{round((m.calories * m.grams) / m.baseGrams)} kcal</Hint>
                    <Row>
                      <Btn title="Edit" on={() => edit(m, true)} />
                      <Btn title="Repeat" on={() => edit(m)} />
                      <Btn
                        title="Remove"
                        on={() =>
                          Alert.alert('Remove ' + m.name + '?', undefined, [
                            { text: 'Keep' },
                            {
                              text: 'Remove',
                              onPress: () =>
                                run(async () => {
                                  await api(s, 'diary/' + m.id, 'DELETE');
                                  await refresh();
                                }),
                            },
                          ])
                        }
                      />
                    </Row>
                  </Card>
                ))}
              </>
            )}
          </>
        )}
        {tab === 'Add' && (
          <>
            <Title>Add food</Title>
            <Field label="Search foods" value={query} set={setQuery} />
            <Row>
              <Btn title="Manual" on={() => edit({})} />
              <Btn title="Photo library" on={() => choosePhoto(false)} />
              <Btn title="Build recipe" on={() => move('Recipe')} />
            </Row>
            {suggestions.map((f, i) => (
              <Btn
                key={i}
                title={'Review estimate · ' + f.name + ' ' + f.grams + ' g'}
                on={() =>
                  edit({ ...foods.find((x) => x.name.toLowerCase() === f.name.toLowerCase()), ...f })
                }
              />
            ))}
            {!query && recent.length > 0 && (
              <>
                <Title>Log again</Title>
                <Row>
                  {recent
                    .filter((f, i) => recent.findIndex((x) => x.name === f.name) === i)
                    .slice(0, 5)
                    .map((f) => (
                      <Btn key={f.id} title={f.name} on={() => edit(f)} />
                    ))}
                </Row>
              </>
            )}
            {recipes.map(([id, r]) => (
              <Card key={id}>
                <Title>{r.name}</Title>
                <Row>
                  <Btn title="Log portion" solid on={() => edit(blend(r))} />
                  <Btn
                    title="Edit recipe"
                    on={() => {
                      setRecipeId(id);
                      setName(r.name);
                      setOutput(str(r.yield));
                      setParts(r.parts);
                      move('Recipe');
                    }}
                  />
                </Row>
              </Card>
            ))}
            <Hint>Approximate values. Adjust for ingredients and oil.</Hint>
            {match.map((f) => (
              <Btn key={f.name} title={f.name + '  ·  ' + f.grams + ' g'} on={() => edit(f)} />
            ))}
          </>
        )}
        {tab === 'Scan' && (
          <>
            <Title>Scan a barcode</Title>
            {permission?.granted ? (
              <CameraView
                style={{ height: 270 }}
                barcodeScannerSettings={{ barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e'] }}
                onBarcodeScanned={({ data }) => barcode(data)}
              />
            ) : (
              <Btn title="Allow camera" on={() => request()} />
            )}
            <Field label="Barcode digits" numeric value={code} set={setCode} />
            <Btn title="Find product" solid on={() => barcode(code)} />
          </>
        )}
        {tab === 'Edit' && (
          <Card>
            <Title>{editing ? 'Edit meal' : 'Review portion'}</Title>
            {input('name', 'Food')}
            <Row>
              {['Breakfast', 'Lunch', 'Dinner', 'Snack'].map((k) => (
                <Btn
                  key={k}
                  title={k}
                  solid={draft.slot === k}
                  on={() => setDraft({ ...draft, slot: k })}
                />
              ))}
            </Row>
            {input('grams', 'Portion eaten (g)')}
            <Row>
              {[0.5, 1, 1.5, 2].map((n) => (
                <Btn
                  key={n}
                  title={n + '×'}
                  on={() => setDraft({ ...draft, grams: str(n * Number(draft.baseGrams)) })}
                />
              ))}
            </Row>
            <Title>
              {draft.calories && +draft.baseGrams > 0
                ? round((+draft.calories * +draft.grams) / +draft.baseGrams) + ' kcal'
                : 'Enter energy below'}
            </Title>
            <Btn title="Save meal" solid on={() => run(save)} />
            <Hint>Verify estimates. Leave unknown macros empty.</Hint>
            {input('baseGrams', 'Nutrition per (g)')}
            {keys.map((k) => input(k, k === 'calories' ? 'Energy (kcal)' : k + ' (g)'))}
            <Btn title="Save meal" solid on={() => run(save)} />
          </Card>
        )}
        {tab === 'Recipe' && (
          <Card>
            <Title>Recipe builder</Title>
            {!!recipeId && (
              <Btn
                title="Delete recipe"
                on={() =>
                  Alert.alert('Delete recipe?', 'Meals already logged will stay in your diary.', [
                    { text: 'Cancel' },
                    {
                      text: 'Delete',
                      onPress: () =>
                        run(async () => {
                          await api(s, 'tracker/' + recipeId, 'DELETE');
                          setRecipeId('');
                          setName('');
                          setOutput('');
                          setParts([]);
                          move('Add');
                          await refresh();
                        }),
                    },
                  ])
                }
              />
            )}
            <Btn
              title="Start fresh"
              on={() => {
                setRecipeId('');
                setName('');
                setOutput('');
                setParts([]);
                setQuery('');
              }}
            />
            <Field label="Recipe name" value={name} set={setName} />
            <Field label="Final cooked weight (g)" numeric value={output} set={setOutput} />
            {parts.map((f, i) => (
              <View key={i}>
                <Field
                  label={f.name + ' (g)'}
                  numeric
                  value={String(f.grams || '')}
                  set={(v) => setParts(parts.map((x, j) => (j === i ? { ...x, grams: +v } : x)))}
                />
                <Btn title="Remove ingredient" on={() => setParts(parts.filter((_, j) => j !== i))} />
              </View>
            ))}
            <Btn
              title="Save recipe"
              solid
              on={() =>
                run(async () => {
                  const r = { name, parts, yield: +output };
                  blend(r);
                  await api(s, 'tracker/' + (recipeId || randomUUID()), 'PUT', r);
                  setParts([]);
                  setRecipeId('');
                  setName('');
                  setOutput('');
                  setQuery('');
                  move('Add');
                  await refresh();
                })
              }
            />
            <Field label="Find ingredient" value={query} set={setQuery} />
            {match.map((f) => (
              <Btn
                key={f.name}
                title={'+ ' + f.name}
                on={() => {
                  setParts([...parts, f]);
                  setQuery('');
                  scroll.current?.scrollTo({ y: 0 });
                }}
              />
            ))}
          </Card>
        )}
        {tab === 'Trends' && loaded === day && (
          <>
            <Card>
              <Title>Last 7 days</Title>
              <Hint>Energy logged · kcal</Hint>
              {week.map((d) => (
                <View key={d} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Text style={{ width: 50, color: ink }}>{d.slice(5)}</Text>
                  <View style={{ flex: 1, backgroundColor: mint, borderRadius: 8 }}>
                    <View
                      style={{
                        height: 13,
                        width: `${((stats.energy[d] || 0) * 100) / max}%`,
                        backgroundColor: green,
                        borderRadius: 8,
                      }}
                    />
                  </View>
                  <Text style={{ width: 52, textAlign: 'right', color: ink }}>
                    {stats.energy[d] ?? '—'}
                  </Text>
                </View>
              ))}
              <Hint>Weight · kg</Hint>
              {week.map((d) => {
                const v = stats.records[d] as Checkin;
                return v?.weight ? (
                  <Text key={d}>
                    {d} {v.weight} kg
                  </Text>
                ) : null;
              })}
              {goals?.protein ? (
                <Hint>
                  Protein logged · {totals[1] ?? '—'} / {goals.protein} g
                </Hint>
              ) : null}
            </Card>
            <Card>
              <Title>Daily check-in</Title>
              <Field label="Weight (kg)" numeric value={weight} set={setWeight} />
              <Field label="Water (ml)" numeric value={water} set={setWater} />
              <Btn title="+ 250 ml" on={() => setWater(String(+water + 250))} />
              <Field label="Steps" numeric value={count} set={setCount} />
              {Platform.OS === 'android' && (
                <Btn
                  title="Read steps from Health Connect"
                  on={() =>
                    Alert.alert(
                      'Import steps?',
                      'Read the selected day’s total from connected devices. Nothing is written to Health Connect. Save the check-in to upload that total to your account.',
                      [
                        { text: 'Cancel' },
                        {
                          text: 'Import',
                          onPress: () =>
                            run(async () => {
                              setCount(String(await steps(day)));
                            }),
                        },
                      ],
                    )
                  }
                />
              )}
              <Hint>Review steps before saving to your account.</Hint>
              <Btn
                title="Save check-in"
                solid
                on={() =>
                  run(async () => {
                    if ([water, weight, count].some((n) => !Number.isFinite(+n)))
                      throw Error('Enter numbers only.');
                    await api(s, 'tracker/' + day, 'PUT', {
                      water: +water,
                      weight: weight ? +weight : null,
                      steps: count ? +count : null,
                    });
                    await refresh();
                    setNotice('Check-in saved.');
                  })
                }
              />
            </Card>
          </>
        )}
        {tab === 'More' && (
          <>
            <Title>Settings</Title>
            <Card>
              <Hint>{s.email}</Hint>
              <Btn title="Sign out" on={() => run(logout)} />
              <Hint>Unsynced additions stay on this phone until you sign back in.</Hint>
            </Card>
            <Card>
              <Title>Daily targets</Title>
              <Field label="Energy (kcal)" numeric value={goal} set={setGoal} />
              <Field label="Protein (g)" numeric value={protein} set={setProtein} />
              <Btn
                title="Save targets"
                solid
                on={() =>
                  run(async () => {
                    await api(s, 'tracker/goals', 'PUT', { calories: +goal, protein: +protein });
                    await refresh();
                    setNotice('Targets saved.');
                  })
                }
              />
            </Card>
            <Card>
              <Title>Meal reminder</Title>
              <Field label="Local time (HH:MM)" value={time} set={setTime} />
              <Row>
                <Btn
                  title="Set daily"
                  on={() =>
                    run(async () => {
                      await remind(time);
                      setNotice('Reminder set for ' + time);
                    })
                  }
                />
                <Btn
                  title="Turn off"
                  on={() =>
                    run(async () => {
                      await silence();
                      setNotice('Reminder off.');
                    })
                  }
                />
              </Row>
            </Card>
            <Btn title="Label tools and calculators" on={tools} />
          </>
        )}
      </ScrollView>
      <View
        style={{
          flexDirection: 'row',
          backgroundColor: 'white',
          paddingVertical: 9,
          borderTopWidth: 1,
          borderColor: '#e1e9df',
        }}
      >
        {(['Diary', 'Add', 'Scan', 'Trends', 'More'] as const).map((v, i) => {
          const Icon = [BookOpen, Plus, ScanBarcode, ChartNoAxesColumn, Settings2][i];
          return (
            <Pressable
              key={v}
              accessibilityRole="tab"
              accessibilityState={{ selected: v === tab }}
              disabled={pending}
              onPress={() => move(v)}
              style={{
                flex: 1,
                alignItems: 'center',
                gap: 4,
                paddingVertical: 6,
                borderRadius: 17,
                backgroundColor: tab === v ? mint : 'white',
              }}
            >
              <Icon color={v === tab ? green : muted} size={23} />
              <Text style={{ fontSize: 12, color: ink, fontWeight: v === tab ? '800' : '500' }}>
                {v}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </KeyboardAvoidingView>
  );
}
