import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import JSZip from 'jszip';
import { detectRootPrefix, extractArchive, inspectArchive, sanitizeArchivePath } from '../src/archive.mjs';

async function writeZip(entries) {
  const zip = new JSZip();
  for (const [name, content] of Object.entries(entries)) {
    zip.file(name, content);
  }
  const dir = await mkdtemp(path.join(os.tmpdir(), 'meowpack-zip-test-'));
  const zipPath = path.join(dir, 'project.zip');
  const { writeFile } = await import('node:fs/promises');
  await writeFile(zipPath, await zip.generateAsync({ type: 'nodebuffer' }));
  return { dir, zipPath };
}

test('sanitizeArchivePath blocks traversal and absolute paths', () => {
  assert.equal(sanitizeArchivePath('index.html'), 'index.html');
  assert.equal(sanitizeArchivePath('./assets/app.js'), 'assets/app.js');
  assert.equal(sanitizeArchivePath('../secret.txt'), null);
  assert.equal(sanitizeArchivePath('a/../../etc/passwd'), null);
  assert.equal(sanitizeArchivePath('/etc/passwd'), null);
  assert.equal(sanitizeArchivePath('C:\\Windows\\system.ini'), null);
  assert.equal(sanitizeArchivePath('assets\\app.js'), null);
  assert.equal(sanitizeArchivePath('bad\0name'), null);
});

test('inspectArchive detects wrapper folder and strips it', async () => {
  const { dir, zipPath } = await writeZip({
    'MyGame/index.html': '<html></html>',
    'MyGame/style.css': 'body{}',
    'MyGame/assets/logo.png': 'not-a-real-png',
  });
  try {
    const info = await inspectArchive(zipPath);
    assert.equal(info.rootPrefix, 'MyGame/');
    assert.deepEqual(
      info.files.map((file) => file.path).sort(),
      ['assets/logo.png', 'index.html', 'style.css'],
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('extractArchive writes only inside the destination', async () => {
  const { dir, zipPath } = await writeZip({
    'Game/index.html': '<html>ok</html>',
    'Game/assets/app.js': 'console.log(1);',
    '__MACOSX/._index.html': 'junk',
  });
  const out = await mkdtemp(path.join(os.tmpdir(), 'meowpack-extract-test-'));
  try {
    const info = await inspectArchive(zipPath);
    await extractArchive(zipPath, out, { rootPrefix: info.rootPrefix });
    assert.equal(await readFile(path.join(out, 'index.html'), 'utf8'), '<html>ok</html>');
    assert.equal(await readFile(path.join(out, 'assets', 'app.js'), 'utf8'), 'console.log(1);');
  } finally {
    await rm(dir, { recursive: true, force: true });
    await rm(out, { recursive: true, force: true });
  }
});

test('detectRootPrefix only strips a single shared wrapper folder', () => {
  assert.equal(
    detectRootPrefix([
      { name: 'App/index.html', isDirectory: false, junk: false },
      { name: 'App/a/b.js', isDirectory: false, junk: false },
    ]),
    'App/',
  );
  assert.equal(
    detectRootPrefix([
      { name: 'index.html', isDirectory: false, junk: false },
      { name: 'assets/a.js', isDirectory: false, junk: false },
    ]),
    '',
  );
});
