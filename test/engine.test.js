import test from 'node:test';
import assert from 'node:assert/strict';
import { createUpdateEngine, createUpdateState } from '../engine.js';

const bundle = (name, extra = {}) => ({
  name, version: '1.0.0', source: `${name}@^1.0.0`, enabled: true,
  installed: true, availability: 'profile', removable: true, ...extra,
});
const outcome = extra => ({ changed: true, application: 'applied', stage: 'install', ...extra });
const manifest = name => ({ name, version: '2.0.0', dsh: { bundle: 'patch.yml' }, engines: { dsh: '>=0.2.0' } });

function fixture(initial = [bundle('alpha')], dependencies = {}) {
  let bundles = structuredClone(initial);
  const calls = [];
  const manager = {
    async listBundles() { return structuredClone(bundles); },
    async removeBundle(name) {
      calls.push(['remove', name]);
      bundles = bundles.filter(item => item.name !== name);
      return outcome({ stage: 'remove', target: name });
    },
    async installBundle(spec, options) {
      calls.push(['install', spec, options]);
      const name = spec.slice(0, spec.lastIndexOf('@'));
      bundles = bundles.filter(item => item.name !== name);
      bundles.push(bundle(name, { version: '2.0.0', source: spec, enabled: options.enabled }));
      return outcome({ bundle: name, version: '2.0.0', target: spec });
    },
  };
  const engine = createUpdateEngine({
    manager, runtimeVersion: '0.3.0-rc.2', selfName: 'updater',
    market: market(initial.filter(({ name, source }) => source === `${name}@^1.0.0`).map(({ name }) => ({
      name, defaultVersion: '2.0.0', versions: [{
        ...release('2.0.0'), install: { spec: `${name}@2.0.0` },
      }],
    }))),
    ...dependencies,
  });
  return { engine, manager, calls, change: value => { bundles = structuredClone(value); } };
}

const release = (version, options = {}) => ({
  version, install: { spec: `alpha@${version}`, registry: 'https://private.example' },
  compatibility: { compatible: true }, ...options,
});
const entry = (versions, defaultVersion = versions[0].version) => ({ name: 'alpha', versions, defaultVersion });
function market(entries) {
  const requests = [];
  return {
    requests,
    listIndexes: () => [{ url: 'https://market.example/index.json' }],
    async search(url, query) {
      requests.push({ url, query });
      return { fetchedAt: 1234, entries, nextOffset: null };
    },
  };
}

const nativeRelease = (version, extra = {}) => ({ version, bundle: true, prerelease: false, tags: [], ...extra });
const versionList = (versions = [nativeRelease('2.0.0')]) => ({
  status: 'listed', installed: '1.0.0', registry: 'https://private.example', versions,
});
function nativeFixture(dependencies = {}, initial = [bundle('alpha', { update: 'registry', enabled: false })]) {
  const f = fixture(initial, dependencies);
  f.manager.listVersions = async () => versionList();
  f.manager.updateBundle = async (name, version, options) => {
    f.calls.push(['update', name, version, options]);
    const installed = await f.manager.listBundles();
    f.change(installed.map(item => item.name === name ? { ...item, version } : item));
    return { from: '1.0.0', to: version, step: 'install', result: outcome({ bundle: name, version }) };
  };
  return f;
}

test('native update delegates to the manager and preserves disabled state without remove/install', async () => {
  const f = nativeFixture();
  const check = await f.engine.check();
  assert.equal(check.items[0].support, 'native');
  const result = await f.engine.start({ generation: check.generation, names: ['alpha'] });
  assert.equal(result.items[0].state, 'succeeded');
  assert.equal(result.items[0].retryable, false);
  assert.equal(f.calls.length, 1);
  assert.deepEqual(f.calls[0].slice(0, 3), ['update', 'alpha', '2.0.0']);
  assert.equal(f.calls[0][3].registry, 'https://private.example');
  assert.equal(typeof f.calls[0][3].requestId, 'string');
  assert.equal((await f.manager.listBundles())[0].enabled, false);
});

for (const [runtimeVersion, capability] of [
  ['0.3.0-rc.2', { update: 'registry' }],
]) {
  test(`npm bundles without a market entry check, update and retry natively on ${runtimeVersion}`, async () => {
    const name = '@example/plugin';
    const f = nativeFixture({ market: undefined, runtimeVersion }, [bundle(name, { ...capability, enabled: false })]);
    f.manager.listVersions = async requested => {
      f.calls.push(['versions', requested]);
      return versionList();
    };
    const check = await f.engine.check();
    assert.equal(check.items[0].support, 'native');
    assert.equal(check.items[0].state, 'ready');
    assert.equal(check.items[0].target.origin, 'native');
    const update = f.manager.updateBundle;
    f.manager.updateBundle = async () => ({
      from: '1.0.0', to: '2.0.0', step: 'install',
      result: outcome({ application: 'failed', error: { code: 'install-failed' } }),
      restore: outcome({ bundle: name, version: '1.0.0' }),
    });
    const failed = await f.engine.start({ generation: check.generation, names: [name] });
    assert.equal(failed.items[0].state, 'restored');
    assert.equal(failed.items[0].retryable, true);
    f.manager.updateBundle = update;
    assert.equal((await f.engine.retry()).items[0].state, 'succeeded');
    assert.deepEqual(f.calls.map(call => call.slice(0, 2)), [['versions', name], ['update', name]]);
    assert.equal(f.calls[1][3].registry, 'https://private.example');
    assert.equal((await f.manager.listBundles())[0].enabled, false);
  });
}

test('native-only checks do not query markets; mixed checks survive market index and search failures', async () => {
  const unusedMarket = {
    listIndexes() { assert.fail('native-only check must not query markets'); },
  };
  assert.equal((await nativeFixture({ market: unusedMarket }).engine.check()).items[0].state, 'ready');
  for (const stage of ['indexes', 'search']) {
    const f = nativeFixture({
      market: {
        listIndexes() {
          if (stage === 'indexes') throw new Error('index offline');
          return [{ url: 'https://market.example/index.json' }];
        },
        search() { throw new Error('search offline'); },
      },
      resolveGithubMetadata() { assert.fail('market failure cannot fall back to GitHub'); },
    }, [bundle('alpha', { update: 'registry' }), bundle('beta', { source: 'github:owner/beta' })]);
    const check = await f.engine.check();
    assert.equal(check.items[0].state, 'ready');
    assert.equal(check.items[0].support, 'native');
    assert.equal(check.items[1].reason, 'market-unavailable');
    assert.equal(check.marketErrors.length, 1);
  }
});

test('native progress only follows the active requestId and ignores completed requests', async () => {
  const f = nativeFixture();
  const entered = Promise.withResolvers();
  const gate = Promise.withResolvers();
  const update = f.manager.updateBundle;
  f.manager.updateBundle = async (...args) => {
    entered.resolve(args[2].requestId);
    await gate.promise;
    return update(...args);
  };
  const check = await f.engine.check();
  const running = f.engine.start({ generation: check.generation, names: ['alpha'] });
  const requestId = await entered.promise;
  f.engine.updateProgress({ requestId: 'unrelated', step: 'restoring' });
  assert.equal(f.engine.status().items[0].state, 'checking');
  for (const step of ['removing', 'installing', 'restoring']) {
    f.engine.updateProgress({ requestId, step });
    assert.equal(f.engine.status().items[0].state, step);
  }
  gate.resolve();
  assert.equal((await running).items[0].state, 'succeeded');
  f.engine.updateProgress({ requestId, step: 'restoring' });
  assert.equal(f.engine.status().items[0].state, 'succeeded');
});

test('native failed target keeps restoration separate and retries through the manager', async () => {
  for (const restore of [outcome({ bundle: 'alpha', version: '1.0.0' }), outcome({ application: 'failed' }), undefined]) {
    const f = nativeFixture();
    const update = f.manager.updateBundle;
    const failure = outcome({ application: 'failed', error: { code: 'install-failed' } });
    f.manager.updateBundle = async (...args) => {
      f.calls.push(['failed-update', ...args]);
      return { from: '1.0.0', to: '2.0.0', step: 'install', result: failure, restore };
    };
    const check = await f.engine.check();
    const failed = await f.engine.start({ generation: check.generation, names: ['alpha'] });
    assert.equal(failed.items[0].state, restore?.application === 'applied' ? 'restored' : 'failed');
    assert.equal(failed.items[0].reason, 'install-failed');
    assert.deepEqual(failed.items[0].result, failure);
    assert.deepEqual(failed.items[0].restoreResult, restore);
    assert.equal(failed.items[0].retryable, true);
    assert.equal((await f.engine.check()).items[0].target.version, '2.0.0');
    f.manager.updateBundle = update;
    const retried = await f.engine.retry();
    assert.equal(retried.items[0].state, 'succeeded');
    assert.deepEqual(f.calls.map(call => call[0]), ['failed-update', 'update']);
    assert.notEqual(f.calls[0][3].requestId, f.calls[1][3].requestId);
  }
});

test('native results enforce exact installed target, build approval and activation failures', async () => {
  for (const [result, state, reason] of [
    [outcome({ bundle: 'other', version: '2.0.0' }), 'failed', 'installed-target-mismatch'],
    [outcome({ bundle: 'alpha', version: '1.9.0' }), 'failed', 'installed-target-mismatch'],
    [outcome({ bundle: 'alpha', version: '2.0.0', application: 'restart-required' }), 'restart-required', null],
    [outcome({ pendingBuilds: ['dependency'] }), 'pending-builds', 'applied'],
    [outcome({ application: 'failed', pendingBuilds: [], packageResult: { kind: 'build-blocked', exitCode: 1 }, error: { code: 'operation-error' } }), 'pending-builds', 'operation-error'],
    [outcome({ application: 'failed', error: { code: 'activation-failed' } }), 'failed', 'activation-failed'],
  ]) {
    const f = nativeFixture();
    f.manager.updateBundle = async () => ({ from: '1.0.0', to: '2.0.0', step: 'install', result });
    const check = await f.engine.check();
    const updated = await f.engine.start({ generation: check.generation, names: ['alpha'] });
    assert.equal(updated.items[0].state, state);
    assert.equal(updated.items[0].reason, reason);
    assert.deepEqual(updated.items[0].result, result);
    assert.deepEqual(f.calls, []);
  }
});

test('native update rejection never falls back and saved target activation failure cannot be retried', async () => {
  for (const savedTarget of [false, true]) {
    const f = nativeFixture();
    f.manager.updateBundle = async () => {
      if (!savedTarget) throw new Error('native transport failed');
      f.change([bundle('alpha', { version: '2.0.0', update: 'registry', enabled: false })]);
      return { from: '1.0.0', to: '2.0.0', step: 'install', result: outcome({
        application: 'failed', error: { code: 'activation-failed' },
      }) };
    };
    const check = await f.engine.check();
    const result = await f.engine.start({ generation: check.generation, names: ['alpha'] });
    assert.equal(result.items[0].state, 'failed');
    assert.equal(result.items[0].reason, savedTarget ? 'activation-failed' : 'native transport failed');
    assert.equal(result.items[0].retryable, !savedTarget);
    assert.deepEqual(f.calls, []);
    if (savedTarget) assert.throws(() => f.engine.retry({ names: ['alpha'] }), /package-not-selectable/);
  }
});

test('native selection skips prerelease, nonbundle, deprecated and incompatible releases', async () => {
  const f = nativeFixture();
  const list = versionList([
    nativeRelease('6.0.0-beta.1', { prerelease: true }),
    nativeRelease('5.0.0', { bundle: false }),
    nativeRelease('4.0.0', { deprecated: 'obsolete' }),
    nativeRelease('3.0.0', { incompatible: { reason: 'runtime' } }),
    nativeRelease('2.0.0', { tags: [] }),
    nativeRelease('1.5.0', { tags: ['latest'] }),
  ]);
  f.manager.listVersions = async name => { assert.equal(name, 'alpha'); return list; };
  const item = (await f.engine.check()).items[0];
  assert.equal(item.support, 'native');
  assert.equal(item.state, 'ready');
  assert.deepEqual(item.versions, list);
  assert.deepEqual(item.target, { version: '2.0.0', registry: list.registry, origin: 'native' });
});

test('native lists distinguish current, unavailable and no installable versions', async () => {
  for (const [list, state, reason] of [
    [versionList([]), 'current', null],
    [versionList([nativeRelease('1.0.0')]), 'current', null],
    [versionList([nativeRelease('0.9.0')]), 'current', null],
    [versionList([nativeRelease('2.0.0', { bundle: false })]), 'blocked', 'no-installable-version'],
    [{ status: 'unavailable', reason: 'registry-unavailable' }, 'check-failed', 'registry-unavailable'],
  ]) {
    const f = nativeFixture();
    f.manager.listVersions = async () => list;
    const item = (await f.engine.check()).items[0];
    assert.equal(item.support, 'native');
    assert.equal(item.state, state);
    assert.equal(item.reason, reason);
    assert.deepEqual(f.calls, []);
  }
});
