import { useEffect, useState } from 'react';
import { Link } from '../../lib/router';
import { adminApi } from '../api';
import { excerpt, fmtDateTime, fmtNumber, fmtRelative, humanize } from '../format';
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
  Select,
  SkeletonRows,
  StatusPill,
  Tabs,
  ticketStatusTone,
  useLoad,
} from '../ui';
import { useAdmin } from '../AdminPage';
import type { AppReportRow, FeedbackRow, Paged } from '../types';

function initialQuery(): { tab: string; open: string | null } {
  const params = new URLSearchParams(window.location.search);
  return { tab: params.get('tab') === 'reports' ? 'reports' : 'feedback', open: params.get('open') };
}

const FEEDBACK_STATUS_OPTIONS = [
  { value: 'all', label: 'All statuses' },
  { value: 'open', label: 'Open' },
  { value: 'in_progress', label: 'In progress' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'dismissed', label: 'Dismissed' },
];

const FEEDBACK_CATEGORY_OPTIONS = [
  { value: 'all', label: 'All categories' },
  { value: 'bug', label: 'Bugs' },
  { value: 'idea', label: 'Ideas' },
  { value: 'question', label: 'Questions' },
  { value: 'other', label: 'Other' },
];

const REPORT_STATUS_OPTIONS = [
  { value: 'all', label: 'All statuses' },
  { value: 'open', label: 'Open' },
  { value: 'reviewing', label: 'Reviewing' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'dismissed', label: 'Dismissed' },
];

const REPORT_REASON_OPTIONS = [
  { value: 'all', label: 'All reasons' },
  { value: 'malware', label: 'Malware or virus' },
  { value: 'broken', label: 'Broken or crashes' },
  { value: 'inappropriate', label: 'Inappropriate' },
  { value: 'policy', label: 'Policy violation' },
  { value: 'other', label: 'Other' },
];

export function FeedbackView() {
  const { overview } = useAdmin();
  const [initial] = useState(initialQuery);
  const [tab, setTab] = useState(initial.tab);

  return (
    <>
      <PageHead
        title="Inbox"
        description="Messages from visitors and reports about listings. Nothing here is visible to developers."
      />
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'feedback', label: 'Feedback', count: overview?.feedback.open },
          { value: 'reports', label: 'App reports', count: overview?.app_reports.open },
        ]}
      />
      {tab === 'feedback' && <FeedbackTab />}
      {tab === 'reports' && <AppReportsTab initialOpen={initial.tab === 'reports' ? initial.open : null} />}
    </>
  );
}

/* Feedback --------------------------------------------------------------------- */

function FeedbackTab() {
  const { toast, refreshOverview } = useAdmin();
  const [status, setStatus] = useState('all');
  const [category, setCategory] = useState('all');
  const [page, setPage] = useState(1);
  const [tick, setTick] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draftStatus, setDraftStatus] = useState('open');
  const [draftNote, setDraftNote] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);

  useEffect(() => {
    setPage(1);
  }, [status, category]);

  const list = useLoad(
    () => adminApi<Paged<FeedbackRow>>('feedback', { status, category, page, pageSize: 25 }),
    [status, category, page, tick],
  );
  const rows = list.data?.rows ?? [];
  const selected = rows.find((row) => row.id === selectedId) ?? null;

  const openRow = (row: FeedbackRow) => {
    setSelectedId(row.id);
    setDraftStatus(row.status);
    setDraftNote(row.note ?? '');
    setDeleteOpen(false);
  };

  const save = async () => {
    if (!selected) return;
    setBusy('save');
    try {
      const result = await adminApi<{ message: string }>('feedback-update', { id: selected.id, status: draftStatus, note: draftNote });
      toast(result.message);
      setTick((value) => value + 1);
      refreshOverview();
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Could not save the feedback.', 'bad');
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    if (!selected) return;
    setBusy('delete');
    try {
      await adminApi('feedback-delete', { id: selected.id });
      toast('Feedback deleted.');
      setDeleteOpen(false);
      setSelectedId(null);
      setTick((value) => value + 1);
      refreshOverview();
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Could not delete the feedback.', 'bad');
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <div className="adm-toolbar">
        <Select value={status} onChange={setStatus} options={FEEDBACK_STATUS_OPTIONS} ariaLabel="Filter by status" />
        <Select value={category} onChange={setCategory} options={FEEDBACK_CATEGORY_OPTIONS} ariaLabel="Filter by category" />
        <button type="button" className="adm-btn adm-btn--quiet adm-btn--icon" onClick={() => setTick((v) => v + 1)} aria-label="Refresh feedback">
          <IconRefresh size={16} />
        </button>
        <span className="adm-toolbar__count">
          {list.data ? `${fmtNumber(list.data.total)} ${list.data.total === 1 ? 'message' : 'messages'}` : 'Loading…'}
        </span>
      </div>

      {list.error && <ErrorNote message={list.error} onRetry={list.reload} />}

      <Panel flush>
        {list.loading && !list.data && <SkeletonRows rows={7} />}
        {list.data && rows.length === 0 && (
          <EmptyState
            title="No messages match."
            hint="Visitors can send feedback from the link in the site footer. Messages land here."
          />
        )}
        {rows.length > 0 && (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>Received</th>
                  <th>Kind</th>
                  <th>Message</th>
                  <th>Page</th>
                  <th>From</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr
                    key={row.id}
                    className="is-clickable"
                    tabIndex={0}
                    onClick={() => openRow(row)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') openRow(row);
                    }}
                  >
                    <td className="adm-muted" title={fmtDateTime(row.created_at)}>
                      {fmtRelative(row.created_at)}
                    </td>
                    <td>
                      <StatusPill tone="idle">{humanize(row.category)}</StatusPill>
                    </td>
                    <td>
                      <span className="adm-celltext">{excerpt(row.body, 110)}</span>
                    </td>
                    <td className="adm-muted">
                      <code className="adm-code adm-code--plain">{row.page || '—'}</code>
                    </td>
                    <td className="adm-muted">{row.email || 'Anonymous'}</td>
                    <td>
                      <StatusPill tone={ticketStatusTone(row.status)}>{humanize(row.status)}</StatusPill>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      {list.data && <Pagination page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onPage={setPage} />}

      {selected && (
        <>
          <Drawer onClose={() => setSelectedId(null)}>
            <DrawerHead title={`${humanize(selected.category)} feedback`} subtitle={fmtDateTime(selected.created_at)} onClose={() => setSelectedId(null)}>
              <div className="adm-drawer__badges">
                <StatusPill tone={ticketStatusTone(selected.status)}>{humanize(selected.status)}</StatusPill>
                {selected.email ? <StatusPill tone="idle">{selected.email}</StatusPill> : <StatusPill tone="idle">Anonymous</StatusPill>}
              </div>
            </DrawerHead>
            <div className="adm-drawer__scroll">
              <blockquote className="adm-quote">{selected.body}</blockquote>
              <div className="adm-section">
                <h3 className="adm-section__title">Details</h3>
                <DetailList
                  items={[
                    { label: 'From', value: selected.email || 'Anonymous visitor' },
                    { label: 'User', value: selected.user_id ? <code className="adm-code">{selected.user_id}</code> : 'Not signed in' },
                    { label: 'Page', value: selected.page ? <code className="adm-code adm-code--plain">{selected.page}</code> : '—' },
                    { label: 'Received', value: fmtDateTime(selected.created_at) },
                    { label: 'Last updated', value: fmtDateTime(selected.updated_at) },
                  ]}
                />
              </div>
              <div className="adm-section">
                <h3 className="adm-section__title">Handling</h3>
                <Field label="Status">
                  <Select value={draftStatus} onChange={setDraftStatus} options={FEEDBACK_STATUS_OPTIONS.filter((o) => o.value !== 'all')} ariaLabel="Feedback status" />
                </Field>
                <Field label="Internal note" hint="Only administrators see this.">
                  <textarea className="adm-textarea" value={draftNote} onChange={(event) => setDraftNote(event.target.value)} rows={3} placeholder="What was done about it?" />
                </Field>
              </div>
            </div>
            <div className="adm-drawer__foot adm-drawer__foot--split">
              <button type="button" className="adm-btn adm-btn--danger adm-btn--sm" onClick={() => setDeleteOpen(true)}>
                Delete
              </button>
              <button type="button" className="adm-btn adm-btn--primary adm-btn--sm" disabled={busy !== null} onClick={() => void save()}>
                {busy === 'save' ? 'Saving…' : 'Save changes'}
              </button>
            </div>
          </Drawer>
          {deleteOpen && (
            <Dialog
              title="Delete this message?"
              description="It disappears from the inbox for good. Use Dismissed instead if you only want to clear it from the open list."
              onClose={() => setDeleteOpen(false)}
              footer={
                <>
                  <button type="button" className="adm-btn" onClick={() => setDeleteOpen(false)} disabled={busy === 'delete'}>
                    Keep message
                  </button>
                  <button type="button" className="adm-btn adm-btn--danger-solid" onClick={() => void remove()} disabled={busy === 'delete'}>
                    {busy === 'delete' ? 'Deleting…' : 'Delete message'}
                  </button>
                </>
              }
            />
          )}
        </>
      )}
    </>
  );
}

/* App reports ------------------------------------------------------------------ */

function AppReportsTab({ initialOpen }: { initialOpen: string | null }) {
  const { toast, refreshOverview } = useAdmin();
  const [status, setStatus] = useState('all');
  const [reason, setReason] = useState('all');
  const [page, setPage] = useState(1);
  const [tick, setTick] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(initialOpen);
  const [draftStatus, setDraftStatus] = useState('open');
  const [draftNote, setDraftNote] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setPage(1);
  }, [status, reason]);

  const list = useLoad(
    () => adminApi<Paged<AppReportRow>>('app-reports', { status, reason, page, pageSize: 25 }),
    [status, reason, page, tick],
  );
  const rows = list.data?.rows ?? [];
  const selected = rows.find((row) => row.id === selectedId) ?? null;

  // Open the drawer for a report linked from the overview, once its row is loaded.
  useEffect(() => {
    if (selectedId && selected && draftStatus === 'open' && draftNote === '') {
      setDraftStatus(selected.status);
      setDraftNote(selected.resolution_note ?? '');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, selected?.id]);

  const openRow = (row: AppReportRow) => {
    setSelectedId(row.id);
    setDraftStatus(row.status);
    setDraftNote(row.resolution_note ?? '');
  };

  const save = async () => {
    if (!selected) return;
    setBusy(true);
    try {
      const result = await adminApi<{ message: string }>('app-report-update', {
        id: selected.id,
        status: draftStatus,
        resolutionNote: draftNote,
      });
      toast(result.message);
      setTick((value) => value + 1);
      refreshOverview();
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Could not save the report.', 'bad');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="adm-toolbar">
        <Select value={status} onChange={setStatus} options={REPORT_STATUS_OPTIONS} ariaLabel="Filter by status" />
        <Select value={reason} onChange={setReason} options={REPORT_REASON_OPTIONS} ariaLabel="Filter by reason" />
        <button type="button" className="adm-btn adm-btn--quiet adm-btn--icon" onClick={() => setTick((v) => v + 1)} aria-label="Refresh app reports">
          <IconRefresh size={16} />
        </button>
        <span className="adm-toolbar__count">
          {list.data ? `${fmtNumber(list.data.total)} ${list.data.total === 1 ? 'report' : 'reports'}` : 'Loading…'}
        </span>
      </div>

      {list.error && <ErrorNote message={list.error} onRetry={list.reload} />}

      <Panel flush>
        {list.loading && !list.data && <SkeletonRows rows={7} />}
        {list.data && rows.length === 0 && (
          <EmptyState
            title="No reports match."
            hint="People can report a listing from its page. Reports land here for a moderator to look at."
          />
        )}
        {rows.length > 0 && (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>Received</th>
                  <th>App</th>
                  <th>Reason</th>
                  <th>Details</th>
                  <th>Reporter</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr
                    key={row.id}
                    className="is-clickable"
                    tabIndex={0}
                    onClick={() => openRow(row)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') openRow(row);
                    }}
                  >
                    <td className="adm-muted" title={fmtDateTime(row.created_at)}>
                      {fmtRelative(row.created_at)}
                    </td>
                    <td>
                      <div className="adm-identity">
                        <Avatar src={row.application?.icon_url} name={row.application?.name || '?'} size={30} square />
                        <div>
                          <strong className="adm-identity__name">{row.application?.name || 'Removed listing'}</strong>
                          <span className="adm-identity__sub">{row.application?.developer?.name || row.application?.slug || '—'}</span>
                        </div>
                      </div>
                    </td>
                    <td>
                      <StatusPill tone={row.reason === 'malware' ? 'bad' : row.reason === 'policy' ? 'warn' : 'idle'}>{row.reason}</StatusPill>
                    </td>
                    <td>
                      <span className="adm-celltext">{excerpt(row.details, 96) || '—'}</span>
                    </td>
                    <td className="adm-muted">{row.reporter_email || 'Anonymous'}</td>
                    <td>
                      <StatusPill tone={ticketStatusTone(row.status)}>{humanize(row.status)}</StatusPill>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      {list.data && <Pagination page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onPage={setPage} />}

      {selected && (
        <Drawer onClose={() => setSelectedId(null)}>
          <DrawerHead
            title={selected.application?.name || 'Removed listing'}
            subtitle={fmtDateTime(selected.created_at)}
            onClose={() => setSelectedId(null)}
          >
            <div className="adm-drawer__badges">
              <StatusPill tone={ticketStatusTone(selected.status)}>{humanize(selected.status)}</StatusPill>
              <StatusPill tone={selected.reason === 'malware' ? 'bad' : selected.reason === 'policy' ? 'warn' : 'idle'}>{selected.reason}</StatusPill>
            </div>
          </DrawerHead>
          <div className="adm-drawer__scroll">
            {selected.details ? (
              <blockquote className="adm-quote">{selected.details}</blockquote>
            ) : (
              <p className="adm-muted-note">The reporter did not add extra details.</p>
            )}
            <div className="adm-section">
              <h3 className="adm-section__title">Report</h3>
              <DetailList
                items={[
                  { label: 'App', value: selected.application?.name || 'Removed listing' },
                  { label: 'Developed by', value: selected.application?.developer?.name || '—' },
                  { label: 'Listing status', value: humanize(selected.application?.status) },
                  { label: 'Reporter', value: selected.reporter_email || 'Anonymous visitor' },
                  { label: 'Reporter account', value: selected.reporter_user_id ? <code className="adm-code">{selected.reporter_user_id}</code> : 'Not signed in' },
                  { label: 'Received', value: fmtDateTime(selected.created_at) },
                  { label: 'Last updated', value: fmtDateTime(selected.updated_at) },
                ]}
              />
              {selected.application ? (
                <Link to="/admin/apps" className="adm-textlink adm-textlink--block">
                  Open the listing in Apps to suspend or remove it
                </Link>
              ) : null}
            </div>
            <div className="adm-section">
              <h3 className="adm-section__title">Handling</h3>
              <Field label="Status">
                <Select
                  value={draftStatus}
                  onChange={setDraftStatus}
                  options={REPORT_STATUS_OPTIONS.filter((o) => o.value !== 'all')}
                  ariaLabel="Report status"
                />
              </Field>
              <Field label="Resolution note" hint="Only administrators see this.">
                <textarea
                  className="adm-textarea"
                  value={draftNote}
                  onChange={(event) => setDraftNote(event.target.value)}
                  rows={3}
                  placeholder="What did you find and what did you do?"
                />
              </Field>
            </div>
          </div>
          <div className="adm-drawer__foot adm-drawer__foot--split">
            <span className="adm-muted-note">Reporter: {selected.reporter_email || 'anonymous'}</span>
            <button type="button" className="adm-btn adm-btn--primary adm-btn--sm" disabled={busy} onClick={() => void save()}>
              {busy ? 'Saving…' : 'Save changes'}
            </button>
          </div>
        </Drawer>
      )}
    </>
  );
}
