import test from 'node:test';
import assert from 'node:assert/strict';
import { createUpdateEngine, createUpdateState } from '../engine.js';

const sha = 'a'.repeat(40);
const source = `git+https://github.com/example/plugin#${'b'.repeat(40)}`;
const target = `git+https://github.com/example/plugin#${sha}`;
const manifest = { name: 'alpha', version: '2.0.0', dsh: { bundle: {} }, engines: { dsh: '>=0.3.0-rc.2' } };
const change = (extra = {}) => ({ changed: true, stage: 'install', application: 'applied', bundle: 'alpha', version: '2.0.0', ...extra });
function fixture({ state, market, resolver, bundles } = {}) {
  let rows = bundles ?? [{ name: 'alpha', version: '1.0.0', source, enabled: false, installed: true, removable: true, availability: 'profile', update: 'git' }];
  const calls = [];
  const manager = {
    listBundles: async () => structuredClone(rows),
    removeBundle() { assert.fail('must never remove directly'); },
    installBundle() { assert.fail('must never install directly'); },
    listVersions() { assert.fail('Git must not query registry versions'); },
    async updateBundle(name, version, options) {
      calls.push({ name, version, options });
      rows = rows.map(row => row.name === name ? { ...row, version, source: options.spec } : row);
      return { from: '1.0.0', to: version, step: 'install', result: change({ bundle: name, version }) };
    },
  };
  const engine = createUpdateEngine({ manager, state, market, runtimeVersion: '0.3.0-rc.2', selfName: 'self', resolveGithubMetadata: resolver ?? (async () => ({ manifest, spec: target })) });
  return { engine, manager, calls, set: value => { rows = value; } };
}
const start = async f => f.engine.start({ generation: (await f.engine.check()).generation, names: ['alpha'] });

test('Git discovery sends a pinned target to native update, keeps disabled state and grants no scripts', async () => {
  const f = fixture();
  const result = await start(f);
  assert.equal(result.items[0].state, 'succeeded');
  assert.deepEqual(f.calls[0], { name: 'alpha', version: '2.0.0', options: { spec: target, requestId: f.calls[0].options.requestId } });
  assert.equal(typeof f.calls[0].options.requestId, 'string');
  assert.equal((await f.manager.listBundles())[0].enabled, false);
});

test('Git pending builds and restart/activation failures preserve target and restoration results', async () => {
  for (const [result, restore, expected] of [
    [change({ application: 'failed', pendingBuilds: ['native'], error: { code: 'operation-error' } }), undefined, 'pending-builds'],
    [change({ application: 'failed', packageResult: { exitCode: 1, kind: 'build-blocked' } }), undefined, 'pending-builds'],
    [change({ application: 'failed', stage: 'enable', error: { code: 'restart-failed' } }), change({ version: '1.0.0' }), 'restored'],
    [change({ application: 'failed', stage: 'enable' }), change({ application: 'failed' }), 'failed'],
    [change({ application: 'cancelled' }), change({ version: '1.0.0' }), 'restored'],
    [change({ application: 'restart-required' }), undefined, 'restart-required'],
    [change({ version: '1.9.0' }), undefined, 'failed'],
  ]) {
    const f = fixture();
    f.manager.updateBundle = async () => ({ from: '1.0.0', to: '2.0.0', step: 'install', result, restore });
    const updated = await start(f);
    assert.equal(updated.items[0].state, expected);
    assert.deepEqual(updated.items[0].result, result);
    assert.deepEqual(updated.items[0].restoreResult, restore);
    assert.equal(updated.items[0].retryable, expected !== 'restart-required');
  }
});

test('failed Git target retries through native manager; changed source/capability invalidates plan', async () => {
  const f = fixture();
  const update = f.manager.updateBundle;
  f.manager.updateBundle = async () => ({ step: 'check', result: change({ application: 'failed', error: { code: 'invalid-spec' } }) });
  assert.equal((await start(f)).items[0].retryable, true);
  assert.equal((await f.engine.check()).items[0].state, 'failed');
  f.manager.updateBundle = update;
  assert.equal((await f.engine.retry()).items[0].state, 'succeeded');
  const g = fixture();
  const check = await g.engine.check();
  g.set((await g.manager.listBundles()).map(row => ({ ...row, update: undefined })));
  assert.equal((await g.engine.start({ generation: check.generation, names: ['alpha'] })).items[0].state, 'stale');
  assert.deepEqual(g.calls, []);
});

test('unsupported safe-update capability and unpinned target are refused without mutations', async () => {
  for (const capability of [undefined, 'legacy']) {
    const f = fixture();
    f.set((await f.manager.listBundles()).map(row => ({ ...row, update: capability })));
    assert.equal((await f.engine.check()).items[0].reason, 'safe-update-unavailable');
    assert.deepEqual(f.calls, []);
  }
  const f = fixture({ resolver: async () => ({ manifest, spec: 'github:example/plugin#main' }) });
  assert.equal((await f.engine.check()).items[0].reason, 'safe-update-unavailable');
});

test('market target is resolved to a commit; market failure never switches source', async () => {
  const seen = [];
  const market = {
    listIndexes: async () => [{ url: 'https://market.invalid' }],
    search: async () => ({ entries: [{ name: 'alpha', defaultVersion: '2.0.0', versions: [{ version: '2.0.0', compatibility: { compatible: true }, install: { spec: 'github:example/plugin#main', registry: null } }] }], nextOffset: null }),
  };
  const f = fixture({ market, resolver: async input => { seen.push(input.source); return { manifest, spec: target }; } });
  assert.equal((await start(f)).items[0].state, 'succeeded');
  assert.deepEqual(seen, ['github:example/plugin#main']);
  assert.equal(f.calls[0].options.registry, null);
  market.search = async () => { throw new Error('offline'); };
  const g = fixture({ market, resolver: () => assert.fail('no fallback') });
  assert.equal((await g.engine.check()).items[0].reason, 'market-unavailable');
});

test('market refresh paginates with fetchedAt and retains its default compatible version', async () => {
  const requests = [];
  const market = {
    listIndexes: async () => [{ url: 'https://market.invalid' }],
    search: async (_url, query) => {
      requests.push(query);
      return { fetchedAt: 123, nextOffset: query.offset === 0 ? 100 : null, entries: query.offset === 0 ? [] : [{
        name: 'alpha', defaultVersion: '2.0.0', versions: [
          { version: '3.0.0', compatibility: { compatible: true }, install: { spec: 'github:example/plugin#next' } },
          { version: '2.0.0', compatibility: { compatible: true }, install: { spec: 'github:example/plugin#main' } },
        ],
      }] };
    },
  };
  const f = fixture({ market });
  assert.equal((await f.engine.check()).items[0].target.version, '2.0.0');
  assert.equal(requests[0].refresh, true);
  assert.equal(requests[1].fetchedAt, 123);
  assert.equal(requests[1].offset, 100);
  assert.equal(requests[1].refresh, undefined);
});

test('inventory is visible while market discovery waits; incompatible exemptions stay blocked', async () => {
  const gate = Promise.withResolvers();
  const entered = Promise.withResolvers();
  const f = fixture({ market: {
    listIndexes: async () => { entered.resolve(); return gate.promise; },
    search: async () => ({ entries: [{ name: 'alpha', defaultVersion: '2.0.0', versions: [{ version: '2.0.0', compatibility: { compatible: false, exempted: true } }] }], nextOffset: null }),
  } });
  const checking = f.engine.check();
  await entered.promise;
  assert.equal(f.engine.status().items[0].name, 'alpha');
  assert.equal(f.engine.status().items[0].state, 'checking');
  assert.equal(f.engine.status().busy, true);
  gate.resolve([{ url: 'https://market.invalid' }]);
  assert.equal((await checking).items[0].reason, 'incompatible');
  assert.deepEqual(f.calls, []);
});

test('Git metadata requires matching name, bundle, compatible runtime and increasing version', async () => {
  for (const [fields, reason, state] of [
    [{ name: 'other' }, 'github-package-name-mismatch', 'check-failed'],
    [{ dsh: {} }, 'not-bundle', 'blocked'],
    [{ engines: { dsh: '>=9' } }, 'incompatible', 'blocked'],
    [{ version: '1.0.0' }, null, 'current'],
    [{ version: 'invalid' }, 'invalid-target-version', 'check-failed'],
  ]) {
    const f = fixture({ resolver: async () => ({ manifest: { ...manifest, ...fields }, spec: target }) });
    const item = (await f.engine.check()).items[0];
    assert.equal(item.reason, reason);
    assert.equal(item.state, state);
  }
});

test('busy guard and stale generation protect serial batches; self runs last across service reload', async () => {
  const state = createUpdateState();
  const bundles = ['self', 'alpha', 'beta'].map(name => ({ name, version: '1.0.0', source, installed: true, enabled: false, removable: true, update: 'registry' }));
  const f = fixture({ state, bundles });
  f.manager.listVersions = async () => ({ status: 'listed', versions: [{ version: '2.0.0', bundle: true, prerelease: false }] });
  const check = await f.engine.check();
  assert.throws(() => f.engine.start({ generation: check.generation - 1, names: ['alpha'] }), /stale-check/);
  const gate = Promise.withResolvers();
  const entered = Promise.withResolvers();
  const update = f.manager.updateBundle;
  f.manager.updateBundle = async (...args) => { entered.resolve(); await gate.promise; return update(...args); };
  const running = f.engine.start({ generation: check.generation, names: ['self', 'beta', 'alpha'] });
  await entered.promise;
  const fresh = fixture({ state });
  assert.equal(fresh.engine.status().busy, true);
  assert.throws(() => fresh.engine.retry(), /engine-busy/);
  await assert.rejects(fresh.engine.check(), /engine-busy/);
  gate.resolve();
  const result = await running;
  assert.deepEqual(f.calls.map(call => call.name), ['beta', 'alpha', 'self']);
  assert.deepEqual(fresh.engine.status(), result);
  assert.equal(result.run.completed, 3);
});
