import { useEffect, useRef } from 'react';
import {
  formatBytes,
  formatDuration,
  STUDIO_STAGES,
  stageIndex,
  type StudioBuildJob,
} from '../../lib/studio';
import { Glyph } from './ui';

function stageState(job: StudioBuildJob, index: number): 'done' | 'active' | 'failed' | 'pending' {
  if (job.status === 'succeeded') return 'done';
  let currentIndex = stageIndex(job.stage);
  if (job.stage === 'queued' || job.stage === 'uploading') currentIndex = 1;
  if (job.status === 'failed' && index === currentIndex) return 'failed';
  if (job.status === 'cancelled' && index === currentIndex) return 'failed';
  if (index < currentIndex) return 'done';
  if (index === currentIndex) return 'active';
  return 'pending';
}

function elapsedBetween(start: string | null, end: string | null): number {
  if (!start) return 0;
  const from = new Date(start).getTime();
  if (Number.isNaN(from)) return 0;
  const to = end ? new Date(end).getTime() : Date.now();
  return Math.max(0, to - from);
}

export function BuildProgress({
  job,
  onRetry,
  onNewBuild,
  retrying,
}: {
  job: StudioBuildJob;
  onRetry: () => void;
  onNewBuild: () => void;
  retrying: boolean;
}) {
  const logRef = useRef<HTMLDivElement | null>(null);
  const logs = job.logs ?? [];
  const live = job.status === 'queued' || job.status === 'running';
  const failed = job.status === 'failed' || job.status === 'cancelled';
  const currentIndex = job.stage === 'queued' || job.stage === 'uploading' ? 1 : stageIndex(job.stage);
  const currentStage = STUDIO_STAGES[Math.min(currentIndex, STUDIO_STAGES.length - 1)];
  const elapsed = elapsedBetween(job.startedAt ?? job.createdAt, job.completedAt);
  const config = job.config ?? ({} as StudioBuildJob['config']);

  useEffect(() => {
    const node = logRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [logs.length]);

  return (
    <div className="wtap-progress-wrap">
      <section className="wtap-panel wtap-progress" aria-labelledby="wtap-progress-title">
        <header className="wtap-panel__head">
          <div>
            <p className="kicker">{failed ? 'Build stopped' : job.status === 'succeeded' ? 'Build complete' : 'Building on the worker'}</p>
            <h2 id="wtap-progress-title" className="wtap-panel__title">
              {failed ? `${String(config.name || job.projectName || 'Your app')} could not be built.` : `Building ${String(config.name || job.projectName || 'your app')}…`}
            </h2>
            <p className="wtap-panel__sub">
              {String(config.packageName || job.apkPackage || '')} {config.versionName ? `· v${String(config.versionName)}` : ''} ·{' '}
              {formatBytes(job.uploadSize)} project
            </p>
          </div>
          <div className="wtap-progress__percent" aria-live="polite">
            <strong>{Math.max(0, Math.min(100, job.progress))}%</strong>
            <span>{failed ? 'stopped' : live ? 'in progress' : 'done'}</span>
          </div>
        </header>

        <div className="wtap-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.max(0, Math.min(100, job.progress))}>
          <span
            className={`wtap-bar__fill ${failed ? 'wtap-bar__fill--failed' : ''}`}
            style={{ width: `${Math.max(3, Math.min(100, job.progress))}%` }}
          />
        </div>

        <div className="wtap-progress__meta">
          <span>
            <Glyph name="clock" /> {currentStage?.label ?? job.stage}
          </span>
          <span>Elapsed {formatDuration(elapsed)}</span>
          {job.startedAt && <span>Started {new Date(job.startedAt).toLocaleTimeString('en', { hour12: false })}</span>}
          {job.attempts > 1 && <span>Attempt {job.attempts}</span>}
        </div>

        <ol className="wtap-stages">
          {STUDIO_STAGES.map((stage, index) => {
            const state = stageState(job, index);
            return (
              <li key={stage.key} className={`wtap-stage wtap-stage--${state}`} aria-current={state === 'active' ? 'step' : undefined}>
                <span className="wtap-stage__marker">
                  {state === 'done' ? (
                    <Glyph name="check" />
                  ) : state === 'failed' ? (
                    <Glyph name="close" />
                  ) : state === 'active' ? (
                    <span className="wtap-spinner" aria-hidden="true" />
                  ) : (
                    <span className="wtap-stage__dot" aria-hidden="true" />
                  )}
                </span>
                <div className="wtap-stage__body">
                  <span className="wtap-stage__index">{String(index + 1).padStart(2, '0')}</span>
                  <strong>{stage.label}</strong>
                  <span className="wtap-stage__state">
                    {state === 'done' ? 'Complete' : state === 'failed' ? 'Failed' : state === 'active' ? 'In progress' : 'Waiting'}
                  </span>
                </div>
              </li>
            );
          })}
        </ol>
      </section>

      {failed && (
        <section className="wtap-panel wtap-error-panel" role="alert">
          <span className="wtap-issue__icon wtap-issue__icon--error">
            <Glyph name="close" />
          </span>
          <div>
            <h3>{job.status === 'cancelled' ? 'Build cancelled' : 'The build failed'}</h3>
            <p>{job.errorMessage || 'The build worker stopped before finishing. Check the build logs and try again.'}</p>
            <div className="wtap-error-panel__actions">
              {job.status !== 'cancelled' && (
                <button type="button" className="button button--primary" onClick={onRetry} disabled={retrying}>
                  <Glyph name="refresh" /> {retrying ? 'Retrying…' : 'Retry build'}
                </button>
              )}
              <button type="button" className="button button--outline" onClick={onNewBuild}>
                <Glyph name="plus" /> Start a new build
              </button>
            </div>
            <p className="field__hint">
              Retry reuses the uploaded project and saved configuration. If you need to change settings, start a new build.
            </p>
          </div>
        </section>
      )}

      <section className="wtap-panel wtap-logs" aria-labelledby="wtap-logs-title">
        <header className="wtap-panel__head wtap-panel__head--tight">
          <div>
            <p className="kicker">Build logs</p>
            <h2 id="wtap-logs-title" className="wtap-panel__title wtap-panel__title--sm">
              Real output from the Android build worker
            </h2>
          </div>
          <span className="wtap-pill">
            {logs.length} entr{logs.length === 1 ? 'y' : 'ies'}
          </span>
        </header>
        <div className="wtap-logs__window" ref={logRef} tabIndex={0} aria-label="Build log output">
          {logs.length === 0 ? (
            <p className="wtap-logs__empty">
              {job.status === 'queued' ? 'Queued. Waiting for an Android build worker to pick up this job…' : 'Waiting for the worker…'}
            </p>
          ) : (
            <ol className="wtap-logs__list">
              {logs.map((entry, index) => (
                <li key={`${entry.at}-${index}`} className={`wtap-log wtap-log--${entry.level}`}>
                  <time dateTime={entry.at}>{new Date(entry.at).toLocaleTimeString('en', { hour12: false })}</time>
                  <span className="wtap-log__level">{entry.level}</span>
                  <span className="wtap-log__message">{entry.message}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
      </section>
    </div>
  );
}
