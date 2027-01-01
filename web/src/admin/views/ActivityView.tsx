import { useState } from 'react';
import { adminApi } from '../api';
import { fmtDateTime, fmtNumber, fmtRelative } from '../format';
import { IconRefresh } from '../icons';
import { EmptyState, ErrorNote, PageHead, Pagination, Panel, SkeletonRows, useLoad } from '../ui';
import type { Paged } from '../types';

type AuditRow = {
  id: number;
  actor_email: string;
  action: string;
  target_type: string;
  target_id: string;
  note: string | null;
  created_at: string;
};

const ACTION_LABELS: Record<string, string> = {
  'app.status.published': 'Published a listing',
  'app.status.draft': 'Unpublished a listing',
  'app.status.suspended': 'Suspended a listing',
  'app.status.rejected': 'Rejected a listing',
  'app.flags': 'Changed storefront placement',
  'app.delete': 'Deleted a listing',
  'user.ban': 'Banned an account',
  'user.unban': 'Lifted a ban',
  'user.delete': 'Deleted an account',
  'user.send_reset': 'Sent a password reset',
  'feedback.update': 'Updated feedback',
  'feedback.delete': 'Deleted feedback',
  'app_report.update': 'Updated an app report',
  'developer.verify': 'Granted the verified badge',
  'developer.unverify': 'Removed the verified badge',
};

export function ActivityView() {
  const [page, setPage] = useState(1);
  const [tick, setTick] = useState(0);
  const list = useLoad(() => adminApi<Paged<AuditRow>>('audit', { page, pageSize: 40 }), [page, tick]);
  const rows = list.data?.rows ?? [];

  return (
    <>
      <PageHead
        title="Activity log"
        description="Every change an administrator made through this panel, newest first. Decisions on the review queue are recorded with the submission they belong to."
      />
      <div className="adm-toolbar">
        <button type="button" className="adm-btn adm-btn--quiet adm-btn--icon" onClick={() => setTick((v) => v + 1)} aria-label="Refresh activity log">
          <IconRefresh size={16} />
        </button>
        <span className="adm-toolbar__count">
          {list.data ? `${fmtNumber(list.data.total)} ${list.data.total === 1 ? 'entry' : 'entries'}` : 'Loading…'}
        </span>
      </div>

      {list.error && <ErrorNote message={list.error} onRetry={list.reload} />}

      <Panel flush>
        {list.loading && !list.data && <SkeletonRows rows={8} />}
        {list.data && rows.length === 0 && (
          <EmptyState title="Nothing has been changed yet." hint="Actions like verifying a developer, publishing a listing or banning an account appear here." />
        )}
        {rows.length > 0 && (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Who</th>
                  <th>What</th>
                  <th>Target</th>
                  <th>Note</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td className="adm-muted" title={fmtDateTime(row.created_at)}>
                      {fmtRelative(row.created_at)}
                    </td>
                    <td>{row.actor_email}</td>
                    <td>
                      <div className="adm-cellstack">
                        <strong>{ACTION_LABELS[row.action] || row.action}</strong>
                        <span className="adm-identity__sub">{row.action}</span>
                      </div>
                    </td>
                    <td>
                      <div className="adm-cellstack">
                        <span>{row.target_type}</span>
                        <code className="adm-code adm-code--plain">{row.target_id}</code>
                      </div>
                    </td>
                    <td className="adm-muted">{row.note || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      {list.data && <Pagination page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onPage={setPage} />}
    </>
  );
}
