import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateNumericCode,
  hashCode,
  hashIp,
  issueActionToken,
  normalizeEmail,
  validEmail,
  verifyActionToken,
  verifyStoredOtp,
} from '../server/otp.ts';

const ENV_KEYS = ['OTP_HASH_SECRET', 'VERIFICATION_INTERNAL_SECRET'];

function withSecret(secret: string | undefined, fn: () => Promise<void>): Promise<void> {
  const backup: Record<string, string | undefined> = {};
  for (const key of ENV_KEYS) {
    backup[key] = process.env[key];
    if (secret === undefined) delete process.env[key];
    else process.env[key] = secret;
  }
  return fn().finally(() => {
    for (const key of ENV_KEYS) {
      if (backup[key] === undefined) delete process.env[key];
      else process.env[key] = backup[key];
    }
  });
}

test('email normalisation and validation reject malformed addresses', () => {
  assert.equal(normalizeEmail('  Dev@Example.COM '), 'dev@example.com');
  assert.equal(normalizeEmail(42), '');
  assert.equal(validEmail('dev@example.com'), true);
  assert.equal(validEmail('dev+meowpack@sub.example.co'), true);
  for (const bad of ['', 'dev', 'dev@', '@example.com', 'dev@example', 'a b@example.com', 'dev@@example.com', 'dev@exam ple.com']) {
    assert.equal(validEmail(bad), false, bad);
  }
});

test('numeric codes are zero-padded to the requested length', () => {
  for (let i = 0; i < 200; i += 1) {
    const code = generateNumericCode(6);
    assert.match(code, /^\d{6}$/);
  }
  assert.match(generateNumericCode(8), /^\d{8}$/);
});

test('OTP hashes are deterministic, secret-bound, purpose-bound and never contain the code', async () => {
  const a = await withSecret('secret-a', async () => hashCode('dev@example.com', 'signup', '123456'));
  const aAgain = await withSecret('secret-a', async () => hashCode('DEV@example.com', 'signup', '123456'));
  const otherPurpose = await withSecret('secret-a', async () => hashCode('dev@example.com', 'login', '123456'));
  const otherCode = await withSecret('secret-a', async () => hashCode('dev@example.com', 'signup', '654321'));
  const b = await withSecret('secret-b', async () => hashCode('dev@example.com', 'signup', '123456'));
  assert.equal(a, aAgain);
  assert.notEqual(a, otherPurpose);
  assert.notEqual(a, otherCode);
  assert.notEqual(a, b);
  assert.match(a, /^[a-f0-9]{64}$/);
  assert.doesNotMatch(a, /123456/);
  assert.doesNotMatch(hashIp('203.0.113.7'), /203\.0\.113\.7/);
});

/* Fake Supabase builder for the email_otps lookup/update chain. */
function fakeOtpAdmin(row: Record<string, unknown> | null) {
  const updates: Array<{ values: Record<string, unknown>; id: unknown }> = [];
  let eqCount = 0;
  const builder = {
    select() {
      return builder;
    },
    eq() {
      eqCount += 1;
      return builder;
    },
    is() {
      return builder;
    },
    order() {
      return builder;
    },
    limit() {
      return builder;
    },
    maybeSingle() {
      assert.equal(eqCount, 2, 'lookup filters on email and purpose');
      return Promise.resolve({ data: row, error: null });
    },
    update(values: Record<string, unknown>) {
      return {
        eq(_column: string, id: unknown) {
          updates.push({ values, id });
          return Promise.resolve({ data: null, error: null });
        },
      };
    },
  };
  const admin = {
    from(table: string) {
      assert.equal(table, 'email_otps');
      return builder;
    },
  };
  return { admin, updates };
}

test('verifyStoredOtp accepts the right code exactly once and records consumption', async () => {
  await withSecret('otp-secret', async () => {
    const row = {
      id: 'otp-1',
      code_hash: hashCode('dev@example.com', 'signup', '123456'),
      attempts: 0,
      max_attempts: 5,
      expires_at: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
    };
    const { admin, updates } = fakeOtpAdmin(row);
    const result = (await verifyStoredOtp(admin as never, {
      email: 'dev@example.com',
      purpose: 'signup',
      code: ' 123 456 ',
    })) as Record<string, unknown>;
    assert.equal(result.id, 'otp-1');
    assert.ok(updates.some((update) => update.values.consumed_at && update.id === 'otp-1'));
    assert.ok(!updates.some((update) => 'attempts' in update.values));
  });
});

test('verifyStoredOtp rejects a wrong code, counts the attempt and does not consume it', async () => {
  await withSecret('otp-secret', async () => {
    const row = {
      id: 'otp-2',
      code_hash: hashCode('dev@example.com', 'signup', '123456'),
      attempts: 2,
      max_attempts: 5,
      expires_at: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
    };
    const { admin, updates } = fakeOtpAdmin(row);
    await assert.rejects(
      () => verifyStoredOtp(admin as never, { email: 'dev@example.com', purpose: 'signup', code: '000000' }),
      /wrong or has expired/,
    );
    assert.deepEqual(updates.map((update) => update.values), [{ attempts: 3 }]);
  });
});

test('verifyStoredOtp rejects expired codes, exhausted attempts, and unknown records', async () => {
  await withSecret('otp-secret', async () => {
    const base = { id: 'otp-3', code_hash: hashCode('dev@example.com', 'login', '123456'), max_attempts: 5 };
    const expired = fakeOtpAdmin({ ...base, attempts: 0, expires_at: new Date(Date.now() - 1000).toISOString() });
    await assert.rejects(
      () => verifyStoredOtp(expired.admin as never, { email: 'dev@example.com', purpose: 'login', code: '123456' }),
      /expired/,
    );
    const exhausted = fakeOtpAdmin({ ...base, attempts: 5, expires_at: new Date(Date.now() + 60_000).toISOString() });
    await assert.rejects(
      () => verifyStoredOtp(exhausted.admin as never, { email: 'dev@example.com', purpose: 'login', code: '123456' }),
      /Too many incorrect attempts/,
    );
    const missing = fakeOtpAdmin(null);
    await assert.rejects(
      () => verifyStoredOtp(missing.admin as never, { email: 'dev@example.com', purpose: 'login', code: '123456' }),
      /wrong or has expired/,
    );
    const short = fakeOtpAdmin({ ...base, attempts: 0, expires_at: new Date(Date.now() + 60_000).toISOString() });
    await assert.rejects(
      () => verifyStoredOtp(short.admin as never, { email: 'dev@example.com', purpose: 'login', code: '12' }),
      /full code/,
    );
  });
});

test('action tokens round-trip and reject tampering, expiry, purpose and secret changes', async () => {
  await withSecret('action-secret', async () => {
    const token = issueActionToken({ email: 'Dev@Example.com', purpose: 'sensitive_action', ttlSeconds: 600 });
    assert.deepEqual(verifyActionToken(token), { email: 'dev@example.com', purpose: 'sensitive_action', exp: verifyActionToken(token)!.exp });

    const [encoded, signature] = token.split('.');
    const flipped = (signature[0] === 'A' ? 'B' : 'A') + signature.slice(1);
    assert.equal(verifyActionToken(`${encoded}.${flipped}`), null);
    assert.equal(verifyActionToken(`${encoded}`), null);
    assert.equal(verifyActionToken('garbage'), null);

    const forged = Buffer.from(JSON.stringify({ email: 'admin@example.com', purpose: 'sensitive_action', exp: 9_999_999_999 })).toString('base64url');
    assert.equal(verifyActionToken(`${forged}.${signature}`), null);

    const expired = issueActionToken({ email: 'dev@example.com', purpose: 'sensitive_action', ttlSeconds: -1 });
    assert.equal(verifyActionToken(expired), null);

    const scoped = issueActionToken({ email: 'dev@example.com', purpose: 'email_change' });
    assert.equal(verifyActionToken(scoped)!.purpose, 'email_change');
    assert.notEqual(verifyActionToken(scoped)!.purpose, 'sensitive_action');
  });
  await withSecret('rotated-secret', async () => {
    const token = issueActionToken({ email: 'dev@example.com', purpose: 'login' });
    await withSecret('different-secret', async () => assert.equal(verifyActionToken(token), null));
  });
});
