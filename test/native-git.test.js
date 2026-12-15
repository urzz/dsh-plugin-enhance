import test from 'node:test';
import assert from 'node:assert/strict';
import { PluginManager } from '@deepseek-ai/dsh-plugin-manager';
import { createUpdateEngine } from '../engine.js';

const previous = `git+https://github.com/example/plugin.git#${'a'.repeat(40)}`;
const target = `git+https://github.com/example/plugin.git#${'b'.repeat(40)}`;
const result = extra => ({ changed: true, application: 'applied', stage: 'install', bundle: 'alpha', version: '2.0.0', ...extra });

// 使用未修改的官方更新算法；仅用内存包操作替代安装、卸载与联网。
function fixture({ failure, noHmr = false, unreachable } = {}) {
  let row = { name: 'alpha', version: '1.0.0', source: previous, enabled: false, installed: true, removable: true, availability: 'profile', update: 'git' };
  const calls = [];
  const progress = [];
  const manager = Object.create(PluginManager.prototype);
  Object.defineProperties(manager, {
    ownerContext: { value: { get: () => noHmr ? undefined : {}, emit: (_event, value) => { progress.push(value.step); engine.updateProgress(value); } } },
    installedFrom: { value: new Map() },
  });
  manager.listing = () => row ? [row] : [];
  manager.listBundles = async () => manager.listing();
  manager.gitHostUnreachable = async () => unreachable;
  manager.removeBundle = async name => { calls.push(['remove', name]); row = undefined; return result({ stage: 'remove' }); };
  manager.installBundle = async (spec, options) => {
    calls.push(['install', spec, options]);
    if (spec === target && failure) {
      if (failure.stage === 'enable') row = { name: 'alpha', version: '2.0.0', installed: true };
      return result(failure);
    }
    row = { name: 'alpha', version: spec === previous ? '1.0.0' : '2.0.0', source: spec, enabled: options.enabled, installed: true, removable: true, availability: 'profile', update: 'git' };
    return result({ version: row.version, application: noHmr ? 'restart-required' : 'applied' });
  };
  const engine = createUpdateEngine({
    manager, runtimeVersion: '0.3.0-rc.2', selfName: 'self',
    resolveGithubMetadata: async () => ({ manifest: { name: 'alpha', version: '2.0.0', dsh: { bundle: {} }, engines: { dsh: '>=0.3.0-rc.2' } }, spec: target }),
  });
  return { manager, calls, progress, engine, start: async () => engine.start({ generation: (await engine.check()).generation, names: ['alpha'] }) };
}

test('official rc.2 Git update uses expected package/version and preserves disabled state', async () => {
  const f = fixture();
  assert.equal((await f.start()).items[0].state, 'succeeded');
  assert.deepEqual(f.progress, ['checking', 'removing', 'installing']);
  assert.deepEqual(f.calls[1][2].expected, { name: 'alpha', version: '2.0.0' });
  assert.equal(f.calls[1][2].enabled, false);
  assert.equal(f.calls[1][2].saveExact, false);
  assert.equal(f.calls[1][2].approvedBuilds, undefined);
});

test('official rc.2 restores old Git commit after pending builds and failed target restart', async () => {
  for (const failure of [
    { application: 'failed', pendingBuilds: ['native'] },
    { application: 'failed', stage: 'enable', error: { code: 'restart-failed' } },
  ]) {
    const f = fixture({ failure });
    const updated = await f.start();
    assert.equal(updated.items[0].state, 'restored');
    assert.equal(updated.items[0].result.application, 'failed');
    assert.equal(updated.items[0].restoreResult.version, '1.0.0');
    assert.equal(updated.items[0].retryable, true);
    assert.equal(f.progress.at(-1), 'restoring');
    assert.equal(f.calls.at(-1)[1], previous);
    assert.equal(f.calls.at(-1)[2].requestId, undefined);
    assert.equal(f.calls.at(-1)[2].enabled, false);
    assert.equal(f.calls.filter(call => call[0] === 'remove').length, failure.stage === 'enable' ? 2 : 1);
  }
});

test('official Git preflight rejects another repository or unpinned target before removal', async () => {
  for (const spec of ['github:example/plugin#main', `git+https://github.com/another/plugin.git#${'b'.repeat(40)}`]) {
    const f = fixture();
    const refused = await f.manager.updateBundle('alpha', '2.0.0', { spec });
    assert.equal(refused.step, 'check');
    assert.equal(refused.result.error.code, 'invalid-spec');
    assert.deepEqual(f.calls, []);
  }
});

test('official no-HMR Git update installs without removing and reports restart required', async () => {
  const f = fixture({ noHmr: true });
  assert.equal((await f.start()).items[0].state, 'restart-required');
  assert.deepEqual(f.calls.map(call => call[0]), ['install']);
});

test('official unreachable Git host refuses before removal', async () => {
  const f = fixture({ unreachable: { exitCode: 1, kind: 'network', output: 'fixture offline' } });
  assert.equal((await f.start()).items[0].state, 'failed');
  assert.deepEqual(f.calls, []);
});
