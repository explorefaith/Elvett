import { useState } from 'react';
import { Link, navigate } from '../../lib/router';
import { adminApi, verificationApi } from '../api';
import { AttentionChart } from '../charts';
import { DecisionDialog } from '../DecisionDialog';
import { excerpt, fmtCompact, fmtDay, fmtNumber, fmtRelative } from '../format';
import { IconChevronRight } from '../icons';
import {
  ErrorNote,
  Panel,
  PageHead,
  SkeletonRows,
  StatusPill,
  riskTone,
  severityTone,
  useLoad,
} from '../ui';
import { useAdmin } from '../AdminPage';
import type { AppReportRow, Paged, Submission } from '../types';

export function OverviewView() {
  const { overview, refreshOverview } = useAdmin();
  const [tick, setTick] = useState(0);
  const [decision, setDecision] = useState<{ submission: Submission; kind: 'approved' | 'rejected' } | null>(null);

  const queue = useLoad(() => verificationApi<{ submissions: Submission[] }>('admin-list', { status: 'manual_review' }), [tick]);
  const reports = useLoad(() => adminApi<Paged<AppReportRow>>('app-reports', { status: 'open', pageSize: 5 }), [tick]);
  const refresh = () => {
    setTick((value) => value + 1);
    refreshOverview();
  };

  if (!overview) {
    return (
      <>
        <PageHead title="Overview" description="What is happening on MeowPack right now." />
        <Panel>
          <SkeletonRows rows={6} />
        </Panel>
      </>
    );
  }

  const series = Array.isArray(overview.series) ? overview.series : [];
  const previous = Array.isArray(overview.series_previous) ? overview.series_previous : [];
  const sum = (key: 'views' | 'downloads' | 'saves' | 'reviews' | 'signups') =>
    series.reduce((total, point) => total + Number(point[key] ?? 0), 0);
  const manual = queue.data?.submissions ?? [];
  const openReports = reports.data?.rows ?? [];

  const stats: { label: string; value: string; sub: string }[] = [
    { label: 'Users', value: fmtNumber(overview.users.total), sub: `+${fmtNumber(overview.users.new_7d)} in the last 7 days` },
    { label: 'Apps live', value: fmtNumber(overview.apps.published), sub: `of ${fmtNumber(overview.apps.total)} listings` },
    {
      label: 'Threats open',
      value: fmtNumber(overview.threats.open),
      sub: `${fmtNumber(overview.threats.critical_open)} critical of ${fmtNumber(overview.threats.total)} findings`,
    },
    { label: 'Security reports', value: fmtNumber(overview.reports.this_month), sub: `this month, ${fmtNumber(overview.reports.total)} in total` },
    { label: 'App reports', value: fmtNumber(overview.app_reports.open), sub: `open of ${fmtNumber(overview.app_reports.total)} received` },
    { label: 'Feedback', value: fmtNumber(overview.feedback.open), sub: `open of ${fmtNumber(overview.feedback.total)} messages` },
  ];

  return (
    <>
      <PageHead
        title="Overview"
        description="What is happening on MeowPack right now, and what needs a person to look at it."
      >
        <span className="adm-pagehead__stamp">Updated {fmtRelative(overview.generated_at)}</span>
      </PageHead>

      <div className="adm-strip" role="list">
        {stats.map((stat) => (
          <div key={stat.label} className="adm-stat" role="listitem">
            <span className="adm-stat__label">{stat.label}</span>
            <span className="adm-stat__value">{stat.value}</span>
            <span className="adm-stat__sub">{stat.sub}</span>
          </div>
        ))}
      </div>

      <Panel
        title="App page views"
        subtitle="The last 14 days as a solid line, the 14 days before as a dotted one."
        className="adm-overview-chart"
      >
        <AttentionChart
          current={series.map((point) => ({ day: point.day, value: Number(point.views ?? 0) }))}
          previous={previous.map((point) => ({ day: point.day, value: Number(point.views ?? 0) }))}
          currentLabel="Last 14 days"
          previousLabel="The 14 before"
          dayLabel={fmtDay}
        />
        <div className="adm-chart__summary">
          <span>
            <b>{fmtCompact(sum('views'))}</b> views
          </span>
          <span>
            <b>{fmtCompact(sum('downloads'))}</b> downloads
          </span>
          <span>
            <b>{fmtCompact(sum('saves'))}</b> saves
          </span>
          <span>
            <b>{fmtCompact(sum('reviews'))}</b> reviews
          </span>
          <span>
            <b>{fmtCompact(sum('signups'))}</b> new accounts
          </span>
        </div>
      </Panel>

      <div className="adm-grid-2">
        <Panel
          title={
            <>
              Needs your decision
              {manual.length > 0 && <span className="adm-count-chip">{manual.length}</span>}
            </>
          }
          subtitle="Releases the scanner flagged for a human before they go live."
          action={
            <Link to="/admin/security?tab=review" className="adm-textlink">
              Review queue <IconChevronRight size={14} />
            </Link>
          }
        >
          {queue.loading && !queue.data && <SkeletonRows rows={3} />}
          {queue.error && <ErrorNote message={queue.error} onRetry={queue.reload} />}
          {!queue.loading && !queue.error && manual.length === 0 && (
            <p className="adm-muted-note">Nothing is waiting for a decision. The queue is clear.</p>
          )}
          {manual.length > 0 && (
            <ul className="adm-decisions">
              {manual.slice(0, 5).map((submission) => (
                <li key={submission.id} className="adm-decision">
                  <div className="adm-decision__info">
                    <strong>{submission.package_name || submission.submission_ref}</strong>
                    <span>
                      {submission.version_name ? `v${submission.version_name}` : 'Unknown version'}
                      {submission.developer_email ? ` for ${submission.developer_email}` : ''}
                    </span>
                    <div className="adm-decision__chips">
                      {submission.risk_score !== null && (
                        <StatusPill tone={riskTone(submission.risk_score)}>Risk {submission.risk_score}</StatusPill>
                      )}
                      {Object.entries(submission.findings_by_severity ?? {})
                        .filter(([, count]) => count > 0)
                        .map(([severity, count]) => (
                          <StatusPill key={severity} tone={severityTone(severity)}>
                            {count} {severity}
                          </StatusPill>
                        ))}
                      <span className="adm-decision__age">{fmtRelative(submission.created_at)}</span>
                    </div>
                  </div>
                  <div className="adm-decision__actions">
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
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel
          title={
            <>
              Open app reports
              {openReports.length > 0 && <span className="adm-count-chip">{reports.data?.total ?? openReports.length}</span>}
            </>
          }
          subtitle="Listings people asked us to check."
          action={
            <Link to="/admin/feedback?tab=reports" className="adm-textlink">
              All reports <IconChevronRight size={14} />
            </Link>
          }
        >
          {reports.loading && !reports.data && <SkeletonRows rows={3} />}
          {reports.error && <ErrorNote message={reports.error} onRetry={reports.reload} />}
          {!reports.loading && !reports.error && openReports.length === 0 && (
            <p className="adm-muted-note">No open reports. The shelf is quiet.</p>
          )}
          {openReports.length > 0 && (
            <ul className="adm-reportlist">
              {openReports.map((report) => (
                <li key={report.id}>
                  <button
                    type="button"
                    className="adm-reportrow"
                    onClick={() => navigate(`/admin/feedback?tab=reports&open=${report.id}`)}
                  >
                    <span className="adm-reportrow__main">
                      <strong>{report.application?.name || 'Removed listing'}</strong>
                      <StatusPill tone={report.reason === 'malware' ? 'bad' : report.reason === 'policy' ? 'warn' : 'idle'}>
                        {report.reason}
                      </StatusPill>
                    </span>
                    <span className="adm-reportrow__text">{excerpt(report.details, 96) || 'No extra details.'}</span>
                    <span className="adm-reportrow__meta">
                      {report.reporter_email || 'Anonymous'} · {fmtRelative(report.created_at)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      {decision && (
        <DecisionDialog
          submission={decision.submission}
          kind={decision.kind}
          onClose={() => setDecision(null)}
          onDone={() => {
            setDecision(null);
            refresh();
          }}
        />
      )}
    </>
  );
}
