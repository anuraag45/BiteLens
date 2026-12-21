import {MealScan} from './MealScan.jsx';
import packages from '../../mobile/src/data/packages.json';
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
} from './platform.jsx';
import { SafeAreaProvider, SafeAreaView } from './platform.jsx';
import { ScanPanel, Notice } from './platform.jsx';
import * as Secure from './store.js';
const randomUUID=()=>crypto.randomUUID();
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
} from 'lucide-react';
import { api, queue, Session, Stats, Checkin, Meal } from '../../mobile/src/api/diary';
import { foods, Food, Recipe, keys, blend } from '../../mobile/src/data/foods';
import { INDIAN_PRODUCTS_CATALOG } from '../../mobile/src/data/catalog';
const silence=async()=>{};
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
const error = (e:unknown)=>e instanceof SyntaxError?'Unexpected response. Reload your diary.':e instanceof TypeError?'Check your connection and try again.':e instanceof Error?e.message:'Please retry.';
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
  const [accountError, setAccountError] = useState('');
  const [email, setEmail] = useState(''),
    [pass, setPass] = useState(''),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    Secure.getItemAsync('session')
      .then((v) => {
        if (v) setSession(JSON.parse(v));
      })
      .catch(() => setAccountError("Could not restore the session. Sign in again."))
      .finally(() => setReady(true));
  }, []);
  async function login(mode: string) {
    if (busy) return;
    setAccountError('');
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))return setAccountError('Enter an email address like name@example.com.')
    if(!pass)return setAccountError('Enter your password.')
    if(mode==='register'&&pass.length<12)return setAccountError('Use at least 12 characters for your new password.')
    if(new TextEncoder().encode(pass).length>72)return setAccountError('Shorten your password to 72 bytes or less.')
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
      setAccountError(error(e));
    } finally {
      setBusy(false);
    }
  }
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
              <Notice message={accountError} clear={()=>setAccountError('')}/><Hint>New account? Use at least 12 characters.</Hint>
              {busy ? (
                <ActivityIndicator />
              ) : (
                <>
                  <Btn title="Sign in" solid on={() => login('login')} />
                  <Btn title="Create account" on={() => login('register')} />
                </>
              )}
            </Card>
            <Hint>Phone test · Use sample data and a new test password.</Hint>
          </ScrollView>
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
type Screen = 'Diary' | 'Add' | 'Trends' | 'More' | 'Edit' | 'Scan' | 'Recipe' | 'Photo';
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
    [labelCode,setLabelCode]=useState(''),[labelSource,setLabelSource]=useState('');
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
  const [draft, setDraft] = useState<Record<string, string>>({}),
    [editing, setEditing] = useState(false);
  const goals = stats.records.goals as { calories: number; protein: number } | undefined;
  const recipes = Object.entries(stats.records).filter(([id]) => id.length === 36) as [string, Recipe][];
  const move = (screen: Screen) => {
    setNotice('');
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
  async function afterWrite(message){
    try{await refresh();setNotice(message)}
    catch(e){setNotice(message+' Could not refresh. '+error(e))}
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
  function edit(f: Partial<Meal>, update = false,code='',source='') {
    setLabelCode(code);setLabelSource(source);
    const hour = new Date().getHours();
    setDraft({
      id: update ? f.id! : randomUUID(),
      name: f.name ?? '',
      fibre: f.fibre == null ? '' : String(f.fibre),
      grams: str(f.grams ?? 100),
      baseGrams: str(f.baseGrams ?? 100),
      slot: f.slot ?? (hour < 11 ? 'Breakfast' : hour < 15 ? 'Lunch' : hour < 18 ? 'Snack' : 'Dinner'),
      ...Object.fromEntries(keys.map((k) => [k, f[k] == null ? '' : String(f[k])])),
    });
    setEditing(update);
    move('Edit');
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
      fibre: draft.fibre === '' ? null : +draft.fibre,
      fat: draft.fat === '' ? null : +draft.fat,
    };
    if (!m.name)throw Error('Enter a food name before saving.')
    if(m.name.length>120)throw Error('Shorten the food name to 120 characters.')
    if(!(m.grams>=0.1&&m.grams<=10000))throw Error('Enter a portion between 0.1 and 10,000 g.')
    if(!(m.baseGrams>=0.1&&m.baseGrams<=10000))throw Error('Enter the weight the nutrition values refer to, such as 100 g.')
    if(!draft.calories.trim()||!(m.calories>=0&&m.calories<=m.baseGrams*10))throw Error('Enter the energy in kcal for the label weight. Check that you used kcal, not kJ.')
    for(const k of ['protein','carbs','fat','fibre'] as const)if(m[k]!=null&&!(m[k]>=0&&m[k]<=m.baseGrams))throw Error('Check '+k+'. Enter 0 to '+m.baseGrams+' g or leave it blank.')
    let storageWarning=''
    if(labelCode){
      const {name,grams,baseGrams,calories,protein,carbs,fat}=m
      try{await Secure.setItemAsync('label.'+s.id+'.'+labelCode, JSON.stringify({name,grams,baseGrams,calories,protein,carbs,fat}))}
      catch{storageWarning=' The label could not be saved on this phone.'}
    }
    if (editing) await api(s, 'diary/' + m.id, 'PUT', m);
    else if (await queue(s, m)) {
      move('Diary');
      setNotice('Saved on this phone. Tap Sync now to retry. If your session expired, sign in again.'+storageWarning);
      return;
    }
    move('Diary');
    await afterWrite('Meal saved.'+storageWarning);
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
      <Notice message={notice} clear={()=>setNotice('')} action={notice.includes('Session expired')?()=>run(logout):notice.includes('connection')||notice.includes('timed out')?()=>run(refresh):null} actionTitle={notice.includes('Session expired')?'Return to sign in':'Retry sync'}/>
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
              <Hint>Tap Sync now to sync. You can queue new meals while offline.</Hint>
            )}
            <Btn title="Log a meal" icon={<Plus color="white" />} solid on={() => move('Add')} />
            <Row>
              <Btn icon={<ScanBarcode color={ink} />} title="Barcode" on={() => move('Scan')} />
              <Btn title="Sync now" on={()=>run(async()=>{await refresh();setNotice("Synced with your account.")})} />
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
                    {m.fibre!=null&&<Hint>Fibre · {round(m.fibre*m.grams/m.baseGrams)} g</Hint>}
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
                                  await afterWrite('Meal removed.');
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
              <Btn title="Build recipe" on={() => move('Recipe')} />
            </Row>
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
        {tab==='Photo'&&<MealScan key={s.id} session={s} day={day} manual={()=>move('Add')} save={async meal=>{
          const waiting=await queue(s,meal)
          move('Diary')
          if(waiting)setNotice('Saved on this phone. Tap Sync now to retry.')
          else await afterWrite('Meal saved.')
        }}/>}
        {tab==='Scan'&&<ScanPanel owner={s.id} packages={packages} catalog={INDIAN_PRODUCTS_CATALOG} open={(food,key,source)=>edit(food,false,key,source)}/>}
        {tab === 'Edit' && (
          <Card>
            <Title>{editing ? 'Edit meal' : 'Review portion'}</Title>
            {labelSource&&<Hint>{labelSource}</Hint>}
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
            {[...keys,'fibre'].map((k) => input(k, k === 'calories' ? 'Energy (kcal)' : k + ' (g)'))}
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
                          await afterWrite('Recipe deleted.');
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
                  if(!name.trim()||name.length>120)throw Error('Enter a recipe name of up to 120 characters.')
                  if(!parts.length)throw Error('Choose at least one ingredient below.')
                  if(parts.length>60)throw Error('Use 60 ingredients or fewer.')
                  if(parts.some(p=>!(p.grams>0&&p.grams<=10000)))throw Error('Each ingredient needs a weight above zero and up to 10,000 g.')
                  if(!(+output>0&&+output<=10000))throw Error('Enter the total cooked weight in grams, up to 10,000.')
                  const r = { name, parts, yield: +output };
                  blend(r);
                  await api(s, 'tracker/' + (recipeId || randomUUID()), 'PUT', r);
                  setParts([]);
                  setRecipeId('');
                  setName('');
                  setOutput('');
                  setQuery('');
                  move('Add');
                  await afterWrite('Recipe saved.');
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
        {tab==='Trends'&&loaded!==day&&!pending&&<Btn title="Reload trends" on={()=>run(refresh)}/>}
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
              <Hint>Review steps before saving to your account.</Hint>
              <Btn
                title="Save check-in"
                solid
                on={() =>
                  run(async () => {
                    if(weight&&!(+weight>0&&+weight<=1000))throw Error('Enter your weight in kg or leave it blank.')
                    if(!Number.isInteger(+water)||+water<0||+water>30000)throw Error('Enter water as whole millilitres, from 0 to 30,000.')
                    if(!Number.isInteger(+count)||+count<0||+count>500000)throw Error('Enter a whole step count from 0 to 500,000.')
                    await api(s, 'tracker/' + day, 'PUT', {
                      water: +water,
                      weight: weight ? +weight : null,
                      steps: count ? +count : null,
                    });
                    await afterWrite('Check-in saved.');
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
                    if(!Number.isInteger(+goal)||+goal<1||+goal>20000)throw Error('Enter an energy target from 1 to 20,000 kcal.')
                    if(!Number.isInteger(+protein)||+protein<0||+protein>1000)throw Error('Enter a whole protein target from 0 to 1,000 g.')
                    await api(s, 'tracker/goals', 'PUT', { calories: +goal, protein: +protein });
                    await afterWrite('Targets saved.');
                  })
                }
              />
            </Card>
<Hint>Phone test · Manual step entry. Health Connect and reminders are available only in the separate native project.</Hint>          </>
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
        {(['Diary', 'Add', 'Photo', 'Trends', 'More'] as const).map((v, i) => {
          const Icon = [BookOpen, Plus, Camera, ChartNoAxesColumn, Settings2][i];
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
                backgroundColor: v==='Photo'?green:tab === v ? mint : 'white',
              }}
            >
              <Icon color={v==="Photo"?"white":v === tab ? green : muted} size={23} />
              <Text style={{ fontSize: 12, color: v==="Photo"?"white":ink, fontWeight: v === tab ? '800' : '500' }}>
                {v==="Photo"?"Scan Meal":v}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </KeyboardAvoidingView>
  );
}

import {createRoot} from 'react-dom/client';createRoot(document.getElementById('root')).render(<App/>);
