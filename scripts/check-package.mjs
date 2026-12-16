import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const component = 'dsh-plugin-enhance-workspace-archive';

// file: 依赖可能在构建前已复制；逐字节比较打包内容和当前产物，防止发布旧副本。
export async function verifyPackage(directory) {
  const manifest = JSON.parse(await readFile(join(directory, 'package.json'), 'utf8'));
  const source = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
  assert.deepEqual(manifest.dependencies, source.dependencies);
  assert.deepEqual(manifest.peerDependencies, source.peerDependencies);
  assert.deepEqual(manifest.bundledDependencies, [component]);
  const rootFiles = [
    'index.js', 'engine.js', 'github.js', 'client.js', 'typert.host.js',
    'typert.remote-client.js', 'cordis.patch.yml', 'locale/en.json',
    'locale/zh.json', 'icon.svg', 'README.md', 'LICENSE',
    'workspace-archive/package.json', 'workspace-archive/index.js',
    'workspace-archive/client.js', 'workspace-archive/locale/en.json',
    'workspace-archive/locale/zh.json',
  ];
  const componentFiles = ['package.json', 'index.js', 'client.js', 'locale/en.json', 'locale/zh.json'];
  const expected = ['package.json', ...rootFiles, ...componentFiles.map(path => `node_modules/${component}/${path}`)].sort();
  async function inventory(path, prefix = '') {
    const files = [];
    for (const entry of await readdir(path, { withFileTypes: true })) {
      const relative = `${prefix}${entry.name}`;
      assert.ok(entry.isDirectory() || entry.isFile(), `unexpected link or special file: ${relative}`);
      if (entry.isDirectory()) files.push(...await inventory(join(path, entry.name), `${relative}/`));
      else files.push(relative);
    }
    return files;
  }
  assert.deepEqual((await inventory(directory)).sort(), expected, 'published file inventory');
  for (const relative of rootFiles) {
    assert.deepEqual(await readFile(join(directory, relative)), await readFile(join(root, relative)), relative);
  }
  for (const relative of componentFiles) {
    assert.deepEqual(
      await readFile(join(directory, 'node_modules', component, relative)),
      await readFile(join(root, 'workspace-archive', relative)),
      `bundled ${relative} must match current source/build output`,
    );
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const temporary = await mkdtemp(join(tmpdir(), 'dsh-enhance-pack-'));
  try {
    const [packed] = JSON.parse(execFileSync('npm', ['pack', '--ignore-scripts', '--json', '--pack-destination', temporary], { cwd: root, encoding: 'utf8' }));
    execFileSync('tar', ['-xzf', join(temporary, packed.filename), '-C', temporary]);
    await verifyPackage(join(temporary, 'package'));
    console.log(`Verified npm package: ${packed.filename} (${packed.files.length} files)`);
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}
