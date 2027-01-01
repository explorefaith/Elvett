import { useEffect, useState } from 'react';
import { adminApi } from '../api';
import { excerpt, fmtBytes, fmtDateTime, fmtNumber, fmtRelative, humanize } from '../format';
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
  Toggle,
  VerifiedSeal,
  appStatusTone,
  decisionTone,
  riskTone,
  useDebounced,
  useLoad,
} from '../ui';
import { useAdmin } from '../AdminPage';
import type { AppRow, Paged } from '../types';

type AppDetail = AppRow & {
  short_description: string;
  description: string;
  download_size: number;
  sha256: string;
  version_code: number;
  github_release_url: string | null;
  developer: { id: string; name: string; slug: string; avatar_url: string | null; verified: boolean; website: string | null; github_profile_url: string | null } | null;
};

type AppGetResponse = {
  app: AppDetail;
  versions: { version_name: string; version_code: number; release_date: string | null; download_size: number; is_current: boolean }[];
  screenshots: number;
  submission: { id: string; submission_ref: string; status: string; decision: string | null; risk_score: number | null; created_at: string; completed_at: string | null } | null;
  report: { id: string; report_ref: string; decision: string | null; risk_score: number | null; ai_report_status: string | null; summary: string; generated_at: string | null; token_revoked_at: string | null } | null;
  open_reports: number;
  publish_blocker: string | null;
};

const STATUS_OPTIONS = [
  { value: 'all', label: 'All statuses' },
  { value: 'published', label: 'Published' },
  { value: 'draft', label: 'Drafts' },
  { value: 'pending_review', label: 'Pending review' },
  { value: 'suspended', label: 'Suspended' },
  { value: 'rejected', label: 'Rejected' },
];

const DEMO_OPTIONS = [
  { value: '', label: 'Real and sample listings' },
  { value: 'real', label: 'Real listings only' },
  { value: 'demo', label: 'Sample listings only' },
];

const SORT_OPTIONS = [
  { value: 'updated', label: 'Recently updated' },
  { value: 'created', label: 'Newest first' },
  { value: 'published', label: 'Recently published' },
  { value: 'downloads', label: 'Most downloaded' },
  { value: 'views', label: 'Most viewed' },
  { value: 'rating', label: 'Highest rated' },
  { value: 'name', label: 'Name A–Z' },
];

export function AppsView() {
  const { toast, refreshOverview } = useAdmin();
  const [query, setQuery] = useState('');
  const debounced = useDebounced(query, 250);
  const [status, setStatus] = useState('all');
  const [demo, setDemo] = useState('');
  const [sort, setSort] = useState('updated');
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    setPage(1);
  }, [debounced, status, demo, sort]);

  const list = useLoad(
    () => adminApi<Paged<AppRow>>('apps', { query: debounced, status, demo, sort, page, pageSize: 25 }),
    [debounced, status, demo, sort, page, tick],
  );

  const refresh = () => {
    setTick((value) => value + 1);
    refreshOverview();
  };

  const rows = list.data?.rows ?? [];
  const filtered = Boolean(debounced || status !== 'all' || demo);

  return (
    <>
      <PageHead
        title="Apps"
        description="Every listing on MeowPack, live or not. Publish, feature, suspend or remove them, and see what the scanner found."
      />
      <div className="adm-toolbar">
        <SearchInput value={query} onChange={setQuery} placeholder="Search name, slug or package" width={280} />
        <Select value={status} onChange={setStatus} options={STATUS_OPTIONS} ariaLabel="Filter by status" />
        <Select value={demo} onChange={setDemo} options={DEMO_OPTIONS} ariaLabel="Filter by listing kind" />
        <Select value={sort} onChange={setSort} options={SORT_OPTIONS} ariaLabel="Sort listings" />
        <button type="button" className="adm-btn adm-btn--quiet adm-btn--icon" onClick={refresh} aria-label="Refresh listings">
          <IconRefresh size={16} />
        </button>
        <span className="adm-toolbar__count">
          {list.data ? `${fmtNumber(list.data.total)} ${list.data.total === 1 ? 'listing' : 'listings'}` : 'Loading…'}
        </span>
      </div>

      {list.error && <ErrorNote message={list.error} onRetry={list.reload} />}

      <Panel flush>
        {list.loading && !list.data && <SkeletonRows rows={8} />}
        {list.data && rows.length === 0 && (
          <EmptyState
            title={filtered ? 'No listings match those filters.' : 'No listings yet.'}
            hint={filtered ? 'Try a different search or clear the filters.' : 'Apps appear here once a developer submits a release.'}
          >
            {filtered && (
              <button
                type="button"
                className="adm-btn adm-btn--sm"
                onClick={() => {
                  setQuery('');
                  setStatus('all');
                  setDemo('');
                }}
              >
                Clear filters
              </button>
            )}
          </EmptyState>
        )}
        {rows.length > 0 && (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>App</th>
                  <th>Developer</th>
                  <th>Category</th>
                  <th>Status</th>
                  <th className="adm-num">Views</th>
                  <th className="adm-num">Downloads</th>
                  <th>Updated</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((app) => (
                  <tr
                    key={app.id}
                    className="is-clickable"
                    tabIndex={0}
                    onClick={() => setSelectedId(app.id)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') setSelectedId(app.id);
                    }}
                  >
                    <td>
                      <div className="adm-identity">
                        <Avatar src={app.icon_url} name={app.name} size={34} square />
                        <div>
                          <strong className="adm-identity__name">{app.name}</strong>
                          <span className="adm-identity__sub">{app.package_name}</span>
                        </div>
                      </div>
                    </td>
                    <td>
                      <span className="adm-inline">
                        {app.developer?.name || '—'}
                        {app.developer?.verified && <VerifiedSeal size={14} />}
                      </span>
                    </td>
                    <td className="adm-muted">{app.category?.name || '—'}</td>
                    <td>
                      <span className="adm-inline adm-gap">
                        <StatusPill tone={appStatusTone(app.status)}>{humanize(app.status)}</StatusPill>
                        {app.is_demo_listing && <StatusPill tone="idle">Sample</StatusPill>}
                      </span>
                    </td>
                    <td className="adm-num">{fmtNumber(app.view_count)}</td>
                    <td className="adm-num">{fmtNumber(app.download_count)}</td>
                    <td className="adm-muted" title={fmtDateTime(app.updated_at)}>
                      {fmtRelative(app.updated_at)}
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
        <AppDrawer
          appId={selectedId}
          onClose={() => setSelectedId(null)}
          onChanged={() => {
            refresh();
            toast('Listing updated.');
          }}
        />
      )}
    </>
  );
}

function AppDrawer({ appId, onClose, onChanged }: { appId: string; onClose: () => void; onChanged: () => void }) {
  const { toast } = useAdmin();
  const [tick, setTick] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [confirmSlug, setConfirmSlug] = useState('');
  const detail = useLoad(() => adminApi<AppGetResponse>('app-get', { appId }), [appId, tick]);

  const reload = () => setTick((value) => value + 1);

  const setStatus = async (status: string) => {
    setBusy(status);
    try {
      const result = await adminApi<{ message: string }>('app-status', { appId, status });
      toast(result.message);
      reload();
      onChanged();
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Could not update the listing.', 'bad');
    } finally {
      setBusy(null);
    }
  };

  const setFlag = async (patch: { isFeatured?: boolean; isEditorPick?: boolean }) => {
    setBusy('flags');
    try {
      const result = await adminApi<{ message: string }>('app-flags', { appId, ...patch });
      toast(result.message);
      reload();
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Could not update the flags.', 'bad');
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    setBusy('delete');
    try {
      const result = await adminApi<{ message: string }>('app-delete', { appId, confirmSlug: confirmSlug.trim() });
      toast(result.message);
      setDeleteOpen(false);
      onChanged();
      onClose();
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Could not delete the listing.', 'bad');
      setBusy(null);
    }
  };

  if (!detail.data) {
    return (
      <Drawer onClose={onClose}>
        <DrawerHead title="Loading listing…" onClose={onClose} />
        <div className="adm-drawer__scroll">
          {detail.error ? <ErrorNote message={detail.error} onRetry={detail.reload} /> : <SkeletonRows rows={6} />}
        </div>
      </Drawer>
    );
  }

  const { app, versions, submission, report, publish_blocker, open_reports, screenshots } = detail.data;
  const canPublish = app.status !== 'published';
  const canUnpublish = app.status === 'published';
  const canSuspend = app.status === 'published';
  const canReject = app.status === 'draft' || app.status === 'pending_review';

  return (
    <>
      <Drawer onClose={onClose}>
        <DrawerHead title={app.name} subtitle={app.slug} onClose={onClose}>
          <div className="adm-drawer__badges">
            <StatusPill tone={appStatusTone(app.status)}>{humanize(app.status)}</StatusPill>
            {app.is_demo_listing && <StatusPill tone="idle">Sample listing</StatusPill>}
            {app.is_featured && <StatusPill tone="info">Featured</StatusPill>}
            {app.is_editor_pick && <StatusPill tone="info">Editor&apos;s pick</StatusPill>}
          </div>
        </DrawerHead>
        <div className="adm-drawer__scroll">
          <div className="adm-apphead">
            <Avatar src={app.icon_url} name={app.name} size={56} square />
            <div>
              <strong>{app.name}</strong>
              <span className="adm-inline">
                {app.developer?.name || 'Unknown developer'}
                {app.developer?.verified && <VerifiedSeal size={14} />}
              </span>
              <span className="adm-muted">
                {app.category?.name || 'No category'} · {app.app_type === 'game' ? 'Game' : 'App'}
              </span>
            </div>
          </div>
          <p className="adm-apphead__desc">{excerpt(app.short_description || app.description, 220)}</p>

          <div className="adm-section">
            <h3 className="adm-section__title">Listing status</h3>
            <div className="adm-actions-row">
              {canPublish && (
                <button
                  type="button"
                  className="adm-btn adm-btn--primary adm-btn--sm"
                  disabled={busy !== null || Boolean(publish_blocker)}
                  title={publish_blocker ?? undefined}
                  onClick={() => void setStatus('published')}
                >
                  {busy === 'published' ? 'Publishing…' : 'Publish'}
                </button>
              )}
              {canUnpublish && (
                <button type="button" className="adm-btn adm-btn--sm" disabled={busy !== null} onClick={() => void setStatus('draft')}>
                  {busy === 'draft' ? 'Moving…' : 'Unpublish'}
                </button>
              )}
              {canSuspend && (
                <button
                  type="button"
                  className="adm-btn adm-btn--danger adm-btn--sm"
                  disabled={busy !== null}
                  onClick={() => void setStatus('suspended')}
                >
                  {busy === 'suspended' ? 'Suspending…' : 'Suspend'}
                </button>
              )}
              {canReject && (
                <button
                  type="button"
                  className="adm-btn adm-btn--danger adm-btn--sm"
                  disabled={busy !== null}
                  onClick={() => void setStatus('rejected')}
                >
                  {busy === 'rejected' ? 'Saving…' : 'Reject'}
                </button>
              )}
              <a className="adm-btn adm-btn--quiet adm-btn--sm" href={`/app/${encodeURIComponent(app.slug)}`} target="_blank" rel="noreferrer">
                Open public page
              </a>
            </div>
            {publish_blocker && <p className="adm-note adm-note--warn">{publish_blocker}</p>}
          </div>

          <div className="adm-section">
            <h3 className="adm-section__title">Storefront placement</h3>
            <div className="adm-toggle-row">
              <div>
                <strong>Featured</strong>
                <span>Shown in the featured spots on the home page.</span>
              </div>
              <Toggle
                label="Featured"
                checked={app.is_featured}
                disabled={busy !== null}
                onChange={(checked) => void setFlag({ isFeatured: checked })}
              />
            </div>
            <div className="adm-toggle-row">
              <div>
                <strong>Editor&apos;s pick</strong>
                <span>Marks the listing as a hand-picked recommendation.</span>
              </div>
              <Toggle
                label="Editor's pick"
                checked={app.is_editor_pick}
                disabled={busy !== null}
                onChange={(checked) => void setFlag({ isEditorPick: checked })}
              />
            </div>
          </div>

          <div className="adm-section">
            <h3 className="adm-section__title">Details</h3>
            <DetailList
              items={[
                { label: 'Package', value: <code className="adm-code">{app.package_name}</code> },
                { label: 'Version', value: app.version_name ? `${app.version_name} (${app.version_code})` : '—' },
                { label: 'Size', value: fmtBytes(app.download_size) },
                { label: 'Views', value: fmtNumber(app.view_count) },
                { label: 'Downloads', value: fmtNumber(app.download_count) },
                { label: 'Rating', value: app.rating_count > 0 ? `${Number(app.rating_avg).toFixed(2)} from ${fmtNumber(app.rating_count)}` : 'No ratings yet' },
                { label: 'Screenshots', value: fmtNumber(screenshots) },
                { label: 'Created', value: fmtDateTime(app.created_at) },
                { label: 'Published', value: app.published_at ? fmtDateTime(app.published_at) : 'Never' },
                { label: 'Updated', value: fmtDateTime(app.updated_at) },
                {
                  label: 'SHA-256',
                  value: app.sha256 ? <code className="adm-code adm-code--wrap" title={app.sha256}>{app.sha256}</code> : '—',
                },
              ]}
            />
          </div>

          <div className="adm-section">
            <h3 className="adm-section__title">Security</h3>
            {!submission && !report && <p className="adm-muted-note">No verification submission has been recorded for this listing.</p>}
            {submission && (
              <DetailList
                items={[
                  {
                    label: 'Latest submission',
                    value: (
                      <span className="adm-inline adm-gap">
                        <StatusPill tone={decisionTone(submission.decision || submission.status === 'rejected' ? submission.decision || 'rejected' : 'manual_review')}>
                          {humanize(submission.decision || submission.status)}
                        </StatusPill>
                        <code className="adm-code">{submission.submission_ref}</code>
                      </span>
                    ),
                  },
                  { label: 'Risk score', value: submission.risk_score === null ? '—' : <StatusPill tone={riskTone(submission.risk_score)}>{submission.risk_score} / 100</StatusPill> },
                  { label: 'Submitted', value: fmtDateTime(submission.created_at) },
                  { label: 'Completed', value: submission.completed_at ? fmtDateTime(submission.completed_at) : 'Still running' },
                ]}
              />
            )}
            {report && (
              <div className="adm-report-block">
                <div className="adm-inline adm-gap">
                  <StatusPill tone={decisionTone(report.decision)}>{humanize(report.decision)}</StatusPill>
                  {report.risk_score !== null && <StatusPill tone={riskTone(report.risk_score)}>Risk {report.risk_score}</StatusPill>}
                  {report.token_revoked_at && <StatusPill tone="idle">Report link revoked</StatusPill>}
                  <code className="adm-code">{report.report_ref}</code>
                </div>
                {report.summary && <p className="adm-report-block__summary">{excerpt(report.summary, 260)}</p>}
              </div>
            )}
            {open_reports > 0 && (
              <p className="adm-note adm-note--warn">
                {open_reports} open {open_reports === 1 ? 'report' : 'reports'} from users. See the Inbox.
              </p>
            )}
            {versions.length > 0 && (
              <div className="adm-versions">
                {versions.map((version) => (
                  <div key={version.version_code} className="adm-versions__row">
                    <span>
                      <strong>{version.version_name}</strong>
                      {version.is_current && <StatusPill tone="ok">Current</StatusPill>}
                    </span>
                    <span className="adm-muted">
                      {fmtBytes(version.download_size)} · {version.release_date ? fmtDateTime(version.release_date) : 'No date'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="adm-section adm-section--danger">
            <h3 className="adm-section__title">Danger zone</h3>
            <p className="adm-muted-note">
              Deleting removes the listing, its versions, screenshots and view history. This cannot be undone.
            </p>
            <button type="button" className="adm-btn adm-btn--danger adm-btn--sm" onClick={() => { setConfirmSlug(''); setDeleteOpen(true); }}>
              Delete listing
            </button>
          </div>
        </div>
      </Drawer>

      {deleteOpen && (
        <Dialog
          title={`Delete ${app.name}?`}
          description={
            <>
              This cannot be undone. Type <code className="adm-code">{app.slug}</code> below to confirm.
            </>
          }
          onClose={() => setDeleteOpen(false)}
          footer={
            <>
              <button type="button" className="adm-btn" onClick={() => setDeleteOpen(false)}>
                Keep listing
              </button>
              <button
                type="button"
                className="adm-btn adm-btn--danger-solid"
                disabled={confirmSlug.trim().toLowerCase() !== app.slug.toLowerCase() || busy === 'delete'}
                onClick={() => void remove()}
              >
                {busy === 'delete' ? 'Deleting…' : 'Delete permanently'}
              </button>
            </>
          }
        >
          <Field label="Listing slug">
            <input
              className="adm-input"
              value={confirmSlug}
              onChange={(event) => setConfirmSlug(event.target.value)}
              placeholder={app.slug}
              autoComplete="off"
              autoFocus
            />
          </Field>
        </Dialog>
      )}
    </>
  );
}
