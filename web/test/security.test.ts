import test from 'node:test';
import assert from 'node:assert/strict';
import {
  constantTimeEqualHex,
  isAllowedGitHubHost,
  isPublicAddress,
  sha256Hex,
  signInternalPayload,
  validatePublicHttpsUrl,
  verifyInternalSignature,
} from '../server/security.ts';
import { parseReleaseUrl, validateApkArchive } from '../server/github.ts';

test('private, loopback and reserved IP ranges are blocked', () => {
  for (const ip of ['127.0.0.1', '10.0.0.5', '172.16.4.2', '192.168.1.1', '169.254.169.254', '0.0.0.0', '100.64.0.1', '224.0.0.1', '255.255.255.255']) {
    assert.equal(isPublicAddress(ip, 4), false, `${ip} should be private/reserved`);
  }
  for (const ip of ['::1', '::', 'fc00::1', 'fd12::1', 'fe80::1', 'ff02::1', '::ffff:127.0.0.1']) {
    assert.equal(isPublicAddress(ip, 6), false, `${ip} should be non-public`);
  }
  assert.equal(isPublicAddress('8.8.8.8', 4), true);
  assert.equal(isPublicAddress('1.1.1.1', 4), true);
  assert.equal(isPublicAddress('2606:4700:4700::1111', 6), true);
});

test('only GitHub hosts are allowed for release downloads', () => {
  assert.equal(isAllowedGitHubHost('api.github.com'), true);
  assert.equal(isAllowedGitHubHost('github.com'), true);
  assert.equal(isAllowedGitHubHost('objects.githubusercontent.com'), true);
  assert.equal(isAllowedGitHubHost('evil.com'), false);
  assert.equal(isAllowedGitHubHost('api.github.com.evil.com'), false);
  assert.equal(isAllowedGitHubHost('127.0.0.1'), false);
});

test('release URL parsing accepts tag and latest pages and rejects other URLs', () => {
  assert.deepEqual(parseReleaseUrl('https://github.com/owner/repo/releases/tag/v1.2.3'), {
    owner: 'owner',
    repo: 'repo',
    tag: 'v1.2.3',
    latest: false,
  });
  assert.deepEqual(parseReleaseUrl('https://github.com/owner/repo/releases/latest'), {
    owner: 'owner',
    repo: 'repo',
    tag: null,
    latest: true,
  });
  for (const bad of [
    'http://github.com/owner/repo/releases/tag/v1',
    'https://github.com.evil.com/owner/repo/releases/tag/v1',
    'https://github.com/owner/repo/releases/download/v1/app.apk',
    'https://github.com/owner/repo',
    'https://user:pass@github.com/owner/repo/releases/tag/v1',
    'file:///etc/passwd',
  ]) {
    assert.throws(() => parseReleaseUrl(bad), /public GitHub release link|release page link|credentials/i, bad);
  }
});

test('APK archive validation rejects traversal and missing files', () => {
  assert.doesNotThrow(() => validateApkArchive(['AndroidManifest.xml', 'classes.dex', 'lib/arm64-v8a/libapp.so']));
  assert.throws(() => validateApkArchive(['AndroidManifest.xml']), /manifest or compiled code/i);
  assert.throws(() => validateApkArchive(['AndroidManifest.xml', 'classes.dex', '../evil.txt']), /unsafe archive path/i);
  assert.throws(() => validateApkArchive(['AndroidManifest.xml', 'classes.dex', '/abs/path']), /unsafe archive path/i);
  assert.throws(() => validateApkArchive(['AndroidManifest.xml', 'classes.dex', 'a\\b']), /unsafe archive path/i);
});

test('HMAC signatures verify and reject tampering, wrong secrets and stale timestamps', () => {
  const secret = 'a'.repeat(40);
  const timestamp = String(Math.floor(Date.now() / 1000));
  const body = JSON.stringify({ action: 'finalize', submissionId: 'sub_123' });
  const signature = signInternalPayload(secret, timestamp, body);
  assert.equal(verifyInternalSignature(secret, timestamp, signature, body), true);
  assert.equal(verifyInternalSignature(secret, timestamp, `sha256=${signature}`, body), true);
  assert.equal(verifyInternalSignature(secret, timestamp, signature, body + 'x'), false);
  assert.equal(verifyInternalSignature('b'.repeat(40), timestamp, signature, body), false);
  assert.equal(verifyInternalSignature(secret, String(Number(timestamp) - 1000), signature, body), false);
  assert.equal(verifyInternalSignature(secret, undefined, signature, body), false);
});

test('hash and constant time helpers behave consistently', () => {
  const hash = sha256Hex('meowpack');
  assert.equal(hash.length, 64);
  assert.equal(constantTimeEqualHex(hash, hash), true);
  assert.equal(constantTimeEqualHex(hash, sha256Hex('other')), false);
  assert.equal(constantTimeEqualHex('zz', 'zz'), false);
});

test('outbound provider URLs must be public HTTPS endpoints', () => {
  const ok = validatePublicHttpsUrl('https://api.groq.com/openai/v1', 'Provider base URL');
  assert.equal(ok.hostname, 'api.groq.com');
  assert.equal(validatePublicHttpsUrl('https://openrouter.ai/api/v1/', 'x').pathname, '/api/v1/');
  const rejected = [
    'http://api.groq.com/openai/v1',
    'https://user:pw@api.groq.com/openai/v1',
    'https://api.groq.com:8443/openai/v1',
    'https://127.0.0.1/v1',
    'https://10.0.0.5/v1',
    'https://192.168.1.10/v1',
    'https://169.254.169.254/latest/meta-data',
    'https://172.20.0.1/v1',
    'https://[::1]/v1',
    'https://0.0.0.0/v1',
    'ftp://api.groq.com/v1',
    'not a url',
    '',
  ];
  for (const value of rejected) {
    assert.throws(() => validatePublicHttpsUrl(value, 'Provider base URL'), undefined, value);
  }
  // A hostname that merely looks like an IP range is fine; DNS is checked separately.
  assert.equal(validatePublicHttpsUrl('https://127-example.api.provider.com/v1', 'x').hostname, '127-example.api.provider.com');
});
