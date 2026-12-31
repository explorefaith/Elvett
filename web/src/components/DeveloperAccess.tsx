import { useEffect, useState, type FormEvent } from 'react';
import type { Session } from '@supabase/supabase-js';
import { backendConfigured, supabase } from '../lib/supabase';
import { Mark } from './Mark';
import { DeveloperPortal } from './DeveloperPortal';
import { WebToApkStudio } from './WebToApkStudio';

type Profile = {
  id: string;
  display_name: string;
  username: string | null;
};

type Developer = {
  id: string;
  user_id: string;
  name: string;
  slug: string;
  avatar_url: string | null;
  description: string;
  website: string | null;
  github_username: string;
  github_profile_url: string;
  verified: boolean;
  created_at: string;
};

type Notice = { kind: 'error' | 'info' | 'success'; text: string };
type AuthMode = 'signin' | 'signup';
type Mode = 'login' | 'signup';

const GITHUB_USERNAME = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/g, '');
}

function isHttpsUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname.includes('.');
  } catch {
    return false;
  }
}

async function authApi(action: string, payload: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
  let response: Response;
  try {
    response = await fetch('/api/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, ...payload }),
    });
  } catch {
    throw new Error('Could not reach the account service. Check your connection and try again.');
  }
  let body: Record<string, unknown> = {};
  try {
    body = (await response.json()) as Record<string, unknown>;
  } catch {
    body = {};
  }
  if (!response.ok) {
    throw new Error(typeof body.error === 'string' && body.error ? body.error : 'Could not complete that request. Try again.');
  }
  return body;
}

function authErrorText(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes('invalid login credentials')) return 'That email and password do not match. Check them and try again.';
  if (lower.includes('email not confirmed')) return 'Verify your email first. Enter the code from your inbox, then sign in here.';
  if (lower.includes('expired') || lower.includes('invalid otp') || lower.includes('invalid token')) {
    return 'That code is wrong or has expired. Send a new code and try again.';
  }
  if (lower.includes('already registered') || lower.includes('already been registered')) {
    return 'An account already uses this email. Sign in instead.';
  }
  if (lower.includes('email rate limit')) return 'Too many emails sent. Wait a few minutes and try again.';
  if (lower.includes('password')) return 'Use a password with at least 8 characters.';
  if (lower.includes('rate limit') || lower.includes('too many')) return 'Too many attempts. Wait a minute and try again.';
  return `Could not complete that request. ${message}`;
}

function developerErrorText(error: { message?: string; code?: string | null }): string {
  const message = error.message ?? '';
  if (error.code === '23505' && message.includes('slug')) return 'That storefront address is already taken. Choose another.';
  if (error.code === '23505' && message.includes('github')) return 'That GitHub username is already connected to another developer account.';
  if (error.code === '23505') return 'That developer account already exists. Refresh the page to load it.';
  if (error.code === '42501') return 'Your session does not allow that change. Sign out and sign in again.';
  if (error.code === '23514') return 'One of the details is not accepted. Check each field and try again.';
  return `Could not save your developer account. ${message || 'Try again in a moment.'}`;
}

export function DeveloperAccess({
  portal = false,
  authMode,
  variant = 'studio',
}: {
  portal?: boolean;
  authMode?: AuthMode;
  variant?: 'studio' | 'web-to-apk';
}) {
  const [session, setSession] = useState<Session | null>(null);
  const [checking, setChecking] = useState(backendConfigured);
  const [accountLoading, setAccountLoading] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [developer, setDeveloper] = useState<Developer | null>(null);

  const mode: Mode = authMode === 'signup' ? 'signup' : 'login';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [signupName, setSignupName] = useState('');
  const [notice, setNotice] = useState<Notice | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);
  const [otp, setOtp] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const [resetMode, setResetMode] = useState(false);
  const [resetStep, setResetStep] = useState<'request' | 'verify'>('request');
  const [resetEmail, setResetEmail] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [resetPassword, setResetPassword] = useState('');
  const [resetBusy, setResetBusy] = useState(false);

  const [devName, setDevName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [description, setDescription] = useState('');
  const [githubUsername, setGithubUsername] = useState('');
  const [website, setWebsite] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [savingDeveloper, setSavingDeveloper] = useState(false);

  useEffect(() => {
    if (!backendConfigured) return;
    let alive = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!alive) return;
      setSession(data.session);
      setChecking(false);
    });

    const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!alive) return;
      setSession(nextSession);
      setChecking(false);
    });

    return () => {
      alive = false;
      data.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (portal && !authMode && !checking && !session && !pendingEmail) {
      window.location.replace('/portal/signin');
    }
  }, [portal, authMode, checking, session, pendingEmail]);

  useEffect(() => {
    if (portal && authMode && session) {
      window.location.replace('/portal');
    }
  }, [portal, authMode, session]);

  useEffect(() => {
    const userId = session?.user.id;
    if (!userId) {
      setProfile(null);
      setDeveloper(null);
      setAccountLoading(false);
      return;
    }

    let alive = true;
    setAccountLoading(true);

    Promise.all([
      supabase.from('profiles').select('id, display_name, username').eq('id', userId).maybeSingle(),
      supabase
        .from('developers')
        .select('id, user_id, name, slug, avatar_url, description, website, github_username, github_profile_url, verified, created_at')
        .eq('user_id', userId)
        .maybeSingle(),
    ]).then(([profileResult, developerResult]) => {
      if (!alive) return;
      if (profileResult.error) {
        console.warn('MeowPack profile lookup failed:', profileResult.error.message);
      }
      setProfile((profileResult.data as Profile | null) ?? null);
      if (developerResult.error) {
        console.warn('MeowPack developer lookup failed:', developerResult.error.message);
        setNotice({ kind: 'error', text: 'Signed in, but your developer profile could not be loaded. Refresh the page to try again.' });
        setDeveloper(null);
      } else {
        setDeveloper((developerResult.data as Developer | null) ?? null);
      }
      setAccountLoading(false);
    });

    return () => {
      alive = false;
    };
  }, [session?.user.id]);

  async function handleSignIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setNotice(null);
    if (!email.trim() || !password) {
      setNotice({ kind: 'error', text: 'Enter your email and password.' });
      return;
    }
    setSubmitting(true);
    const cleanEmail = email.trim().toLowerCase();
    const { error } = await supabase.auth.signInWithPassword({ email: cleanEmail, password });
    setSubmitting(false);
    if (error) {
      if (error.message.toLowerCase().includes('email not confirmed')) {
        setPendingEmail(cleanEmail);
        setOtp('');
        setNotice({ kind: 'info', text: `Verify ${cleanEmail} first. Enter the code from your inbox, or send a new code.` });
        return;
      }
      setNotice({ kind: 'error', text: authErrorText(error.message) });
      return;
    }
    setPassword('');
    setNotice({ kind: 'success', text: 'Signed in. Your MeowPack account is connected.' });
  }

  async function handleSignUp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setNotice(null);
    const cleanName = signupName.trim();
    const cleanEmail = email.trim().toLowerCase();
    if (cleanName.length < 2) {
      setNotice({ kind: 'error', text: 'Enter the name you want shown on MeowPack. Use at least 2 characters.' });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setNotice({ kind: 'error', text: 'Enter a valid email address.' });
      return;
    }
    if (password.length < 8) {
      setNotice({ kind: 'error', text: 'Use a password with at least 8 characters.' });
      return;
    }
    setSubmitting(true);
    try {
      await authApi('signup', { email: cleanEmail, password, display_name: cleanName });
    } catch (error) {
      setSubmitting(false);
      setNotice({ kind: 'error', text: error instanceof Error ? error.message : 'Could not create the account. Try again.' });
      return;
    }
    setSubmitting(false);
    setPassword('');
    setPendingEmail(cleanEmail);
    setOtp('');
    setNotice({ kind: 'info', text: `We sent a verification code to ${cleanEmail}. Enter it below.` });
  }

  async function handleVerify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (verifying || !pendingEmail) return;
    setNotice(null);
    const token = otp.replace(/\D/g, '');
    if (token.length < 6) {
      setNotice({ kind: 'error', text: 'Enter the full code from your email.' });
      return;
    }
    setVerifying(true);
    const { error } = await supabase.auth.verifyOtp({ email: pendingEmail, token, type: 'signup' });
    setVerifying(false);
    if (error) {
      setNotice({ kind: 'error', text: authErrorText(error.message) });
      return;
    }
    setOtp('');
    setPendingEmail(null);
    setPassword('');
    setNotice({ kind: 'success', text: 'Email verified. You are signed in.' });
  }

  async function handleResend() {
    if (resending || !pendingEmail) return;
    setResending(true);
    try {
      await authApi('signup-resend', { email: pendingEmail });
    } catch (error) {
      setResending(false);
      setNotice({ kind: 'error', text: error instanceof Error ? error.message : 'Could not send a new code. Try again.' });
      return;
    }
    setResending(false);
    setOtp('');
    setNotice({ kind: 'info', text: `A new code was sent to ${pendingEmail}. Check your inbox and spam folder.` });
  }

  async function handleResetRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (resetBusy) return;
    setNotice(null);
    const cleanEmail = resetEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setNotice({ kind: 'error', text: 'Enter a valid email address.' });
      return;
    }
    setResetBusy(true);
    try {
      await authApi('password-reset-send', { email: cleanEmail });
      setResetStep('verify');
      setResetCode('');
      setResetPassword('');
      setNotice({ kind: 'info', text: `If an account exists for ${cleanEmail}, we sent a reset code. Check your inbox and spam folder.` });
    } catch (error) {
      setNotice({ kind: 'error', text: error instanceof Error ? error.message : 'Could not send the reset code. Try again.' });
    } finally {
      setResetBusy(false);
    }
  }

  async function handleResetComplete(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (resetBusy) return;
    setNotice(null);
    const cleanEmail = resetEmail.trim().toLowerCase();
    const code = resetCode.replace(/\D/g, '');
    if (code.length < 4) {
      setNotice({ kind: 'error', text: 'Enter the full code from your email.' });
      return;
    }
    if (resetPassword.length < 8) {
      setNotice({ kind: 'error', text: 'Use a password with at least 8 characters.' });
      return;
    }
    setResetBusy(true);
    try {
      await authApi('password-reset-complete', { email: cleanEmail, code, password: resetPassword });
      setResetMode(false);
      setResetStep('request');
      setResetCode('');
      setResetPassword('');
      setEmail(cleanEmail);
      setPassword('');
      setNotice({ kind: 'success', text: 'Password updated. Sign in with your new password.' });
    } catch (error) {
      setNotice({ kind: 'error', text: error instanceof Error ? error.message : 'Could not reset the password. Try again.' });
    } finally {
      setResetBusy(false);
    }
  }

  async function handleSignOut() {
    setNotice(null);
    setProfile(null);
    setDeveloper(null);
    await supabase.auth.signOut();
  }

  async function handleConvert(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingDeveloper || !session) return;
    setNotice(null);

    const cleanName = devName.trim();
    const cleanSlug = slugify(slug || devName);
    const cleanDescription = description.trim();
    const cleanGithub = githubUsername.trim();
    const cleanWebsite = website.trim();
    const cleanAvatar = avatarUrl.trim();

    if (cleanName.length < 2 || cleanName.length > 60) {
      setNotice({ kind: 'error', text: 'Enter a developer name between 2 and 60 characters.' });
      return;
    }
    if (!SLUG.test(cleanSlug) || cleanSlug.length < 2 || cleanSlug.length > 48) {
      setNotice({ kind: 'error', text: 'Storefront address must use 2–48 lowercase letters, numbers or single hyphens.' });
      return;
    }
    if (cleanDescription.length < 20 || cleanDescription.length > 1200) {
      setNotice({ kind: 'error', text: 'Describe your work in 20–1200 characters.' });
      return;
    }
    if (!GITHUB_USERNAME.test(cleanGithub)) {
      setNotice({ kind: 'error', text: 'Enter a valid GitHub username. Letters, numbers and single hyphens only.' });
      return;
    }
    if (cleanWebsite && !isHttpsUrl(cleanWebsite)) {
      setNotice({ kind: 'error', text: 'Website must be a full https:// link.' });
      return;
    }
    if (cleanAvatar && !isHttpsUrl(cleanAvatar)) {
      setNotice({ kind: 'error', text: 'Avatar link must be a full https:// link.' });
      return;
    }

    setSavingDeveloper(true);
    const { data, error } = await supabase
      .from('developers')
      .insert({
        user_id: session.user.id,
        name: cleanName,
        slug: cleanSlug,
        description: cleanDescription,
        github_username: cleanGithub,
        github_profile_url: `https://github.com/${cleanGithub}`,
        website: cleanWebsite || null,
        avatar_url: cleanAvatar || null,
      })
      .select('id, user_id, name, slug, avatar_url, description, website, github_username, github_profile_url, verified, created_at')
      .single();
    setSavingDeveloper(false);

    if (error) {
      setNotice({ kind: 'error', text: developerErrorText(error) });
      return;
    }

    setDeveloper(data as Developer);
    setNotice({ kind: 'success', text: 'Developer account created. Your public developer profile is ready.' });
  }

  const hasDeveloper = Boolean(developer);

  if (portal && developer && variant === 'web-to-apk') {
    return (
      <WebToApkStudio
        developer={developer}
        email={session?.user.email ?? ''}
        onSignOut={handleSignOut}
      />
    );
  }

  if (portal && developer) {
    return (
      <DeveloperPortal
        developer={developer}
        email={session?.user.email ?? ''}
        onDeveloperUpdate={(next) => setDeveloper(next)}
        onSignOut={handleSignOut}
      />
    );
  }

  return (
    <section className={portal ? 'studio-gate' : 'developer'} id={portal ? undefined : 'developers'}>
      <div className={portal ? 'studio-gate__grid' : 'shell developer__grid'}>
        <div className={portal ? 'studio-gate__intro' : 'developer__intro'}>
          {portal ? (
            variant === 'web-to-apk' ? (
              <>
                <p className="kicker">Web-to-APK Studio</p>
                <h2>Turn a web project into a signed Android app.</h2>
                <p>
                  Sign in with your MeowPack developer account. Upload a ZIP with index.html and assets, configure the
                  Android wrapper and let the isolated build worker produce a real signed APK.
                </p>
                <ul className="developer__facts">
                  <li>One MeowPack account works on the site and in the Android app.</li>
                  <li>Projects are built with the real Android SDK and Gradle — never executed on the website.</li>
                  <li>Finished APKs can be downloaded securely or published straight to MeowPack.</li>
                </ul>
              </>
            ) : (
              <>
                <p className="kicker">Developer studio</p>
                <h2>Give your releases a proper shelf.</h2>
                <p>
                  Sign in with your MeowPack account. Publish from a public GitHub release, manage every listing, reply to
                  reviews and follow installs in one quiet place.
                </p>
                <ul className="developer__facts">
                  <li>One MeowPack account works on the site and in the Android app.</li>
                  <li>Releases are verified from public GitHub repositories owned by your GitHub username.</li>
                  <li>The APK is checked and its SHA-256 checksum is stored before a listing goes live.</li>
                </ul>
              </>
            )
          ) : (
            <>
              <p className="kicker">Developer access</p>
              <h2>Turn your MeowPack account into a developer account.</h2>
              <p>
                Use the account you already made in the Android app, or create one here. Add your studio details, then
                open the web developer studio to publish GitHub releases, edit listings and answer reviews.
              </p>
              <ul className="developer__facts">
                <li>One MeowPack account works on the site and in the app.</li>
                <li>Your developer profile is public. Your email address is not.</li>
                <li>Publishing and app management live in the web developer studio.</li>
              </ul>
            </>
          )}
        </div>

        <div className="access-panel" id="developer-access">
          <div className="panel__head">
            <div className="panel__brand">
              <Mark className="panel__mark" />
              <span>MeowPack account</span>
            </div>
            <span className="panel__state">
              <i className={`dot ${session ? 'dot--bronze' : ''}`} aria-hidden="true" />
              {checking ? 'Checking session' : session ? 'Signed in' : 'Not signed in'}
            </span>
          </div>

          {!backendConfigured ? (
            <div className="notice notice--error" role="alert">
              Account service is not configured for this build. Add the Supabase URL and anon key, then rebuild the site.
            </div>
          ) : checking ? (
            <p className="panel__loading" aria-live="polite">Checking your session…</p>
          ) : !session ? (
            pendingEmail ? (
              <>
                <div className="convert-head">
                  <h3>Verify your email</h3>
                                      <p>
                      We sent a verification code to <strong>{pendingEmail}</strong>. Enter it below to verify this address.
                    </p>
                </div>

                {notice && (
                  <div className={`notice notice--${notice.kind}`} role={notice.kind === 'error' ? 'alert' : 'status'} aria-live="polite">
                    {notice.text}
                  </div>
                )}

                <form id="account-form" onSubmit={handleVerify} noValidate>
                  <div className="field">
                    <label htmlFor="signup-otp">Verification code</label>
                    <input
                      id="signup-otp"
                      name="otp"
                      type="text"
                      className="otp-input"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      placeholder="Code from email"
                      maxLength={10}
                      value={otp}
                      onChange={(event) => setOtp(event.target.value.replace(/\D/g, ''))}
                      required
                    />
                    <p className="field__hint">The code expires after one hour. Check your spam folder if you do not see it.</p>
                  </div>
                  <button type="submit" className="button button--primary form__submit" disabled={verifying}>
                    {verifying ? 'Verifying…' : 'Verify email'}
                  </button>
                </form>

                <p className="field__hint panel__footnote">
                  Did not get the code?{' '}
                  <button type="button" className="text-button" onClick={handleResend} disabled={resending}>
                    {resending ? 'Sending…' : 'Send a new code'}
                  </button>{' '}
                  or{' '}
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => {
                      setPendingEmail(null);
                      setOtp('');
                      setNotice(null);
                    }}
                  >
                    use another email
                  </button>
                  .
                </p>
              </>
            ) : !portal ? (
              <>
                <div className="convert-head">
                  <h3>Open the developer studio</h3>
                  <p>Sign in with your MeowPack account, or create one to start publishing GitHub releases.</p>
                </div>
                <div className="auth-actions">
                  <a className="button button--primary form__submit" href="/portal/signin">
                    Sign in
                  </a>
                  <a className="button button--outline form__submit" href="/portal/signup">
                    Create an account
                  </a>
                </div>
                <p className="field__hint panel__footnote">
                  One MeowPack account works on the site and in the Android app.
                </p>
              </>
            ) : !authMode ? (
              <p className="panel__loading" aria-live="polite">Opening sign in…</p>
            ) : (
              <>
                <div className="convert-head">
                  <h3>{mode === 'signup' ? 'Create your MeowPack account' : 'Sign in to your account'}</h3>
                  <p>
                    {mode === 'signup'
                      ? 'One MeowPack account works on the site and in the Android app. We will email you a verification code to confirm your address.'
                      : 'Use the same email and password as your MeowPack Android app account.'}
                  </p>
                </div>

                {notice && (
                  <div className={`notice notice--${notice.kind}`} role={notice.kind === 'error' ? 'alert' : 'status'} aria-live="polite">
                    {notice.text}
                  </div>
                )}

                {mode === 'login' && resetMode ? (
                  resetStep === 'request' ? (
                    <form id="account-form" onSubmit={handleResetRequest} noValidate>
                      <div className="field">
                        <label htmlFor="reset-email">Account email</label>
                        <input
                          id="reset-email"
                          name="email"
                          type="email"
                          inputMode="email"
                          autoComplete="email"
                          placeholder="you@example.com"
                          value={resetEmail}
                          onChange={(event) => setResetEmail(event.target.value)}
                          required
                        />
                        <p className="field__hint">We will email you a one-time code to reset your password.</p>
                      </div>
                      <button type="submit" className="button button--primary form__submit" disabled={resetBusy}>
                        {resetBusy ? 'Sending code…' : 'Send reset code'}
                      </button>
                      <p className="field__hint panel__footnote">
                        <button type="button" className="text-button" onClick={() => { setResetMode(false); setResetStep('request'); setNotice(null); }}>
                          Back to sign in
                        </button>
                      </p>
                    </form>
                  ) : (
                    <form id="account-form" onSubmit={handleResetComplete} noValidate>
                      <p className="field__hint" style={{ marginTop: 0 }}>Code sent to <strong>{resetEmail.trim().toLowerCase()}</strong>.</p>
                      <div className="field">
                        <label htmlFor="reset-code">Reset code</label>
                        <input
                          id="reset-code"
                          name="otp"
                          type="text"
                          className="otp-input"
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          placeholder="Code from email"
                          maxLength={10}
                          value={resetCode}
                          onChange={(event) => setResetCode(event.target.value.replace(/\D/g, ''))}
                          required
                        />
                      </div>
                      <div className="field">
                        <label htmlFor="reset-password">New password</label>
                        <input
                          id="reset-password"
                          name="new-password"
                          type="password"
                          autoComplete="new-password"
                          placeholder="At least 8 characters"
                          value={resetPassword}
                          onChange={(event) => setResetPassword(event.target.value)}
                          required
                        />
                      </div>
                      <button type="submit" className="button button--primary form__submit" disabled={resetBusy}>
                        {resetBusy ? 'Updating password…' : 'Update password'}
                      </button>
                      <p className="field__hint panel__footnote">
                        <button type="button" className="text-button" onClick={() => { setResetStep('request'); setNotice(null); }}>Send a new code</button>{' '}
                        or{' '}
                        <button type="button" className="text-button" onClick={() => { setResetMode(false); setResetStep('request'); setNotice(null); }}>back to sign in</button>.
                      </p>
                    </form>
                  )
                ) : mode === 'login' ? (
                  <form id="account-form" onSubmit={handleSignIn} noValidate>
                    <div className="field">
                      <label htmlFor="login-email">Email</label>
                      <input
                        id="login-email"
                        name="email"
                        type="email"
                        inputMode="email"
                        autoComplete="email"
                        placeholder="you@example.com"
                        value={email}
                        onChange={(event) => setEmail(event.target.value)}
                        required
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="login-password">Password</label>
                      <input
                        id="login-password"
                        name="password"
                        type="password"
                        autoComplete="current-password"
                        placeholder="Your password"
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                        required
                      />
                    </div>
                    <button type="submit" className="button button--primary form__submit" disabled={submitting}>
                      {submitting ? 'Signing in…' : 'Sign in'}
                    </button>
                    <p className="field__hint panel__footnote">
                      <button type="button" className="text-button" onClick={() => { setResetMode(true); setResetStep('request'); setResetEmail(email); setNotice(null); }}>
                        Forgot password?
                      </button>
                    </p>
                  </form>
                ) : (
                  <form id="account-form" onSubmit={handleSignUp} noValidate>
                    <div className="field">
                      <label htmlFor="signup-name">Your name</label>
                      <input
                        id="signup-name"
                        name="name"
                        type="text"
                        autoComplete="name"
                        placeholder="Name shown on your MeowPack profile"
                        maxLength={60}
                        value={signupName}
                        onChange={(event) => setSignupName(event.target.value)}
                        required
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="signup-email">Email</label>
                      <input
                        id="signup-email"
                        name="email"
                        type="email"
                        inputMode="email"
                        autoComplete="email"
                        placeholder="you@example.com"
                        value={email}
                        onChange={(event) => setEmail(event.target.value)}
                        required
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="signup-password">Password</label>
                      <input
                        id="signup-password"
                        name="password"
                        type="password"
                        autoComplete="new-password"
                        placeholder="At least 8 characters"
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                        required
                      />
                      <p className="field__hint">Use at least 8 characters. We will email you a verification code to confirm your address.</p>
                    </div>
                    <button type="submit" className="button button--primary form__submit" disabled={submitting}>
                      {submitting ? 'Creating account…' : 'Create MeowPack account'}
                    </button>
                  </form>
                )}

                <p className="field__hint panel__footnote">
                  {mode === 'signup' ? (
                    <>
                      Already have an MeowPack account?{' '}
                      <a className="text-button" href="/portal/signin">Sign in</a>
                    </>
                  ) : (
                    <>
                      New to MeowPack?{' '}
                      <a className="text-button" href="/portal/signup">Create an account</a>
                    </>
                  )}
                </p>
              </>
            )
          ) : (
            <>
              <div className="signed-bar">
                <div>
                  <strong>{profile?.display_name || signupName || session.user.email}</strong>
                  <span className="signed-bar__email">{session.user.email}</span>
                </div>
                <button type="button" className="signout" onClick={handleSignOut}>
                  Sign out
                </button>
              </div>

              {notice && (
                <div className={`notice notice--${notice.kind}`} role={notice.kind === 'error' ? 'alert' : 'status'} aria-live="polite">
                  {notice.text}
                </div>
              )}

              {accountLoading ? (
                <p className="panel__loading" aria-live="polite">Loading your developer profile…</p>
              ) : hasDeveloper && developer ? (
                <div className="dev-card">
                  <p className="dev-card__status">
                    <i className="dot dot--bronze" aria-hidden="true" />
                    Developer account active
                  </p>
                  <div className="dev-card__identity">
                    <div className="dev-card__avatar">
                      {developer.avatar_url ? (
                        <img src={developer.avatar_url} alt="" width="56" height="56" />
                      ) : (
                        <span aria-hidden="true">{developer.name.slice(0, 1).toUpperCase()}</span>
                      )}
                    </div>
                    <div>
                      <h3>{developer.name}</h3>
                      <p className="dev-card__handle">{developer.slug}</p>
                    </div>
                  </div>
                  <p className="dev-card__desc">{developer.description}</p>
                  <dl className="dev-card__meta">
                    <div>
                      <dt>GitHub</dt>
                      <dd>
                        <a href={developer.github_profile_url} target="_blank" rel="noreferrer">
                          @{developer.github_username}
                        </a>
                      </dd>
                    </div>
                    {developer.website && (
                      <div>
                        <dt>Website</dt>
                        <dd>
                          <a href={developer.website} target="_blank" rel="noreferrer">
                            {developer.website.replace(/^https:\/\//, '').replace(/\/$/, '')}
                          </a>
                        </dd>
                      </div>
                    )}
                    <div>
                      <dt>Joined</dt>
                      <dd>
                        {new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric' }).format(new Date(developer.created_at))}
                      </dd>
                    </div>
                  </dl>
                  <a className="button button--primary dev-card__cta" href="/portal">
                    Open developer studio
                  </a>
                  <p className="dev-card__note">
                    Publish GitHub releases, edit listings and reply to reviews in the web studio. Publishing from inside
                    the Android app arrives in a later build.
                  </p>
                </div>
              ) : (
                <form onSubmit={handleConvert} noValidate>
                  <div className="convert-head">
                    <h3>Open your developer account</h3>
                    <p>Signed in as {session.user.email}. Add your public details once. You can use an organization or studio name.</p>
                  </div>

                  <div className="field">
                    <label htmlFor="dev-name">Developer or studio name</label>
                    <input
                      id="dev-name"
                      name="developer-name"
                      type="text"
                      autoComplete="organization"
                      placeholder="For example, North Window Studio"
                      maxLength={60}
                      value={devName}
                      onChange={(event) => {
                        const next = event.target.value;
                        setDevName(next);
                        if (!slugTouched) setSlug(slugify(next));
                      }}
                      required
                    />
                  </div>

                  <div className="field__row">
                    <div className="field">
                      <label htmlFor="dev-slug">Storefront address</label>
                      <div className="slug-input">
                        <span>meowpack /</span>
                        <input
                          id="dev-slug"
                          name="developer-slug"
                          type="text"
                          inputMode="url"
                          autoComplete="off"
                          autoCapitalize="none"
                          spellCheck={false}
                          placeholder="your-studio"
                          maxLength={48}
                          value={slug}
                          onChange={(event) => {
                            setSlug(event.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''));
                            setSlugTouched(true);
                          }}
                          required
                        />
                      </div>
                      <p className="field__hint">Lowercase letters, numbers and single hyphens.</p>
                    </div>

                    <div className="field">
                      <label htmlFor="dev-github">GitHub username</label>
                      <div className="slug-input">
                        <span>@</span>
                        <input
                          id="dev-github"
                          name="github-username"
                          type="text"
                          autoComplete="off"
                          autoCapitalize="none"
                          spellCheck={false}
                          placeholder="your-handle"
                          maxLength={39}
                          value={githubUsername}
                          onChange={(event) => setGithubUsername(event.target.value.replace(/^@/, ''))}
                          required
                        />
                      </div>
                      <p className="field__hint">Links to your public GitHub profile.</p>
                    </div>
                  </div>

                  <div className="field">
                    <label htmlFor="dev-description">About your work</label>
                    <textarea
                      id="dev-description"
                      name="description"
                      placeholder="What do you make, and what should people expect from your apps or games?"
                      maxLength={1200}
                      value={description}
                      onChange={(event) => setDescription(event.target.value)}
                      required
                    />
                    <p className="field__hint field__hint--split">
                      <span>Shown on your public developer profile. 20–1200 characters.</span>
                      <span>{description.length} / 1200</span>
                    </p>
                  </div>

                  <div className="field__row">
                    <div className="field">
                      <label htmlFor="dev-website">Website <span className="optional">optional</span></label>
                      <input
                        id="dev-website"
                        name="website"
                        type="url"
                        inputMode="url"
                        autoComplete="url"
                        placeholder="https://your-site.com"
                        value={website}
                        onChange={(event) => setWebsite(event.target.value)}
                      />
                    </div>

                    <div className="field">
                      <label htmlFor="dev-avatar">Avatar link <span className="optional">optional</span></label>
                      <input
                        id="dev-avatar"
                        name="avatar-url"
                        type="url"
                        inputMode="url"
                        autoComplete="off"
                        placeholder="https://…/avatar.png"
                        value={avatarUrl}
                        onChange={(event) => setAvatarUrl(event.target.value)}
                      />
                    </div>
                  </div>

                  <button type="submit" className="button button--primary form__submit" disabled={savingDeveloper}>
                    {savingDeveloper ? 'Creating developer account…' : 'Create developer account'}
                  </button>
                  <p className="field__hint panel__footnote">
                    Your email stays private. Your developer profile becomes visible as soon as you create it.
                  </p>
                </form>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
