import { useState } from 'react';
import { adminApi } from '../api';
import { fmtDate, fmtNumber, fmtRelative } from '../format';
import { IconRefresh } from '../icons';
import {
  Avatar,
  Dialog,
  EmptyState,
  ErrorNote,
  Field,
  PageHead,
  Pagination,
  Panel,
  Segmented,
  SkeletonRows,
  StatusPill,
  VerifiedSeal,
  useLoad,
} from '../ui';
import { useAdmin } from '../AdminPage';

type RankRow = {
  rank_no: number;
  id: string;
  name: string;
  slug: string;
  avatar_url: string | null;
  verified: boolean;
  verified_at: string | null;
  created_at: string;
  apps_published: number;
  downloads: number;
  saves: number;
  reviews: number;
  rating: number | null;
  engagement: number;
  score: number;
  eligible: boolean;
  last_activity: string | null;
};

type RankResponse = {
  total: number;
  min_apps: number;
  min_engagement: number;
  real_only: boolean;
  verified_count: number;
  eligible_count: number;
  rows: RankRow[];
  page: number;
  pageSize: number;
  scope: string;
};

export function DevelopersView() {
  const { toast, refreshOverview } = useAdmin();
  const [scope, setScope] = useState('real');
  const [page, setPage] = useState(1);
  const [tick, setTick] = useState(0);
  const [target, setTarget] = useState<{ row: RankRow; verify: boolean } | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);

  const ranking = useLoad(
    () => adminApi<RankResponse>('developer-ranking', { scope, page, pageSize: 50 }),
    [scope, page, tick],
  );

  const data = ranking.data;
  const rows = data?.rows ?? [];
  const minApps = data?.min_apps ?? 2;
  const minEngagement = data?.min_engagement ?? 50;

  const openDialog = (row: RankRow, verify: boolean) => {
    setTarget({ row, verify });
    setNote('');
    setDialogError(null);
  };

  const submit = async () => {
    if (!target) return;
    setBusy(true);
    setDialogError(null);
    try {
      const result = await adminApi<{ message: string }>('developer-verify', {
        developerId: target.row.id,
        verified: target.verify,
        note: note.trim() || undefined,
      });
      toast(result.message);
      setTarget(null);
      setTick((value) => value + 1);
      refreshOverview();
    } catch (error) {
      setDialogError(error instanceof Error ? error.message : 'Could not save the change.');
    } finally {
      setBusy(false);
    }
  };

  const missingParts = (row: RankRow): string[] => {
    const parts: string[] = [];
    if (row.apps_published < minApps) {
      const count = minApps - row.apps_published;
      parts.push(`Needs ${count} more ${count === 1 ? 'app' : 'apps'}`);
    }
    if (row.engagement < minEngagement) parts.push(`Needs ${minEngagement - row.engagement} engagement`);
    return parts;
  };

  const missingFor = (row: RankRow): string =>
    missingParts(row)
      .map((part) => part.charAt(0).toLowerCase() + part.slice(1))
      .join(' and ');

  return (
    <>
      <PageHead
        title="Developers"
        description="Ranked by published apps and real engagement. Only administrators see this list, and only administrators can grant the blue verified badge."
        children={undefined}
      />

      <div className="adm-strip adm-strip--3" role="list">
        <div className="adm-stat" role="listitem">
          <span className="adm-stat__label">Verified developers</span>
          <span className="adm-stat__value">{fmtNumber(data?.verified_count ?? 0)}</span>
          <span className="adm-stat__sub">showing the blue badge today</span>
        </div>
        <div className="adm-stat" role="listitem">
          <span className="adm-stat__label">Ready for the badge</span>
          <span className="adm-stat__value">{fmtNumber(data?.eligible_count ?? 0)}</span>
          <span className="adm-stat__sub">meet the bar and are not verified yet</span>
        </div>
        <div className="adm-stat" role="listitem">
          <span className="adm-stat__label">The bar</span>
          <span className="adm-stat__value">{minApps} apps, {minEngagement} engagement</span>
          <span className="adm-stat__sub">engagement = downloads + saves + reviews</span>
        </div>
      </div>

      <div className="adm-toolbar">
        <Segmented
          value={scope}
          onChange={(value) => {
            setScope(value);
            setPage(1);
          }}
          options={[
            { value: 'real', label: 'Real listings' },
            { value: 'all', label: 'Everyone' },
          ]}
        />
        <button type="button" className="adm-btn adm-btn--quiet adm-btn--icon" onClick={() => setTick((v) => v + 1)} aria-label="Refresh ranking">
          <IconRefresh size={16} />
        </button>
        <span className="adm-toolbar__count">
          {data ? `${fmtNumber(data.total)} ${data.total === 1 ? 'developer' : 'developers'}` : 'Loading…'}
        </span>
      </div>

      <p className="adm-footnote">
        Score = published apps × 40 + downloads + saves × 3 + reviews × 5. Sample listings are left out of the real view, so only genuine engagement moves the ranking.
      </p>

      {ranking.error && <ErrorNote message={ranking.error} onRetry={ranking.reload} />}

      <Panel flush>
        {ranking.loading && !data && <SkeletonRows rows={8} />}
        {data && rows.length === 0 && <EmptyState title="No developers yet." hint="Developers appear here after they create a profile." />}
        {rows.length > 0 && (
          <div className="adm-table-wrap">
            <table className="adm-table adm-table--rank">
              <thead>
                <tr>
                  <th className="adm-num">#</th>
                  <th>Developer</th>
                  <th className="adm-num">Apps</th>
                  <th className="adm-num">Downloads</th>
                  <th className="adm-num">Saves</th>
                  <th className="adm-num">Reviews</th>
                  <th className="adm-num">Engagement</th>
                  <th>Score</th>
                  <th>Badge</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const maxScore = Math.max(1, ...rows.map((item) => item.score));
                  return (
                    <tr key={row.id}>
                      <td className="adm-num adm-rank__no">{row.rank_no}</td>
                      <td>
                        <div className="adm-identity">
                          <Avatar src={row.avatar_url} name={row.name} size={32} />
                          <div>
                            <strong className="adm-identity__name">
                              <span className="adm-inline adm-gap">
                                {row.name}
                                {row.verified && <VerifiedSeal size={15} />}
                              </span>
                            </strong>
                            <span className="adm-identity__sub">
                              {row.slug}
                              {row.last_activity ? ` · active ${fmtRelative(row.last_activity)}` : ''}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="adm-num">{fmtNumber(row.apps_published)}</td>
                      <td className="adm-num">{fmtNumber(row.downloads)}</td>
                      <td className="adm-num">{fmtNumber(row.saves)}</td>
                      <td className="adm-num">{fmtNumber(row.reviews)}</td>
                      <td className="adm-num">{fmtNumber(row.engagement)}</td>
                      <td>
                        <div className="adm-scorecell">
                          <span className="adm-scorecell__num">{fmtNumber(row.score)}</span>
                          <span className="adm-scorecell__track" aria-hidden="true">
                            <span style={{ width: `${Math.max(3, (row.score / maxScore) * 100)}%` }} />
                          </span>
                        </div>
                      </td>
                      <td>
                        {row.verified ? (
                          <div className="adm-inline adm-gap">
                            <StatusPill tone="info">Verified</StatusPill>
                            <button type="button" className="adm-btn adm-btn--quiet adm-btn--sm" onClick={() => openDialog(row, false)}>
                              Revoke
                            </button>
                          </div>
                        ) : row.eligible ? (
                          <div className="adm-inline adm-gap">
                            <StatusPill tone="ok">Eligible</StatusPill>
                            <button type="button" className="adm-btn adm-btn--primary adm-btn--sm" onClick={() => openDialog(row, true)}>
                              Verify
                            </button>
                          </div>
                        ) : (
                          <div className="adm-inline adm-gap">
                            <span className="adm-missing">
                              {missingParts(row).map((line) => (
                                <span key={line}>{line}</span>
                              ))}
                            </span>
                            <button type="button" className="adm-btn adm-btn--quiet adm-btn--sm" onClick={() => openDialog(row, true)}>
                              Verify anyway
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      {data && <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />}

      {target && (
        <Dialog
          title={target.verify ? `Give ${target.row.name} the verified badge?` : `Remove the verified badge from ${target.row.name}?`}
          description={
            target.verify ? (
              <>
                The blue seal appears next to their name on listings, search results and the developer ranking.
                {!target.row.eligible && (
                  <>
                    {' '}
                    <b>They don&apos;t meet the bar yet</b> ({missingFor(target.row)}).
                  </>
                )}
              </>
            ) : (
              <>
                {target.row.name} joined {fmtDate(target.row.created_at)} and has {target.row.apps_published} published{' '}
                {target.row.apps_published === 1 ? 'app' : 'apps'}. The seal disappears everywhere immediately.
              </>
            )
          }
          onClose={() => setTarget(null)}
          footer={
            <>
              <button type="button" className="adm-btn" onClick={() => setTarget(null)} disabled={busy}>
                Cancel
              </button>
              <button
                type="button"
                className={target.verify ? 'adm-btn adm-btn--primary' : 'adm-btn adm-btn--danger-solid'}
                onClick={() => void submit()}
                disabled={busy}
              >
                {busy ? 'Saving…' : target.verify ? 'Grant the badge' : 'Remove the badge'}
              </button>
            </>
          }
        >
          <Field label="Note for the activity log" hint="Optional. Shown only to administrators.">
            <input
              className="adm-input"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder={target.verify ? 'e.g. Consistent releases since spring' : 'e.g. Ownership dispute under review'}
              autoFocus
            />
          </Field>
          {dialogError && <p className="adm-form-error">{dialogError}</p>}
        </Dialog>
      )}
    </>
  );
}
