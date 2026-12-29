import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { analyzeProject } from '../src/analyze.mjs';
import { BuildError } from '../src/constants.mjs';

async function project(files) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'meowpack-analyze-test-'));
  for (const [name, content] of Object.entries(files)) {
    const full = path.join(dir, name);
    await mkdir(path.dirname(full), { recursive: true });
    await writeFile(full, content);
  }
  const list = Object.entries(files).map(([name, content]) => ({
    path: name,
    size: Buffer.byteLength(content),
  }));
  return { dir, list };
}

test('detects entry points, missing resources, external URLs and APIs', async () => {
  const { dir, list } = await project({
    'index.html': `<!doctype html><link rel="stylesheet" href="style.css"><script src="https://cdn.example.com/lib.js"></script><img src="assets/missing.png"><script>
      navigator.geolocation.getCurrentPosition(() => {});
      if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
      fetch('https://api.example.com/data');
    </script>`,
    'style.css': 'body { background: url(assets/bg.png); }',
    'about.html': '<html></html>',
  });
  try {
    const result = await analyzeProject({ projectDir: dir, files: list });
    assert.equal(result.selectedEntry, 'index.html');
    assert.deepEqual(result.entryPoints.sort(), ['about.html', 'index.html']);
    assert.equal(result.counts.html, 2);
    assert.equal(result.counts.css, 1);
    assert.ok(result.missingResources.some((item) => item.reference === 'assets/missing.png'));
    assert.ok(result.missingResources.some((item) => item.reference === 'assets/bg.png'));
    assert.ok(result.externalDomains.includes('cdn.example.com'));
    assert.ok(result.externalDomains.includes('api.example.com'));
    assert.ok(result.issues.some((issue) => issue.code === 'unsupported_api:geolocation'));
    assert.ok(result.issues.some((issue) => issue.code === 'service_worker'));
    assert.ok(result.issues.some((issue) => issue.code === 'external_resources'));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('supports custom entry selection and rejects missing entry', async () => {
  const { dir, list } = await project({
    'index.html': '<html></html>',
    'game/start.html': '<html><img src="../logo.png"></html>',
  });
  try {
    const result = await analyzeProject({ projectDir: dir, files: list, entryPath: 'game/start.html' });
    assert.equal(result.selectedEntry, 'game/start.html');
    await assert.rejects(() => analyzeProject({ projectDir: dir, files: list, entryPath: 'nope.html' }), BuildError);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('fails when no HTML entry exists', async () => {
  const { dir, list } = await project({ 'style.css': 'body{}' });
  try {
    await assert.rejects(() => analyzeProject({ projectDir: dir, files: list }), /No HTML entry point/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
