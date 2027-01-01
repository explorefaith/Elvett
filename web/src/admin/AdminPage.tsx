import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Mark } from '../components/Mark';
import { Link, navigate, usePathname } from '../lib/router';
import { supabase } from '../lib/supabase';
import { AdminApiError, adminApi, forgetAdminProbe } from './api';
import {
  IconActivity,
  IconAi,
  IconApps,
  IconBadge,
  IconChart,
  IconFeedback,
  IconOverview,
  IconShield,
  IconSignOut,
  IconUsers,
} from './icons';
import type { Overview } from './types';
import { OverviewView } from './views/OverviewView';
import { AppsView } from './views/AppsView';
import { UsersView } from './views/UsersView';
import { DevelopersView } from './views/DevelopersView';
import { SecurityView } from './views/SecurityView';
import { FeedbackView } from './views/FeedbackView';
import { AnalyticsView } from './views/AnalyticsView';
import { AiProvidersView } from './views/AiProvidersView';
import { ActivityView } from './views/ActivityView';

export type AdminMe = { email: string; userId: string };
export type ToastTone = 'ok' | 'bad';

type AdminContextValue = {
  me: AdminMe;
  overview: Overview | null;
  refreshOverview: () => void;
  toast: (message: string, tone?: ToastTone) => void;
};

const AdminContext = createContext<AdminContextValue | null>(null);

export function useAdmin(): AdminContextValue {
  const ctx = useContext(AdminContext);
  if (!ctx) throw new Error('useAdmin must be used inside the admin shell.');
  return ctx;
}

type NavItem = { key: string; path: string; label: string; icon: ReactNode; badge?: 'review' | 'inbox' };
type NavGroup = { label: string; items: NavItem[] };

const NAV: NavGroup[] = [
  {
    label: 'Workspace',
    items: [
      { key: 'overview', path: '/admin', label: 'Overview', icon: <IconOverview size={17} /> },
      { key: 'apps', path: '/admin/apps', label: 'Apps', icon: <IconApps size={17} /> },
      { key: 'users', path: '/admin/users', label: 'Users', icon: <IconUsers size={17} /> },
      { key: 'developers', path: '/admin/developers', label: 'Developers', icon: <IconBadge size={17} /> },
    ],
  },
  {
    label: 'Trust & safety',
    items: [
      { key: 'security', path: '/admin/security', label: 'Security', icon: <IconShield size={17} />, badge: 'review' },
      { key: 'feedback', path: '/admin/feedback', label: 'Inbox', icon: <IconFeedback size={17} />, badge: 'inbox' },
    ],
  },
  {
    label: 'Insights',
    items: [
      { key: 'analytics', path: '/admin/analytics', label: 'Attention', icon: <IconChart size={17} /> },
      { key: 'activity', path: '/admin/activity', label: 'Activity log', icon: <IconActivity size={17} /> },
    ],
  },
  {
    label: 'System',
    items: [{ key: 'ai', path: '/admin/ai', label: 'AI providers', icon: <IconAi size={17} /> }],
  },
];

const VIEW_TITLES: Record<string, string> = {
  overview: 'Overview',
  apps: 'Apps',
  users: 'Users',
  developers: 'Developers',
  security: 'Security',
  feedback: 'Inbox',
  analytics: 'Attention',
  activity: 'Activity log',
  ai: 'AI providers',
};

function viewKeyOf(path: string): string | null {
  if (path === '/admin') return 'overview';
  if (!path.startsWith('/admin/')) return null;
  const key = path.slice('/admin/'.length).split('/')[0];
  return Object.prototype.hasOwnProperty.call(VIEW_TITLES, key) ? key : null;
}

/* Gate states ------------------------------------------------------------------ */

type Gate = { status: 'checking' } | { status: 'signedOut' } | { status: 'notAdmin' } | { status: 'ready'; me: AdminMe };

export function AdminPage() {
  const pathname = usePathname();
  const path = pathname.replace(/\/+$/, '') || '/';
  const [gate, setGate] = useState<Gate>({ status: 'checking' });
  const [overview, setOverview] = useState<Overview | null>(null);
  const [overviewTick, setOverviewTick] = useState(0);
  const [toasts, setToasts] = useState<{ id: number; message: string; tone: ToastTone }[]>([]);
  const toastId = useRef(0);

  const toast = useCallback((message: string, tone: ToastTone = 'ok') => {
    toastId.current += 1;
    const id = toastId.current;
    setToasts((list) => [...list.slice(-2), { id, message, tone }]);
    window.setTimeout(() => setToasts((list) => list.filter((item) => item.id !== id)), tone === 'bad' ? 5200 : 3600);
  }, []);

  const verifySession = useCallback(async () => {
    try {
      const { data } = await supabase.auth.getSession();
      if (!data.session) {
        setGate({ status: 'signedOut' });
        return;
      }
      const result = await adminApi<{ admin: string; userId: string }>('session');
      setGate({ status: 'ready', me: { email: result.admin, userId: result.userId } });
    } catch (error) {
      if (error instanceof AdminApiError && error.status === 403) setGate({ status: 'notAdmin' });
      else setGate({ status: 'signedOut' });
    }
  }, []);

  useEffect(() => {
    void verifySession();
    const { data } = supabase.auth.onAuthStateChange((event) => {
      forgetAdminProbe();
      if (event === 'SIGNED_OUT') setGate({ status: 'signedOut' });
    });
    return () => data.subscription.unsubscribe();
  }, [verifySession]);

  const status = gate.status;
  useEffect(() => {
    if (status !== 'ready') return;
    let active = true;
    adminApi<{ overview: Overview }>('overview')
      .then((result) => {
        if (active) setOverview(result.overview);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [status, overviewTick]);

  const refreshOverview = useCallback(() => setOverviewTick((value) => value + 1), []);
  const signOut = useCallback(async () => {
    await supabase.auth.signOut().catch(() => {});
    forgetAdminProbe();
    setGate({ status: 'signedOut' });
    setOverview(null);
  }, []);

  const key = viewKeyOf(path);
  useEffect(() => {
    document.title = `${key ? VIEW_TITLES[key] : 'Admin'} · MeowPack Admin`;
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [key]);

  if (gate.status === 'checking') {
    return (
      <div className="adm adm-boot">
        <Mark className="adm-brand__mark" />
        <span>Checking your session…</span>
      </div>
    );
  }

  if (gate.status === 'signedOut' || gate.status === 'notAdmin') {
    return (
      <AdminSignIn
        notAdmin={gate.status === 'notAdmin'}
        onSignedIn={async () => {
          await verifySession();
          forgetAdminProbe();
        }}
        onUseAnother={signOut}
      />
    );
  }

  const me = gate.me;
  const badgeFor = (kind?: 'review' | 'inbox'): number => {
    if (!overview || !kind) return 0;
    if (kind === 'review') return overview.queue.manual_review;
    return overview.app_reports.open + overview.feedback.open;
  };

  const contextValue: AdminContextValue = { me, overview, refreshOverview, toast };

  return (
    <AdminContext.Provider value={contextValue}>
      <div className="adm adm-shell">
        <aside className="adm-rail" aria-label="Admin">
          <Link to="/admin" className="adm-rail__brand">
            <Mark className="adm-brand__mark" />
            <span>MeowPack</span>
            <em className="adm-rail__tag">Admin</em>
          </Link>
          <nav className="adm-rail__nav" aria-label="Admin sections">
            {NAV.map((group) => (
              <div key={group.label} className="adm-nav__group">
                <span className="adm-nav__label">{group.label}</span>
                {group.items.map((item) => {
                  const active = key === item.key;
                  const count = badgeFor(item.badge);
                  return (
                    <Link
                      key={item.key}
                      to={item.path}
                      className={`adm-nav__item ${active ? 'is-active' : ''}`.trim()}
                      aria-current={active ? 'page' : undefined}
                    >
                      {item.icon}
                      <span>{item.label}</span>
                      {count > 0 && <span className="adm-nav__count">{count > 99 ? '99+' : count}</span>}
                    </Link>
                  );
                })}
              </div>
            ))}
          </nav>
          <div className="adm-rail__foot">
            <Link to="/" className="adm-nav__item">
              <IconApps size={17} />
              <span>Open storefront</span>
            </Link>
          </div>
        </aside>

        <div className="adm-main">
          <header className="adm-top">
            <span className="adm-top__title">{key ? VIEW_TITLES[key] : 'Not found'}</span>
            <div className="adm-top__right">
              <span className="adm-top__email" title="Signed in as">
                {me.email}
              </span>
              <button type="button" className="adm-btn adm-btn--quiet adm-btn--sm" onClick={() => void signOut()}>
                <IconSignOut size={15} />
                Sign out
              </button>
            </div>
          </header>

          <main className="adm-content" key={key ?? 'missing'}>
            {key === 'overview' && <OverviewView />}
            {key === 'apps' && <AppsView />}
            {key === 'users' && <UsersView />}
            {key === 'developers' && <DevelopersView />}
            {key === 'security' && <SecurityView />}
            {key === 'feedback' && <FeedbackView />}
            {key === 'analytics' && <AnalyticsView />}
            {key === 'ai' && <AiProvidersView />}
            {key === 'activity' && <ActivityView />}
            {!key && (
              <div className="adm-empty">
                <strong>There is no such page.</strong>
                <span>
                  Head back to the <Link to="/admin" className="adm-textlink">overview</Link>.
                </span>
              </div>
            )}
          </main>
        </div>

        <div className="adm-toasts" aria-live="polite">
          {toasts.map((item) => (
            <div key={item.id} className={`adm-toast ${item.tone === 'bad' ? 'adm-toast--bad' : ''}`.trim()}>
              {item.message}
            </div>
          ))}
        </div>
      </div>
    </AdminContext.Provider>
  );
}

/* Sign in ---------------------------------------------------------------------- */

function AdminSignIn({
  notAdmin,
  onSignedIn,
  onUseAnother,
}: {
  notAdmin: boolean;
  onSignedIn: () => Promise<void>;
  onUseAnother: () => Promise<void>;
}) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError('Enter your email and password.');
      return;
    }
    setBusy(true);
    try {
      const { error: authError } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
      if (authError) {
        setError(authError.message.toLowerCase().includes('invalid') ? 'That email and password do not match.' : authError.message);
        setBusy(false);
        return;
      }
      await onSignedIn();
    } catch {
      setError('Could not sign in right now. Try again in a moment.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="adm adm-signin">
      <div className="adm-signin__art">
        <div className="adm-signin__brand">
          <Mark className="adm-brand__mark" />
          <span>MeowPack</span>
        </div>
        <div className="adm-signin__pitch">
          <span className="adm-signin__kicker">Admin panel</span>
          <h2>The back room of the shelf.</h2>
          <p>Listings, people, security reports and the verified badge — kept in one quiet place.</p>
        </div>
        <p className="adm-signin__foot">Access is limited to the addresses listed in ADMIN_EMAILS.</p>
      </div>
      <div className="adm-signin__panel">
        <form className="adm-signin__form" onSubmit={submit}>
          <h1>Sign in</h1>
          <p className="adm-signin__lead">Use your MeowPack account. Only administrators get past this step.</p>
          {notAdmin && (
            <div className="adm-error" role="alert">
              <span>This account isn&apos;t an administrator.</span>
              <button type="button" className="adm-btn adm-btn--sm" onClick={() => void onUseAnother()}>
                Use another account
              </button>
            </div>
          )}
          <label className="adm-field">
            <span className="adm-field__label">Email</span>
            <input
              className="adm-input"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="username"
              placeholder="you@meowpack.store"
              autoFocus
            />
          </label>
          <label className="adm-field">
            <span className="adm-field__label">Password</span>
            <input
              className="adm-input"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="current-password"
              placeholder="••••••••"
            />
          </label>
          {error && (
            <div className="adm-error" role="alert">
              <span>{error}</span>
            </div>
          )}
          <button type="submit" className="adm-btn adm-btn--primary adm-signin__submit" disabled={busy}>
            {busy ? 'Checking…' : 'Continue'}
          </button>
          <button type="button" className="adm-signin__link" onClick={() => navigate('/')}>
            Back to the storefront
          </button>
        </form>
      </div>
    </div>
  );
}

export default AdminPage;
