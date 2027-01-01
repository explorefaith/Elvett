import { useEffect, useState } from 'react';
import { adminApi, verificationApi } from '../api';
import { DecisionDialog } from '../DecisionDialog';
import { excerpt, fmtDate, fmtDateTime, fmtNumber, fmtRelative, humanize } from '../format';
import { IconRefresh } from '../icons';
import {
  DetailList,
  Dialog,
  Drawer,
  DrawerHead,
  EmptyState,
  ErrorNote,
  PageHead,
  Pagination,
  Panel,
  SearchInput,
  Select,
  SkeletonRows,
  StatusPill,
  Tabs,
  decisionTone,
  riskTone,
  severityTone,
  useDebounced,
  useLoad,
} from '../ui';
import { useAdmin } from '../AdminPage';
import type { Paged, Submission } from '../types';

type ThreatRow = {
  id: string;
  finding_ref: string;
  severity: string;
  category: string;
  title: string;
  description: string;
  evidence: Record<string, unknown> | null;
  remediation: string | null;
  confidence: string;
  component: string | null;
  detection_source: string;
  resolved: boolean;
  created_at: string;
  submission: {
    id: string;
    submission_ref: string;
    package_name: string | null;
    application: { id: string; name: string; slug: string } | null;
  } | null;
};

type ReportRow = {
  id: string;
  report_ref: string;
  decision: string | null;
  risk_score: number | null;
  ai_report_status: string | null;
  summary: string;
  generated_at: string | null;
  created_at: string;
  token_expires_at: string | null;
  token_revoked_at: string | null;
  submission: {
    submission_ref: string;
    package_name: string | null;
    version_name: string | null;
    developer_email: string | null;
    application: { id: string; name: string; slug: string } | null;
  } | null;
};

type ReportGet = {
  report: Record<string, any>;
  findings: {
    finding_ref: string;
    severity: string;
    category: string;
    title: string;
    description: string;
    evidence: Record<string, unknown> | null;
    confidence: string;
    component: string | null;
    remediation: string;
    resolved: boolean;
    detection_source: string;
  }[];
  guides: number;
};

function initialTab(): string {
  const tab = new URLSearchParams(window.location.search).get('tab');
  return tab === 'reports' || tab === 'review' ? tab : 'threats';
}

export function SecurityView() {
  const { overview } = useAdmin();
  const [tab, setTab] = useState(initialTab);
  const threats = overview?.threats;
  const queue = overview?.queue;

  return (
    <>
      <PageHead
        title="Security"
        description="What the scanner found, the reports developers received, and the releases waiting for a human decision."
      />
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'threats', label: 'Threats', count: threats ? threats.open : undefined },
          { value: 'reports', label: 'Reports', count: overview ? overview.reports.total : undefined },
          { value: 'review', label: 'Review queue', count: queue ? queue.manual_review : undefined },
        ]}
      />
      {tab === 'threats' && <ThreatsTab />}
      {tab === 'reports' && <ReportsTab />}
      {tab === 'review' && <ReviewTab />}
    </>
  );
}

/* Threats ---------------------------------------------------------------------- */

const SEVERITY_OPTIONS = [
  { value: 'all', label: 'All severities' },
  { value: 'critical', label: 'Critical' },
  { value: 'high', label: 'High' },
  { value: 'medium', label: 'Medium' },
  { value: 'low', label: 'Low' },
  { value: 'info', label: 'Info' },
];

const STATE_OPTIONS = [
  { value: 'open', label: 'Unresolved' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'all', label: 'Any state' },
];

function ThreatsTab() {
  const { overview } = useAdmin();
  const [query, setQuery] = useState('');
  const debounced = useDebounced(query, 250);
  const [severity, setSeverity] = useState('all');
  const [state, setState] = useState('open');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<ThreatRow | null>(null);

  useEffect(() => {
    setPage(1);
  }, [debounced, severity, state]);

  const list = useLoad(
    () =>
      adminApi<Paged<ThreatRow>>('threats', {
        query: debounced,
        severity,
        resolved: state === 'all' ? 'all' : state === 'resolved',
        page,
        pageSize: 25,
      }),
    [debounced, severity, state, page],
  );

  const threats = overview?.threats;
  const bySeverity = threats?.by_severity ?? {};
  const cells = threats
    ? [
        { label: 'Critical open', value: threats.critical_open, sub: `${fmtNumber(bySeverity.critical ?? 0)} found in all` },
        { label: 'High open', value: threats.high_open, sub: `${fmtNumber(bySeverity.high ?? 0)} found in all` },
        { label: 'Medium open', value: threats.medium_open, sub: `${fmtNumber(bySeverity.medium ?? 0)} found in all` },
        { label: 'Low open', value: threats.low_open, sub: `${fmtNumber(bySeverity.low ?? 0)} found in all` },
        { label: 'Info', value: Number(bySeverity.info ?? 0), sub: 'not counted as open' },
        { label: 'All findings', value: threats.total, sub: `${fmtNumber(threats.open)} still unresolved` },
      ]
    : [];
  const rows = list.data?.rows ?? [];

  return (
    <>
      {cells.length > 0 && (
        <div className="adm-strip adm-strip--tight" role="list">
          {cells.map((cell) => (
            <div key={cell.label} className="adm-stat" role="listitem">
              <span className="adm-stat__label">{cell.label}</span>
              <span className="adm-stat__value">{fmtNumber(cell.value)}</span>
              <span className="adm-stat__sub">{cell.sub}</span>
            </div>
          ))}
        </div>
      )}

      <div className="adm-toolbar">
        <SearchInput value={query} onChange={setQuery} placeholder="Search title, category or ref" width={260} />
        <Select value={severity} onChange={setSeverity} options={SEVERITY_OPTIONS} ariaLabel="Filter by severity" />
        <Select value={state} onChange={setState} options={STATE_OPTIONS} ariaLabel="Filter by state" />
        <button type="button" className="adm-btn adm-btn--quiet adm-btn--icon" onClick={list.reload} aria-label="Refresh threats">
          <IconRefresh size={16} />
        </button>
        <span className="adm-toolbar__count">
          {list.data ? `${fmtNumber(list.data.total)} ${list.data.total === 1 ? 'finding' : 'findings'}` : 'Loading…'}
        </span>
      </div>

      {list.error && <ErrorNote message={list.error} onRetry={list.reload} />}

      <Panel flush>
        {list.loading && !list.data && <SkeletonRows rows={8} />}
        {list.data && rows.length === 0 && (
          <EmptyState
            title="No findings match."
            hint={state === 'open' && !debounced && severity === 'all' ? 'Nothing is unresolved. The scanner has a clean sheet.' : 'Try another search, severity or state.'}
          />
        )}
        {rows.length > 0 && (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>Severity</th>
                  <th>Finding</th>
                  <th>Category</th>
                  <th>App</th>
                  <th>Confidence</th>
                  <th>Found</th>
                  <th>State</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((finding) => (
                  <tr
                    key={finding.id}
                    className="is-clickable"
                    tabIndex={0}
                    onClick={() => setSelected(finding)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') setSelected(finding);
                    }}
                  >
                    <td>
                      <StatusPill tone={severityTone(finding.severity)}>{humanize(finding.severity)}</StatusPill>
                    </td>
                    <td>
                      <div className="adm-cellstack">
                        <strong>{finding.title}</strong>
                        <span className="adm-identity__sub">
                          {finding.finding_ref}
                          {finding.submission?.package_name ? ` · ${finding.submission.package_name}` : ''}
                        </span>
                      </div>
                    </td>
                    <td className="adm-muted">{finding.category}</td>
                    <td>
                      {finding.submission?.application ? (
                        finding.submission.application.name
                      ) : (
                        <span className="adm-muted">—</span>
                      )}
                    </td>
                    <td className="adm-muted">{humanize(finding.confidence)}</td>
                    <td className="adm-muted" title={fmtDateTime(finding.created_at)}>
                      {fmtRelative(finding.created_at)}
                    </td>
                    <td>
                      {finding.resolved ? <StatusPill tone="ok">Resolved</StatusPill> : <StatusPill tone="warn">Open</StatusPill>}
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
        <Drawer onClose={() => setSelected(null)}>
          <DrawerHead title={selected.title} subtitle={selected.finding_ref} onClose={() => setSelected(null)}>
            <div className="adm-drawer__badges">
              <StatusPill tone={severityTone(selected.severity)}>{humanize(selected.severity)}</StatusPill>
              <StatusPill tone="idle">{selected.category}</StatusPill>
              <StatusPill tone={selected.resolved ? 'ok' : 'warn'}>{selected.resolved ? 'Resolved' : 'Open'}</StatusPill>
            </div>
          </DrawerHead>
          <div className="adm-drawer__scroll">
            <p className="adm-prose">{selected.description}</p>
            <div className="adm-section">
              <h3 className="adm-section__title">Details</h3>
              <DetailList
                items={[
                  { label: 'App', value: selected.submission?.application?.name || 'Unknown app' },
                  { label: 'Package', value: selected.submission?.package_name ? <code className="adm-code">{selected.submission.package_name}</code> : '—' },
                  { label: 'Submission', value: selected.submission?.submission_ref ? <code className="adm-code">{selected.submission.submission_ref}</code> : '—' },
                  { label: 'Component', value: selected.component || '—' },
                  { label: 'Confidence', value: humanize(selected.confidence) },
                  { label: 'Detected by', value: selected.detection_source },
                  { label: 'Found', value: fmtDateTime(selected.created_at) },
                ]}
              />
            </div>
            {selected.evidence && Object.keys(selected.evidence).length > 0 && (
              <div className="adm-section">
                <h3 className="adm-section__title">Evidence</h3>
                <pre className="adm-pre">{JSON.stringify(selected.evidence, null, 2)}</pre>
              </div>
            )}
            {selected.remediation && (
              <div className="adm-section">
                <h3 className="adm-section__title">Remediation guidance</h3>
                <p className="adm-prose adm-prose--pre">{selected.remediation}</p>
              </div>
            )}
          </div>
        </Drawer>
      )}
    </>
  );
}

/* Reports ---------------------------------------------------------------------- */

const REPORT_DECISION_OPTIONS = [
  { value: 'all', label: 'All decisions' },
  { value: 'approved', label: 'Approved' },
  { value: 'manual_review', label: 'Manual review' },
  { value: 'rejected', label: 'Rejected' },
];

const REPORT_STATE_OPTIONS = [
  { value: 'active', label: 'Active links' },
  { value: 'revoked', label: 'Revoked links' },
  { value: 'all', label: 'All links' },
];

function ReportsTab() {
  const [query, setQuery] = useState('');
  const debounced = useDebounced(query, 250);
  const [decision, setDecision] = useState('all');
  const [state, setState] = useState('all');
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    setPage(1);
  }, [debounced, decision, state]);

  const list = useLoad(
    () => adminApi<Paged<ReportRow>>('reports', { query: debounced, decision, state, page, pageSize: 25 }),
    [debounced, decision, state, page, tick],
  );
  const rows = list.data?.rows ?? [];

  return (
    <>
      <p className="adm-footnote">
        Every completed verification mints a private report link for the developer. Revoking a link stops it from opening immediately.
      </p>
      <div className="adm-toolbar">
        <SearchInput value={query} onChange={setQuery} placeholder="Search report ref" width={220} />
        <Select value={decision} onChange={setDecision} options={REPORT_DECISION_OPTIONS} ariaLabel="Filter by decision" />
        <Select value={state} onChange={setState} options={REPORT_STATE_OPTIONS} ariaLabel="Filter by token state" />
        <button type="button" className="adm-btn adm-btn--quiet adm-btn--icon" onClick={() => setTick((v) => v + 1)} aria-label="Refresh reports">
          <IconRefresh size={16} />
        </button>
        <span className="adm-toolbar__count">
          {list.data ? `${fmtNumber(list.data.total)} ${list.data.total === 1 ? 'report' : 'reports'}` : 'Loading…'}
        </span>
      </div>

      {list.error && <ErrorNote message={list.error} onRetry={list.reload} />}

      <Panel flush>
        {list.loading && !list.data && <SkeletonRows rows={8} />}
        {list.data && rows.length === 0 && (
          <EmptyState title="No reports match." hint="Reports are created after a scan completes and a decision is recorded." />
        )}
        {rows.length > 0 && (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>Report</th>
                  <th>App</th>
                  <th>Decision</th>
                  <th className="adm-num">Risk</th>
                  <th>AI review</th>
                  <th>Generated</th>
                  <th>Link</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((report) => (
                  <tr
                    key={report.id}
                    className="is-clickable"
                    tabIndex={0}
                    onClick={() => setSelectedId(report.id)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') setSelectedId(report.id);
                    }}
                  >
                    <td>
                      <div className="adm-cellstack">
                        <code className="adm-code">{report.report_ref}</code>
                        <span className="adm-identity__sub">{report.submission?.submission_ref || '—'}</span>
                      </div>
                    </td>
                    <td>
                      <div className="adm-cellstack">
                        <strong>{report.submission?.application?.name || report.submission?.package_name || 'Unknown app'}</strong>
                        <span className="adm-identity__sub">
                          {[report.submission?.version_name ? `v${report.submission.version_name}` : '', report.submission?.developer_email || '']
                            .filter(Boolean)
                            .join(' · ') || '—'}
                        </span>
                      </div>
                    </td>
                    <td>
                      <StatusPill tone={decisionTone(report.decision)}>{humanize(report.decision)}</StatusPill>
                    </td>
                    <td className="adm-num">
                      {report.risk_score === null ? '—' : <StatusPill tone={riskTone(report.risk_score)}>{report.risk_score}</StatusPill>}
                    </td>
                    <td className="adm-muted">{report.ai_report_status ? humanize(report.ai_report_status) : 'Not run'}</td>
                    <td className="adm-muted" title={fmtDateTime(report.generated_at || report.created_at)}>
                      {fmtRelative(report.generated_at || report.created_at)}
                    </td>
                    <td>
                      {report.token_revoked_at ? <StatusPill tone="idle">Revoked</StatusPill> : <StatusPill tone="ok">Active</StatusPill>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      {list.data && <Pagination page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onPage={setPage} />}

      {selectedId && (
        <ReportDrawer
          reportId={selectedId}
          onClose={() => setSelectedId(null)}
          onChanged={() => setTick((value) => value + 1)}
        />
      )}
    </>
  );
}

function ReportDrawer({ reportId, onClose, onChanged }: { reportId: string; onClose: () => void; onChanged: () => void }) {
  const { toast } = useAdmin();
  const [tick, setTick] = useState(0);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const detail = useLoad(() => adminApi<ReportGet>('report-get', { reportId }), [reportId, tick]);

  const revoke = async () => {
    if (!detail.data) return;
    setBusy(true);
    try {
      await verificationApi('admin-revoke-report', { reportRef: String(detail.data.report.report_ref) });
      toast('The report link was revoked.');
      setConfirmOpen(false);
      setTick((value) => value + 1);
      onChanged();
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Could not revoke the link.', 'bad');
    } finally {
      setBusy(false);
    }
  };

  if (!detail.data) {
    return (
      <Drawer onClose={onClose}>
        <DrawerHead title="Loading report…" onClose={onClose} />
        <div className="adm-drawer__scroll">
          {detail.error ? <ErrorNote message={detail.error} onRetry={detail.reload} /> : <SkeletonRows rows={6} />}
        </div>
      </Drawer>
    );
  }

  const { report, findings, guides } = detail.data;
  const submission = report.submission as
    | { submission_ref: string; package_name: string | null; version_name: string | null; developer_email: string | null; application: { name: string; slug: string } | null }
    | null
    | undefined;
  const revoked = Boolean(report.token_revoked_at);

  return (
    <>
      <Drawer onClose={onClose}>
        <DrawerHead
          title={submission?.application?.name || submission?.package_name || String(report.report_ref)}
          subtitle={String(report.report_ref)}
          onClose={onClose}
        >
          <div className="adm-drawer__badges">
            <StatusPill tone={decisionTone(report.decision)}>{humanize(report.decision)}</StatusPill>
            {report.risk_score !== null && report.risk_score !== undefined && (
              <StatusPill tone={riskTone(Number(report.risk_score))}>Risk {report.risk_score}</StatusPill>
            )}
            {revoked ? <StatusPill tone="idle">Link revoked</StatusPill> : <StatusPill tone="ok">Link active</StatusPill>}
          </div>
        </DrawerHead>
        <div className="adm-drawer__scroll">
          {report.summary && <p className="adm-prose">{String(report.summary)}</p>}
          <div className="adm-section">
            <h3 className="adm-section__title">Report</h3>
            <DetailList
              items={[
                { label: 'App', value: submission?.application?.name || submission?.package_name || 'Unknown' },
                { label: 'Version', value: submission?.version_name ? `v${submission.version_name}` : '—' },
                { label: 'Developer', value: submission?.developer_email || '—' },
                { label: 'Submission', value: submission?.submission_ref ? <code className="adm-code">{submission.submission_ref}</code> : '—' },
                { label: 'AI review', value: report.ai_report_status ? humanize(String(report.ai_report_status)) : 'Not run' },
                { label: 'Generated', value: report.generated_at ? fmtDateTime(String(report.generated_at)) : '—' },
                { label: 'Link expires', value: report.token_expires_at ? fmtDateTime(String(report.token_expires_at)) : '—' },
                { label: 'Link revoked', value: revoked ? fmtDateTime(String(report.token_revoked_at)) : 'No' },
                { label: 'Guides', value: `${guides} remediation ${guides === 1 ? 'guide' : 'guides'}` },
              ]}
            />
          </div>
          {report.ai_report?.risk_assessment && (
            <div className="adm-section">
              <h3 className="adm-section__title">AI assessment</h3>
              <p className="adm-prose">{excerpt(String(report.ai_report.risk_summary || ''), 600)}</p>
            </div>
          )}
          <div className="adm-section">
            <h3 className="adm-section__title">Findings ({findings.length})</h3>
            {findings.length === 0 && <p className="adm-muted-note">The scanner recorded no findings for this submission.</p>}
            <ul className="adm-findings">
              {findings.map((finding) => (
                <li key={finding.finding_ref}>
                  <div className="adm-inline adm-gap">
                    <StatusPill tone={severityTone(finding.severity)}>{humanize(finding.severity)}</StatusPill>
                    <strong>{finding.title}</strong>
                  </div>
                  <p>{finding.description}</p>
                  <span className="adm-identity__sub">
                    {finding.category}
                    {finding.component ? ` · ${finding.component}` : ''} · {finding.finding_ref}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
        {!revoked && (
          <div className="adm-drawer__foot">
            <button type="button" className="adm-btn adm-btn--danger adm-btn--sm" onClick={() => setConfirmOpen(true)}>
              Revoke report link
            </button>
            <span className="adm-muted-note">The developer&apos;s link stops opening right away. The report itself stays here.</span>
          </div>
        )}
      </Drawer>

      {confirmOpen && (
        <Dialog
          title="Revoke this report link?"
          description="Anyone holding the link will see an error instead of the report. You cannot undo this from here."
          onClose={() => setConfirmOpen(false)}
          footer={
            <>
              <button type="button" className="adm-btn" onClick={() => setConfirmOpen(false)} disabled={busy}>
                Keep link
              </button>
              <button type="button" className="adm-btn adm-btn--danger-solid" onClick={() => void revoke()} disabled={busy}>
                {busy ? 'Revoking…' : 'Revoke link'}
              </button>
            </>
          }
        />
      )}
    </>
  );
}

/* Review queue ----------------------------------------------------------------- */

function ReviewTab() {
  const { overview, refreshOverview } = useAdmin();
  const [tick, setTick] = useState(0);
  const [decision, setDecision] = useState<{ submission: Submission; kind: 'approved' | 'rejected' } | null>(null);
  const list = useLoad(() => verificationApi<{ submissions: Submission[] }>('admin-list', { status: 'manual_review' }), [tick]);
  const rows = list.data?.submissions ?? [];
  const queue = overview?.queue;

  return (
    <>
      {queue && (
        <p className="adm-footnote">
          {fmtNumber(queue.pending)} {queue.pending === 1 ? 'release is' : 'releases are'} still being scanned. {fmtNumber(queue.failed_jobs)}{' '}
          verification {queue.failed_jobs === 1 ? 'job has' : 'jobs have'} failed, and {fmtNumber(queue.failed_builds_30d)} studio{' '}
          {queue.failed_builds_30d === 1 ? 'build has' : 'builds have'} failed in the last 30 days.
        </p>
      )}
      <div className="adm-toolbar">
        <button type="button" className="adm-btn adm-btn--quiet adm-btn--icon" onClick={() => { setTick((v) => v + 1); refreshOverview(); }} aria-label="Refresh review queue">
          <IconRefresh size={16} />
        </button>
        <span className="adm-toolbar__count">
          {list.data ? `${fmtNumber(rows.length)} waiting for a decision` : 'Loading…'}
        </span>
      </div>

      {list.error && <ErrorNote message={list.error} onRetry={list.reload} />}

      <Panel flush>
        {list.loading && !list.data && <SkeletonRows rows={6} />}
        {list.data && rows.length === 0 && (
          <EmptyState title="The queue is clear." hint="Releases land here when the scanner or the AI review flags something that needs a person." />
        )}
        {rows.length > 0 && (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>Release</th>
                  <th>Developer</th>
                  <th className="adm-num">Risk</th>
                  <th>Findings</th>
                  <th>Submitted</th>
                  <th>Decision</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((submission) => (
                  <tr key={submission.id}>
                    <td>
                      <div className="adm-cellstack">
                        <strong>{submission.package_name || submission.submission_ref}</strong>
                        <span className="adm-identity__sub">
                          <code className="adm-code">{submission.submission_ref}</code>
                          {submission.version_name ? ` · v${submission.version_name}` : ''}
                        </span>
                      </div>
                    </td>
                    <td>{submission.developer_email || '—'}</td>
                    <td className="adm-num">
                      {submission.risk_score === null ? '—' : <StatusPill tone={riskTone(submission.risk_score)}>{submission.risk_score}</StatusPill>}
                    </td>
                    <td>
                      <div className="adm-inline adm-gap adm-wrap">
                        {Object.entries(submission.findings_by_severity ?? {})
                          .filter(([, count]) => count > 0)
                          .map(([severity, count]) => (
                            <StatusPill key={severity} tone={severityTone(severity)}>
                              {count} {severity}
                            </StatusPill>
                          ))}
                        {Object.keys(submission.findings_by_severity ?? {}).length === 0 && <span className="adm-muted">—</span>}
                      </div>
                    </td>
                    <td className="adm-muted" title={fmtDateTime(submission.created_at)}>
                      {fmtDate(submission.created_at)}
                    </td>
                    <td>
                      <div className="adm-inline adm-gap">
                        <button
                          type="button"
                          className="adm-btn adm-btn--primary adm-btn--sm"
                          onClick={() => setDecision({ submission, kind: 'approved' })}
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          className="adm-btn adm-btn--danger adm-btn--sm"
                          onClick={() => setDecision({ submission, kind: 'rejected' })}
                        >
                          Reject
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {decision && (
        <DecisionDialog
          submission={decision.submission}
          kind={decision.kind}
          onClose={() => setDecision(null)}
          onDone={() => {
            setDecision(null);
            setTick((value) => value + 1);
            refreshOverview();
          }}
        />
      )}
    </>
  );
}
