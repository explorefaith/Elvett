import { useEffect, useState } from 'react';
import { adminApi } from '../api';
import { AttentionChart, BarList } from '../charts';
import { fmtDay, fmtNumber, fmtRange, pct } from '../format';
import { IconChevronLeft, IconChevronRight, IconRefresh } from '../icons';
import { ErrorNote, PageHead, Panel, Segmented, SkeletonRows, useLoad } from '../ui';

type Attention = {
  from: string;
  to: string;
  totals: {
    views: number;
    downloads: number;
    saves: number;
    reviews: number;
    signups: number;
    active_users: number;
    new_apps: number;
    new_reports: number;
    new_app_reports: number;
    new_feedback: number;
  };
  series: { day: string; views: number; downloads: number; saves: number; reviews: number; signups: number }[];
  top_apps: { id: string; name: string; slug: string; icon_url: string | null; views: number; downloads: number; saves: number; reviews: number; score: number }[];
  top_categories: { name: string; slug: string; views: number; downloads: number; saves: number; reviews: number; score: number }[];
  top_developers: { id: string; name: string; slug: string; avatar_url: string | null; verified: boolean; views: number; downloads: number; saves: number; reviews: number; score: number }[];
};

type AnalyticsResponse = {
  period: 'week' | 'month';
  offset: number;
  from: string;
  to: string;
  current: Attention;
  previous: Attention;
  deltas: Record<string, { diff: number; pct: number | null }>;
  year_totals: Record<string, number>;
};

type Metric = 'views' | 'downloads' | 'saves' | 'reviews' | 'signups';

const METRICS: { value: Metric; label: string }[] = [
  { value: 'views', label: 'App views' },
  { value: 'downloads', label: 'Downloads' },
  { value: 'saves', label: 'Saves' },
  { value: 'reviews', label: 'Reviews' },
  { value: 'signups', label: 'New accounts' },
];

function DeltaChip({ delta, neutral = false }: { delta?: { diff: number; pct: number | null }; neutral?: boolean }) {
  if (!delta) return null;
  if (delta.pct === null && delta.diff === 0) return <span className="adm-delta adm-delta--flat">0%</span>;
  if (delta.pct === null) return <span className={`adm-delta ${neutral ? 'adm-delta--flat' : 'adm-delta--up'}`}>new</span>;
  if (delta.diff === 0) return <span className="adm-delta adm-delta--flat">0%</span>;
  const tone = neutral ? 'adm-delta--flat' : delta.diff > 0 ? 'adm-delta--up' : 'adm-delta--down';
  return (
    <span className={`adm-delta ${tone}`} title={`${delta.diff > 0 ? '+' : ''}${fmtNumber(delta.diff)} vs previous period`}>
      {pct(delta.pct)}
    </span>
  );
}

export function AnalyticsView() {
  const [period, setPeriod] = useState<'week' | 'month'>('week');
  const [offset, setOffset] = useState(0);
  const [metric, setMetric] = useState<Metric>('views');
  const [tick, setTick] = useState(0);

  useEffect(() => {
    setOffset(0);
  }, [period]);

  const report = useLoad(() => adminApi<AnalyticsResponse>('analytics', { period, offset }), [period, offset, tick]);
  const data = report.data;

  const periodLabel = data
    ? period === 'week'
      ? offset === 0
        ? 'This week'
        : offset === 1
          ? 'Last week'
          : `${offset} weeks ago`
      : offset === 0
        ? 'This month'
        : offset === 1
          ? 'Last month'
          : `${offset} months ago`
    : '';

  return (
    <>
      <PageHead
        title="Attention"
        description="How much attention MeowPack got in a week or a month: views, downloads, saves, reviews and new accounts, with the period before for comparison."
      />

      <div className="adm-toolbar adm-toolbar--period">
        <Segmented
          value={period}
          onChange={(value) => setPeriod(value === 'month' ? 'month' : 'week')}
          options={[
            { value: 'week', label: 'This week' },
            { value: 'month', label: 'This month' },
          ]}
        />
        <div className="adm-periodnav">
          <button type="button" className="adm-btn adm-btn--quiet adm-btn--icon adm-btn--sm" onClick={() => setOffset((value) => Math.min(12, value + 1))} aria-label="Previous period">
            <IconChevronLeft size={16} />
          </button>
          <span className="adm-periodnav__label">
            {data ? fmtRange(data.from, data.to) : 'Loading…'}
            {periodLabel && offset > 0 ? ` (${periodLabel})` : ''}
          </span>
          <button type="button" className="adm-btn adm-btn--quiet adm-btn--icon adm-btn--sm" disabled={offset === 0} onClick={() => setOffset((value) => Math.max(0, value - 1))} aria-label="Next period">
            <IconChevronRight size={16} />
          </button>
        </div>
        <button type="button" className="adm-btn adm-btn--quiet adm-btn--icon" onClick={() => setTick((v) => v + 1)} aria-label="Refresh report">
          <IconRefresh size={16} />
        </button>
      </div>

      {report.error && <ErrorNote message={report.error} onRetry={report.reload} />}
      {!data && !report.error && (
        <Panel>
          <SkeletonRows rows={6} />
        </Panel>
      )}

      {data && (
        <>
          <div className="adm-strip" role="list">
            <div className="adm-stat" role="listitem">
              <span className="adm-stat__label">App views</span>
              <span className="adm-stat__value">
                {fmtNumber(data.current.totals.views)}
                <DeltaChip delta={data.deltas.views} />
              </span>
              <span className="adm-stat__sub">page opens for published apps</span>
            </div>
            <div className="adm-stat" role="listitem">
              <span className="adm-stat__label">Downloads</span>
              <span className="adm-stat__value">
                {fmtNumber(data.current.totals.downloads)}
                <DeltaChip delta={data.deltas.downloads} />
              </span>
              <span className="adm-stat__sub">APK downloads recorded</span>
            </div>
            <div className="adm-stat" role="listitem">
              <span className="adm-stat__label">Saves</span>
              <span className="adm-stat__value">
                {fmtNumber(data.current.totals.saves)}
                <DeltaChip delta={data.deltas.saves} />
              </span>
              <span className="adm-stat__sub">people adding apps to a list</span>
            </div>
            <div className="adm-stat" role="listitem">
              <span className="adm-stat__label">Reviews</span>
              <span className="adm-stat__value">
                {fmtNumber(data.current.totals.reviews)}
                <DeltaChip delta={data.deltas.reviews} />
              </span>
              <span className="adm-stat__sub">ratings written</span>
            </div>
            <div className="adm-stat" role="listitem">
              <span className="adm-stat__label">Active users</span>
              <span className="adm-stat__value">
                {fmtNumber(data.current.totals.active_users)}
                <DeltaChip delta={data.deltas.active_users} />
              </span>
              <span className="adm-stat__sub">signed-in people who viewed, saved, reviewed or downloaded</span>
            </div>
            <div className="adm-stat" role="listitem">
              <span className="adm-stat__label">New accounts</span>
              <span className="adm-stat__value">
                {fmtNumber(data.current.totals.signups)}
                <DeltaChip delta={data.deltas.signups} />
              </span>
              <span className="adm-stat__sub">sign-ups in the period</span>
            </div>
          </div>

          <div className="adm-period-notes">
            <span>
              <b>{fmtNumber(data.current.totals.new_apps)}</b> new listings published
            </span>
            <span>
              <b>{fmtNumber(data.current.totals.new_reports)}</b> security reports generated
            </span>
            <span>
              <b>{fmtNumber(data.current.totals.new_app_reports)}</b> app reports received
            </span>
            <span>
              <b>{fmtNumber(data.current.totals.new_feedback)}</b> feedback messages
            </span>
          </div>

          <Panel
            title="Daily attention"
            subtitle="Solid line: this period. Dotted line: the period before, aligned day by day."
            action={
              <div className="adm-metricpick" role="tablist" aria-label="Metric">
                {METRICS.map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    role="tab"
                    aria-selected={metric === item.value}
                    className={metric === item.value ? 'is-active' : ''}
                    onClick={() => setMetric(item.value)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            }
          >
            <AttentionChart
              current={data.current.series.map((point) => ({ day: point.day, value: Number(point[metric] ?? 0) }))}
              previous={data.previous.series.map((point) => ({ day: point.day, value: Number(point[metric] ?? 0) }))}
              currentLabel={periodLabel || 'This period'}
              previousLabel="Previous period"
              dayLabel={fmtDay}
            />
          </Panel>

          <div className="adm-grid-3">
            <Panel title="Top apps" subtitle="Ranked by views, saves and reviews in the period.">
              <BarList
                emptyLabel="No app got attention in this period."
                items={data.current.top_apps.map((app) => ({
                  key: app.id,
                  label: app.name,
                  value: app.score,
                  sub: `${fmtNumber(app.views)} views · ${fmtNumber(app.downloads)} downloads · ${fmtNumber(app.saves)} saves · ${fmtNumber(app.reviews)} reviews`,
                }))}
              />
            </Panel>
            <Panel title="Top categories" subtitle="Where the attention landed.">
              <BarList
                emptyLabel="No category activity in this period."
                items={data.current.top_categories.map((category) => ({
                  key: category.slug,
                  label: category.name,
                  value: category.score,
                  sub: `${fmtNumber(category.views)} views · ${fmtNumber(category.downloads)} downloads · ${fmtNumber(category.saves)} saves`,
                }))}
              />
            </Panel>
            <Panel title="Top developers" subtitle="Who earned the most attention.">
              <BarList
                emptyLabel="No developer activity in this period."
                items={data.current.top_developers.map((developer) => ({
                  key: developer.id,
                  label: developer.name,
                  value: developer.score,
                  verified: developer.verified,
                  sub: `${fmtNumber(developer.views)} views · ${fmtNumber(developer.downloads)} downloads · ${fmtNumber(developer.reviews)} reviews`,
                }))}
              />
            </Panel>
          </div>

          <p className="adm-footnote adm-footnote--after">
            Over the last 12 months: {fmtNumber(data.year_totals.views ?? 0)} views, {fmtNumber(data.year_totals.downloads ?? 0)} downloads,{' '}
            {fmtNumber(data.year_totals.saves ?? 0)} saves, {fmtNumber(data.year_totals.reviews ?? 0)} reviews and{' '}
            {fmtNumber(data.year_totals.signups ?? 0)} new accounts. Score = views + 2 × saves + 3 × reviews + downloads.
          </p>
        </>
      )}
    </>
  );
}
