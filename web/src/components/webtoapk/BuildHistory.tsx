import { formatBytes, formatDateTime, formatDuration, type StudioBuildSummary } from '../../lib/studio';
import { BuildStatusPill, Glyph } from './ui';

export function BuildHistory({
  builds,
  loading,
  onRefresh,
  onView,
  onDownload,
  downloadingId,
  onRebuild,
  rebuildingId,
  onDelete,
  deletingId,
  confirmDeleteId,
  setConfirmDeleteId,
  onNewBuild,
}: {
  builds: StudioBuildSummary[];
  loading: boolean;
  onRefresh: () => void;
  onView: (id: string) => void;
  onDownload: (id: string) => void;
  downloadingId: string | null;
  onRebuild: (id: string) => void;
  rebuildingId: string | null;
  onDelete: (id: string) => void;
  deletingId: string | null;
  confirmDeleteId: string | null;
  setConfirmDeleteId: (id: string | null) => void;
  onNewBuild: () => void;
}) {
  return (
    <div className="wtap-history">
      <header className="studio-head">
        <div>
          <p className="kicker">Build history</p>
          <h1 className="studio-title">Your past builds.</h1>
          <p className="studio-lede">
            Every generated APK is stored privately against your developer account. Download old builds, rebuild with the
            saved project, inspect logs or delete artifacts you no longer need.
          </p>
        </div>
        <div className="wtap-history__head-actions">
          <button type="button" className="button button--outline button--small" onClick={onRefresh} disabled={loading}>
            <Glyph name="refresh" /> {loading ? 'Refreshing…' : 'Refresh'}
          </button>
          <button type="button" className="button button--primary button--small" onClick={onNewBuild}>
            <Glyph name="plus" /> New build
          </button>
        </div>
      </header>

      {loading && builds.length === 0 ? (
        <div className="wtap-panel wtap-empty">
          <span className="wtap-spinner" aria-hidden="true" />
          <div>
            <strong>Loading your build history…</strong>
            <span>Checking your saved build jobs.</span>
          </div>
        </div>
      ) : builds.length === 0 ? (
        <div className="wtap-panel wtap-empty wtap-empty--tall">
          <span className="wtap-empty__icon">
            <Glyph name="layers" />
          </span>
          <div>
            <strong>No builds yet.</strong>
            <span>Upload a ZIP with index.html, CSS, JavaScript and assets to create your first signed APK.</span>
          </div>
          <button type="button" className="button button--primary" onClick={onNewBuild}>
            <Glyph name="upload" /> Open Web-to-APK Studio
          </button>
        </div>
      ) : (
        <div className="wtap-history__list" role="list">
          {builds.map((build) => {
            const inFlight = build.status === 'running' || build.status === 'queued';
            const confirming = confirmDeleteId === build.id;
            return (
              <article className="wtap-panel wtap-history-row" role="listitem" key={build.id}>
                <div className="wtap-history-row__main">
                  <div className="wtap-history-row__icon" aria-hidden="true">
                    {build.appName.slice(0, 1).toUpperCase()}
                  </div>
                  <div className="wtap-history-row__text">
                    <div className="wtap-history-row__title">
                      <h2>{build.appName}</h2>
                      <BuildStatusPill status={build.status} />
                    </div>
                    <p className="wtap-history-row__package">{build.packageName || 'Package not set'}</p>
                    <p className="wtap-history-row__meta">
                      <span>Project: {build.projectName}</span>
                      <span>Version {build.versionName || '—'} (code {build.versionCode || 0})</span>
                      <span>{formatDateTime(build.completedAt ?? build.createdAt)}</span>
                    </p>
                    <p className="wtap-history-row__meta">
                      <span>APK {formatBytes(build.artifactSize)}</span>
                      <span>Duration {formatDuration(build.durationMs)}</span>
                      <span>{build.downloadAvailable ? 'Download available' : inFlight ? `Stage: ${build.stage}` : 'No APK stored'}</span>
                    </p>
                    {build.status === 'failed' && build.errorMessage && (
                      <p className="wtap-history-row__error">{build.errorMessage}</p>
                    )}
                  </div>
                </div>
                <div className="wtap-history-row__actions">
                  {!inFlight && build.status !== 'uploading' && (
                    <button type="button" className="button button--outline button--small" onClick={() => onView(build.id)}>
                      <Glyph name="external" /> View build
                    </button>
                  )}
                  {build.downloadAvailable && (
                    <button
                      type="button"
                      className="button button--primary button--small"
                      onClick={() => onDownload(build.id)}
                      disabled={downloadingId === build.id}
                    >
                      <Glyph name="download" /> {downloadingId === build.id ? 'Preparing…' : 'Download APK'}
                    </button>
                  )}
                  {!inFlight && build.status !== 'uploading' && (
                    <button
                      type="button"
                      className="button button--outline button--small"
                      onClick={() => onRebuild(build.id)}
                      disabled={rebuildingId === build.id}
                    >
                      <Glyph name="refresh" /> {rebuildingId === build.id ? 'Queueing…' : 'Rebuild'}
                    </button>
                  )}
                  {!inFlight && (
                    <button
                      type="button"
                      className="button button--danger-ghost button--small"
                      onClick={() => setConfirmDeleteId(confirming ? null : build.id)}
                    >
                      <Glyph name="trash" /> Delete
                    </button>
                  )}
                </div>
                {confirming && (
                  <div className="wtap-confirm" role="alert">
                    <div>
                      <strong>Delete this build and its APK?</strong>
                      <p>The stored artifact and uploaded project files are removed. This cannot be undone.</p>
                    </div>
                    <div className="wtap-confirm__actions">
                      <button
                        type="button"
                        className="button button--danger button--small"
                        onClick={() => onDelete(build.id)}
                        disabled={deletingId === build.id}
                      >
                        {deletingId === build.id ? 'Deleting…' : 'Delete permanently'}
                      </button>
                      <button
                        type="button"
                        className="button button--ghost button--small"
                        onClick={() => setConfirmDeleteId(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
