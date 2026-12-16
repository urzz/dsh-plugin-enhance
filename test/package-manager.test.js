import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import { parse, parseAllDocuments } from 'yaml';

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('package manager, release age and lock agree with the manifest', async () => {
  const manifest = JSON.parse(await read('package.json'));
  assert.match(manifest.packageManager, /^pnpm@\d+\.\d+\.\d+$/);
  const workspace = parse(await read('pnpm-workspace.yaml'));
  assert.equal(workspace.minimumReleaseAge, 0);
  assert.equal(workspace.packageImportMethod, 'copy');
  const documents = parseAllDocuments(await read('pnpm-lock.yaml')).map(document => {
    assert.deepEqual(document.errors, []);
    return document.toJSON();
  });
  const lock = documents.find(document => document.importers?.['.']?.dependencies);
  assert.ok(lock);
  for (const group of ['dependencies', 'devDependencies']) {
    for (const [name, version] of Object.entries(manifest[group])) {
      assert.equal(lock.importers['.'][group][name].specifier, version, name);
    }
  }
  const manager = documents.find(document => document.importers?.['.']?.packageManagerDependencies);
  assert.equal(manager.importers['.'].packageManagerDependencies.pnpm.specifier, manifest.packageManager.slice(5));
  assert.equal(JSON.stringify(manifest.scripts).includes('npm run '), false);
  await assert.rejects(access(new URL('../package-lock.json', import.meta.url)), { code: 'ENOENT' });
});

test('CI and publishing share frozen pnpm validation and isolate publishing permission', async () => {
  for (const filename of ['ci.yml', 'publish.yml']) {
    const workflow = parse(await read(`.github/workflows/${filename}`));
    assert.deepEqual(workflow.permissions, { contents: 'read' });
    const [job] = Object.values(workflow.jobs);
    const steps = job.steps;
    const setupIndex = steps.findIndex(step => step.uses === 'pnpm/action-setup@v4');
    assert.ok(setupIndex > 0);
    assert.equal(steps[setupIndex].with?.version, undefined);
    assert.ok(steps.slice(0, setupIndex).some(step => step.uses === 'actions/setup-node@v4' && step.with['node-version'] === '24'));
    assert.ok(steps.slice(setupIndex + 1).some(step => step.uses === 'actions/setup-node@v4' && step.with.cache === 'pnpm' && step.with['node-version'] === '24'));
    const commands = steps.filter(step => step.run).map(step => step.run);
    assert.ok(commands.includes('npm install --global npm@11'));
    assert.ok(commands.includes('pnpm install --frozen-lockfile --ignore-scripts'));
    assert.ok(commands.includes('pnpm check'));
    assert.ok(commands.includes('pnpm pack:check'));
    if (filename === 'ci.yml') {
      assert.deepEqual(Object.keys(workflow.on).sort(), ['pull_request', 'push']);
      assert.deepEqual(workflow.on.push.branches, ['main']);
      assert.equal(job.permissions, undefined);
      assert.equal(commands.some(command => /npm publish|id-token/.test(command)), false);
    } else {
      assert.deepEqual(workflow.on, { push: { tags: ['v*'] } });
      assert.deepEqual(job.permissions, { contents: 'read', 'id-token': 'write' });
      assert.ok(commands.some(command => command.includes('GITHUB_REF_NAME') && command.includes('next') && command.includes('latest')));
      assert.ok(commands.some(command => command.includes('npm publish --access public --provenance')));
    }
  }
});
