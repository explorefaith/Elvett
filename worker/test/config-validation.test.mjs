import assert from 'node:assert/strict';
import test from 'node:test';
import { safeRelativePath, validateBuildConfig } from '../src/config-validation.mjs';

const valid = {
  name: 'My Game',
  packageName: 'com.developer.mygame',
  versionName: '1.0.0',
  versionCode: 1,
  developerName: 'Eyasin Arafat',
  description: 'A nice game.',
  themeColor: '#9a6b43',
  backgroundColor: '#ffffff',
  orientation: 'auto',
  fullscreen: false,
  statusBarVisible: true,
  navBarBehavior: 'visible',
  internetPermission: false,
  keepScreenAwake: true,
};

test('validates and normalizes a build config', () => {
  const result = validateBuildConfig(valid);
  assert.equal(result.ok, true);
  assert.equal(result.config.themeColor, '#9A6B43');
  assert.equal(result.config.versionName, '1.0.0');
});

test('rejects invalid package names and reserved identifiers', () => {
  assert.equal(validateBuildConfig({ ...valid, packageName: 'mygame' }).ok, false);
  assert.equal(validateBuildConfig({ ...valid, packageName: 'com.elvett.app' }).ok, false);
  assert.equal(validateBuildConfig({ ...valid, versionCode: 0 }).ok, false);
  assert.equal(validateBuildConfig({ ...valid, versionName: 'abc' }).ok, false);
  assert.equal(validateBuildConfig({ ...valid, orientation: 'sideways' }).ok, false);
  assert.equal(validateBuildConfig({ ...valid, navBarBehavior: 'floating' }).ok, false);
  assert.equal(validateBuildConfig({ ...valid, themeColor: 'red' }).ok, false);
});

test('safeRelativePath blocks traversal', () => {
  assert.equal(safeRelativePath('game/index.html'), 'game/index.html');
  assert.equal(safeRelativePath('../index.html'), null);
  assert.equal(safeRelativePath('/index.html'), 'index.html');
  assert.equal(safeRelativePath('a\\b.html'), null);
});
