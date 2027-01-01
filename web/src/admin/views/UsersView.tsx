import { useEffect, useState } from 'react';
import { Link } from '../../lib/router';
import { adminApi } from '../api';
import { excerpt, fmtDate, fmtDateTime, fmtNumber, fmtRelative, humanize } from '../format';
import { IconRefresh } from '../icons';
import {
  Avatar,
  DetailList,
  Dialog,
  Drawer,
  DrawerHead,
  EmptyState,
  ErrorNote,
  Field,
  PageHead,
  Pagination,
  Panel,
  SearchInput,
  Select,
  SkeletonRows,
  StatusPill,
  VerifiedSeal,
  appStatusTone,
  useDebounced,
  useLoad,
} from '../ui';
import { useAdmin } from '../AdminPage';
import type { Paged, UserRow } from '../types';

type UserGet = {
  user: UserRow;
  apps: { id: string; name: string; slug: string; status: string; download_count: number; view_count: number; is_demo_listing: boolean; updated_at: string }[];
  reviews: { rating: number; title: string | null; body: string | null; created_at: string; application: { id: string; name: string; slug: string } | null }[];
  downloads: { created_at: string; application: { id: string; name: string; slug: string } | null }[];
  feedback: { category: string; body: string; status: string; created_at: string }[];
  app_reports: { reason: string; details: string | null; status: string; created_at: string; application: { id: string; name: string; slug: string } | null }[];
};

const FILTER_OPTIONS = [
  { value: 'all', label: 'Everyone' },
  { value: 'developers', label: 'Developers' },
  { value: 'banned', label: 'Banned' },
  { value: 'unconfirmed', label: 'Unconfirmed email' },
];

const SORT_OPTIONS = [
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'email', label: 'Email A–Z' },
  { value: 'apps', label: 'Most apps' },
  { value: 'downloads', label: 'Most downloads' },
  { value: 'last_active', label: 'Recently active' },
  { value: 'last_sign_in', label: 'Recently signed in' },
];

export function UsersView() {
  const [query, setQuery] = useState('');
  const debounced = useDebounced(query, 250);
  const [filter, setFilter] = useState('all');
  const [sort, setSort] = useState('newest');
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    setPage(1);
  }, [debounced, filter, sort]);

  const list = useLoad(
    () => adminApi<Paged<UserRow>>('users', { query: debounced, filter, sort, page, pageSize: 25 }),
    [debounced, filter, sort, page, tick],
  );

  const rows = list.data?.rows ?? [];
  const filtered = Boolean(debounced || filter !== 'all');

  return (
    <>
      <PageHead
        title="Users"
        description="Everyone with a MeowPack account. Look up a person, see what they have done, and step in when needed."
      />
      <div className="adm-toolbar">
        <SearchInput value={query} onChange={setQuery} placeholder="Search email, name or username" width={280} />
        <Select value={filter} onChange={setFilter} options={FILTER_OPTIONS} ariaLabel="Filter accounts" />
        <Select value={sort} onChange={setSort} options={SORT_OPTIONS} ariaLabel="Sort accounts" />
        <button type="button" className="adm-btn adm-btn--quiet adm-btn--icon" onClick={() => setTick((v) => v + 1)} aria-label="Refresh accounts">
          <IconRefresh size={16} />
        </button>
        <span className="adm-toolbar__count">
          {list.data ? `${fmtNumber(list.data.total)} ${list.data.total === 1 ? 'account' : 'accounts'}` : 'Loading…'}
        </span>
      </div>

      {list.error && <ErrorNote message={list.error} onRetry={list.reload} />}

      <Panel flush>
        {list.loading && !list.data && <SkeletonRows rows={8} />}
        {list.data && rows.length === 0 && (
          <EmptyState
            title={filtered ? 'No accounts match.' : 'No accounts yet.'}
            hint={filtered ? 'Try another search or filter.' : 'People appear here as soon as they sign up.'}
          />
        )}
        {rows.length > 0 && (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>Account</th>
                  <th>Role</th>
                  <th className="adm-num">Apps</th>
                  <th className="adm-num">Downloads</th>
                  <th className="adm-num">Reviews</th>
                  <th>Joined</th>
                  <th>Last active</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((user) => (
                  <tr
                    key={user.id}
                    className="is-clickable"
                    tabIndex={0}
                    onClick={() => setSelectedId(user.id)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') setSelectedId(user.id);
                    }}
                  >
                    <td>
                      <div className="adm-identity">
                        <Avatar src={user.profile?.avatar_url} name={user.profile?.display_name || user.email} size={32} />
                        <div>
                          <strong className="adm-identity__name">{user.profile?.display_name || user.email.split('@')[0]}</strong>
                          <span className="adm-identity__sub">{user.email}</span>
                        </div>
                      </div>
                    </td>
                    <td>
                      {user.developer ? (
                        <span className="adm-inline adm-gap">
                          <StatusPill tone="info">Developer</StatusPill>
                          {user.developer.verified && <VerifiedSeal size={14} />}
                        </span>
                      ) : (
                        <span className="adm-muted">Member</span>
                      )}
                    </td>
                    <td className="adm-num">{user.apps_total || '—'}</td>
                    <td className="adm-num">{fmtNumber(user.downloads)}</td>
                    <td className="adm-num">{fmtNumber(user.reviews)}</td>
                    <td className="adm-muted">{fmtDate(user.created_at)}</td>
                    <td className="adm-muted" title={user.last_active ? fmtDateTime(user.last_active) : undefined}>
                      {user.last_active ? fmtRelative(user.last_active) : '—'}
                    </td>
                    <td>
                      {user.banned_until ? (
                        <StatusPill tone="bad">Banned</StatusPill>
                      ) : user.email_confirmed_at ? (
                        <span className="adm-muted">Active</span>
                      ) : (
                        <StatusPill tone="warn">Unconfirmed</StatusPill>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      {list.data && (
        <Pagination page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onPage={setPage} />
      )}

      {selectedId && (
        <UserDrawer
          userId={selectedId}
          onClose={() => setSelectedId(null)}
          onChanged={() => setTick((value) => value + 1)}
        />
      )}
    </>
  );
}

function UserDrawer({ userId, onClose, onChanged }: { userId: string; onClose: () => void; onChanged: () => void }) {
  const { me, toast, refreshOverview } = useAdmin();
  const [tick, setTick] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [banChoice, setBanChoice] = useState('7d');
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [confirmEmail, setConfirmEmail] = useState('');
  const detail = useLoad(() => adminApi<UserGet>('user-get', { userId }), [userId, tick]);

  const reload = () => setTick((value) => value + 1);
  const changed = () => {
    reload();
    onChanged();
    refreshOverview();
  };

  const run = async (key: string, action: string, payload: Record<string, unknown>, after?: () => void) => {
    setBusy(key);
    try {
      const result = await adminApi<{ message: string }>(action, { userId, ...payload });
      toast(result.message);
      changed();
      after?.();
    } catch (error) {
      toast(error instanceof Error ? error.message : 'That did not work.', 'bad');
    } finally {
      setBusy(null);
    }
  };

  if (!detail.data) {
    return (
      <Drawer onClose={onClose}>
        <DrawerHead title="Loading account…" onClose={onClose} />
        <div className="adm-drawer__scroll">
          {detail.error ? <ErrorNote message={detail.error} onRetry={detail.reload} /> : <SkeletonRows rows={6} />}
        </div>
      </Drawer>
    );
  }

  const { user, apps, reviews, downloads, feedback, app_reports } = detail.data;
  const self = user.id === me.userId;
  const isBanned = Boolean(user.banned_until);
  const displayName = user.profile?.display_name || user.email.split('@')[0];

  return (
    <>
      <Drawer onClose={onClose}>
        <DrawerHead title={displayName} subtitle={user.email} onClose={onClose}>
          <div className="adm-drawer__badges">
            {user.developer ? <StatusPill tone="info">Developer</StatusPill> : <StatusPill tone="idle">Member</StatusPill>}
            {user.developer?.verified && <StatusPill tone="info">Verified</StatusPill>}
            {isBanned && <StatusPill tone="bad">Banned</StatusPill>}
            {!user.email_confirmed_at && <StatusPill tone="warn">Email unconfirmed</StatusPill>}
          </div>
        </DrawerHead>
        <div className="adm-drawer__scroll">
          <div className="adm-statrow">
            <div>
              <span>Downloads</span>
              <strong>{fmtNumber(user.downloads)}</strong>
            </div>
            <div>
              <span>Views</span>
              <strong>{fmtNumber(user.views)}</strong>
            </div>
            <div>
              <span>Reviews</span>
              <strong>{fmtNumber(user.reviews)}</strong>
            </div>
            <div>
              <span>Saves</span>
              <strong>{fmtNumber(user.saves)}</strong>
            </div>
          </div>

          <div className="adm-section">
            <h3 className="adm-section__title">Account</h3>
            <DetailList
              items={[
                { label: 'User ID', value: <code className="adm-code">{user.id}</code> },
                { label: 'Username', value: user.profile?.username ? `@${user.profile.username}` : 'Not set' },
                { label: 'Joined', value: fmtDateTime(user.created_at) },
                { label: 'Email confirmed', value: user.email_confirmed_at ? fmtDateTime(user.email_confirmed_at) : 'Not yet' },
                { label: 'Last sign in', value: user.last_sign_in_at ? fmtDateTime(user.last_sign_in_at) : 'Never' },
                { label: 'Last active', value: user.last_active ? fmtDateTime(user.last_active) : 'No activity yet' },
                ...(isBanned ? [{ label: 'Banned until', value: fmtDateTime(user.banned_until) }] : []),
              ]}
            />
          </div>

          {user.developer && (
            <div className="adm-section">
              <h3 className="adm-section__title">Developer profile</h3>
              <DetailList
                items={[
                  {
                    label: 'Developer',
                    value: (
                      <span className="adm-inline adm-gap">
                        {user.developer.name}
                        {user.developer.verified && <VerifiedSeal size={14} />}
                      </span>
                    ),
                  },
                  { label: 'Slug', value: user.developer.slug },
                  { label: 'Published apps', value: `${user.apps_published} of ${user.apps_total}` },
                ]}
              />
              <Link to="/admin/developers" className="adm-textlink adm-textlink--block">
                Manage the verified badge in Developers
              </Link>
            </div>
          )}

          <div className="adm-section">
            <h3 className="adm-section__title">Account actions</h3>
            {self && <p className="adm-note">This is your own account. It cannot be banned or deleted here.</p>}
            {!self && (
              <>
                {isBanned ? (
                  <div className="adm-actions-row">
                    <button type="button" className="adm-btn adm-btn--sm" disabled={busy !== null} onClick={() => void run('ban', 'user-ban', { ban: 'none' })}>
                      {busy === 'ban' ? 'Working…' : 'Lift the ban'}
                    </button>
                  </div>
                ) : (
                  <div className="adm-inline adm-gap adm-wrap">
                    <Select
                      value={banChoice}
                      onChange={setBanChoice}
                      ariaLabel="Ban length"
                      options={[
                        { value: '24h', label: 'Ban for 24 hours' },
                        { value: '7d', label: 'Ban for 7 days' },
                        { value: '30d', label: 'Ban for 30 days' },
                        { value: 'permanent', label: 'Ban permanently' },
                      ]}
                    />
                    <button type="button" className="adm-btn adm-btn--danger adm-btn--sm" disabled={busy !== null} onClick={() => void run('ban', 'user-ban', { ban: banChoice })}>
                      {busy === 'ban' ? 'Working…' : 'Ban account'}
                    </button>
                  </div>
                )}
                <div className="adm-actions-row">
                  <button type="button" className="adm-btn adm-btn--sm" disabled={busy !== null} onClick={() => void run('reset', 'user-send-reset', {})}>
                    {busy === 'reset' ? 'Sending…' : 'Send password reset'}
                  </button>
                  <button type="button" className="adm-btn adm-btn--danger adm-btn--sm" disabled={busy !== null} onClick={() => { setConfirmEmail(''); setDeleteOpen(true); }}>
                    Delete account
                  </button>
                </div>
              </>
            )}
          </div>

          {apps.length > 0 && (
            <div className="adm-section">
              <h3 className="adm-section__title">Listings ({apps.length})</h3>
              <ul className="adm-list">
                {apps.map((app) => (
                  <li key={app.id}>
                    <Link to="/admin/apps" className="adm-listrow">
                      <span className="adm-listrow__main">
                        <strong>{app.name}</strong>
                        <StatusPill tone={appStatusTone(app.status)}>{humanize(app.status)}</StatusPill>
                        {app.is_demo_listing && <StatusPill tone="idle">Sample</StatusPill>}
                      </span>
                      <span className="adm-listrow__meta">
                        {fmtNumber(app.view_count)} views · {fmtNumber(app.download_count)} downloads · updated {fmtRelative(app.updated_at)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {(reviews.length > 0 || downloads.length > 0) && (
            <div className="adm-section">
              <h3 className="adm-section__title">Recent activity</h3>
              <ul className="adm-timeline">
                {reviews.slice(0, 5).map((review, index) => (
                  <li key={`r-${index}`}>
                    <span className="adm-timeline__dot" />
                    <div>
                      <strong>
                        Rated {review.application?.name || 'an app'} {review.rating}/5
                      </strong>
                      {review.body && <span>{excerpt(review.body, 120)}</span>}
                      <em>{fmtRelative(review.created_at)}</em>
                    </div>
                  </li>
                ))}
                {downloads.slice(0, 5).map((download, index) => (
                  <li key={`d-${index}`}>
                    <span className="adm-timeline__dot" />
                    <div>
                      <strong>Downloaded {download.application?.name || 'an app'}</strong>
                      <em>{fmtRelative(download.created_at)}</em>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {(feedback.length > 0 || app_reports.length > 0) && (
            <div className="adm-section">
              <h3 className="adm-section__title">Messages sent</h3>
              <ul className="adm-list">
                {app_reports.map((report, index) => (
                  <li key={`ar-${index}`}>
                    <div className="adm-listrow adm-listrow--static">
                      <span className="adm-listrow__main">
                        <strong>Reported {report.application?.name || 'an app'}</strong>
                        <StatusPill tone="idle">{report.reason}</StatusPill>
                      </span>
                      {report.details && <span className="adm-listrow__meta">{excerpt(report.details, 140)}</span>}
                    </div>
                  </li>
                ))}
                {feedback.map((entry, index) => (
                  <li key={`fb-${index}`}>
                    <div className="adm-listrow adm-listrow--static">
                      <span className="adm-listrow__main">
                        <strong>Feedback about {entry.category}</strong>
                        <StatusPill tone="idle">{humanize(entry.status)}</StatusPill>
                      </span>
                      <span className="adm-listrow__meta">{excerpt(entry.body, 140)}</span>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </Drawer>

      {deleteOpen && (
        <Dialog
          title={`Delete ${user.email}?`}
          description={
            <>
              The account, its developer profile and listings are removed permanently. Type the email below to confirm.
            </>
          }
          onClose={() => setDeleteOpen(false)}
          footer={
            <>
              <button type="button" className="adm-btn" onClick={() => setDeleteOpen(false)}>
                Keep account
              </button>
              <button
                type="button"
                className="adm-btn adm-btn--danger-solid"
                disabled={confirmEmail.trim().toLowerCase() !== user.email.toLowerCase() || busy === 'delete'}
                onClick={() => void run('delete', 'user-delete', { confirmEmail: confirmEmail.trim() }, () => { setDeleteOpen(false); onClose(); })}
              >
                {busy === 'delete' ? 'Deleting…' : 'Delete permanently'}
              </button>
            </>
          }
        >
          <Field label="Account email">
            <input
              className="adm-input"
              value={confirmEmail}
              onChange={(event) => setConfirmEmail(event.target.value)}
              placeholder={user.email}
              autoComplete="off"
              autoFocus
            />
          </Field>
        </Dialog>
      )}
    </>
  );
}
