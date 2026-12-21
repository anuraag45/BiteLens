// Run with TEST_API targeting a disposable local database. Only device APIs are stubbed.
const ts = require('typescript'),
  fs = require('node:fs'),
  assert = require('node:assert/strict');
const React = require('react'),
  { create, act } = require('react-test-renderer');
const { randomUUID } = require('node:crypto');
const test = require('node:test');
const modules = new Map();
const secure = new Map();
const failures = [];
const mocks = {
  'react-native': new Proxy(
    {
      Platform: { OS: 'android' },
      AppState: { addEventListener: () => ({ remove() {} }) },
      Alert: { alert: (...args) => failures.push(args) },
    },
    { get: (o, key) => o[key] ?? key },
  ),
  'react-native-safe-area-context': { SafeAreaProvider: 'Provider', SafeAreaView: 'SafeAreaView' },
  'expo-camera': { useCameraPermissions: () => [null, () => {}], CameraView: 'Camera' },
  'expo-secure-store': {
    getItemAsync: async (k) => secure.get(k),
    setItemAsync: async (k, v) => secure.set(k, v),
    deleteItemAsync: async (k) => secure.delete(k),
  },
  'expo-crypto': { randomUUID },
  'lucide-react-native': new Proxy({}, { get: () => 'Icon' }),
  './Tools': { Tools: 'Tools' },
  './src/services/device': { silence: async () => {} },
};
function load(file) {
  if (mocks[file]) return mocks[file];
  if (file.endsWith('.json') || !file.startsWith('.')) return require(file);
  if (modules.has(file)) return modules.get(file);
  const src = fs.readFileSync(__dirname + '/' + file + (file === './App' ? '.tsx' : '.ts'), 'utf8');
  const code = ts.transpileModule(src, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.React,
      esModuleInterop: true,
    },
  }).outputText;
  const values = {};
  new Function('require', 'exports', code)(load, values);
  modules.set(file, values);
  return values;
}
test(
  'native registration, barcode, offline queue, retry, totals and logout',
  { skip: !process.env.TEST_API },
  async () => {
    global.__DEV__ = true;
    process.env.EXPO_PUBLIC_API_URL = process.env.TEST_API;
    const App = load('./App').default;
    let view;
    const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    async function change(fn) {
      await act(async () => {
        fn();
        await pause(15);
      });
    }
    const nodes = (type) => view.root.findAllByType(type);
    const label = (type, key) => nodes(type).find((n) => n.props.accessibilityLabel === key);
    const tap = (key) => change(() => label('Pressable', key).props.onPress());
    const field = (key, value) => change(() => label('TextInput', key).props.onChangeText(value));
    const tab = (k) =>
      change(() =>
        nodes('Pressable')
          .filter((n) => n.props.accessibilityRole === 'tab')
          [k].props.onPress(),
      );
    const waitFor = async (predicate) => {
      for (let i = 0; i < 120; i++) {
        if (predicate()) return;
        await change(() => {});
      }
      assert.fail('Timed out ' + JSON.stringify(failures));
    };
    await change(() => (view = create(React.createElement(App))));
    await field('Email', randomUUID() + '@example.org');
    await field('Password', randomUUID());
    await tap('Create account');
    await waitFor(() => label('Pressable', 'Log a meal') && !nodes('ActivityIndicator').length);
    await tab(2);
    await field('Barcode digits', '8901491101837');
    await tap('Find product');
    await field('Portion eaten (g)', '25');
    const real = global.fetch;
    global.fetch = async () => {
      throw Error('offline');
    };
    try {
      await tap('Save meal');
    } finally {
      global.fetch = real;
    }
    assert.ok([...secure.keys()].some((k) => k.startsWith('pending.') && k.split('.').length === 3));
    await change(() => nodes('ScrollView')[0].props.refreshControl.props.onRefresh());
    await waitFor(() => label('Pressable', 'Repeat'));
    assert.ok(nodes('Text').some((n) => n.children.includes('139.5')));
    assert.equal([...secure.keys()].filter((k) => k.split('.').length === 3).length, 0);
    await tab(4);
    await tap('Sign out');
    await waitFor(() => label('Pressable', 'Create account'));
    assert.equal(secure.has('session'), false);
    assert.deepEqual(failures, []);
    view.unmount();
  },
);
