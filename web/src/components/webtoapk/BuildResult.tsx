import { useState } from 'react';
import { formatBytes, formatDateTime, formatDuration, type StudioBuildJob } from '../../lib/studio';
import { BuildStatusPill, Glyph } from './ui';

export function BuildResult({
  job,
  iconPreviewUrl,
  localIconPreview,
  downloading,
  rebuilding,
  onDownload,
  onRebuild,
  onPublish,
  onNewBuild,
}: {
  job: StudioBuildJob;
  iconPreviewUrl: string | null;
  localIconPreview: string | null;
  downloading: boolean;
  rebuilding: boolean;
  onDownload: () => void;
  onRebuild: () => void;
  onPublish: () => void;
  onNewBuild: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const config = job.config ?? ({} as StudioBuildJob['config']);
  const result = job.result;
  const appName = String(config.name || result?.label || job.projectName || 'Android app');
  const packageName = result?.packageName || job.apkPackage || String(config.packageName || '—');
  const versionName = result?.versionName || job.apkVersionName || String(config.versionName || '—');
  const versionCode = result?.versionCode ?? job.apkVersionCode ?? Number(config.versionCode ?? 0);
  const size = result?.size ?? job.artifactSize ?? 0;
  const sha256 = result?.sha256 || job.artifactSha256 || '';
  const minSdk = result?.minSdk ?? job.apkMinSdk;
  const targetSdk = result?.targetSdk ?? job.apkTargetSdk;
  const permissions = result?.permissions ?? job.apkPermissions ?? [];
  const builtAt = result?.builtAt || job.completedAt;
  const duration = result?.durationMs ?? job.durationMs;
  const icon = iconPreviewUrl || localIconPreview;
  const logs = job.logs ?? [];

  async function copyChecksum() {
    if (!sha256) return;
    try {
      await navigator.clipboard.writeText(sha256);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="wtap-result-wrap">
      <section className="wtap-panel wtap-result" aria-labelledby="wtap-result-title">
        <div className="wtap-result__hero">
          <div className="wtap-result__icon">
            {icon ? <img src={icon} alt="" /> : <span aria-hidden="true">{appName.slice(0, 1).toUpperCase()}</span>}
          </div>
          <div className="wtap-result__identity">
            <p className="kicker">Build completed</p>
            <h2 id="wtap-result-title">{appName}</h2>
            <p className="wtap-result__package">{packageName}</p>
            <div className="wtap-result__badges">
              <BuildStatusPill status="succeeded" />
              <span className="wtap-pill">Signed release APK</span>
              <span className="wtap-pill">Android {minSdk ?? 24}+</span>
            </div>
          </div>
          <div className="wtap-result__seal" aria-hidden="true">
            <Glyph name="shield" />
            <span>Verified</span>
          </div>
        </div>

        <dl className="wtap-facts">
          <div>
            <dt>Build status</dt>
            <dd>Completed</dd>
          </div>
          <div>
            <dt>Version</dt>
            <dd>
              {versionName} <span>(code {versionCode})</span>
            </dd>
          </div>
          <div>
            <dt>APK file size</dt>
            <dd>{formatBytes(size)}</dd>
          </div>
          <div>
            <dt>Build date</dt>
            <dd>{formatDateTime(builtAt)}</dd>
          </div>
          <div>
            <dt>Build duration</dt>
            <dd>{formatDuration(duration)}</dd>
          </div>
          <div>
            <dt>Android support</dt>
            <dd>
              {minSdk ?? 24}+{targetSdk ? ` (target ${targetSdk})` : ''}
            </dd>
          </div>
          <div>
            <dt>Permissions</dt>
            <dd>{permissions.length ? permissions.map((item) => item.split('.').pop()).join(', ') : 'None requested'}</dd>
          </div>
          <div>
            <dt>Entry point</dt>
            <dd>{result?.entryPath || config.entryPath || job.entryPath || 'index.html'}</dd>
          </div>
          <div>
            <dt>Signing</dt>
            <dd>{result?.signing?.scheme ?? 'APK Signature Scheme v2/v3'}</dd>
          </div>
        </dl>

        {sha256 && (
          <div className="wtap-checksum">
            <div>
              <span>SHA-256 checksum</span>
              <code>{sha256}</code>
            </div>
            <button type="button" className="button button--outline button--small" onClick={copyChecksum}>
              <Glyph name="copy" /> {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
        )}

        <div className="wtap-result__actions">
          <button type="button" className="button button--primary wtap-result__primary" onClick={onDownload} disabled={downloading}>
            <Glyph name="download" /> {downloading ? 'Creating secure link…' : 'Download APK'}
          </button>
          <button type="button" className="button wtap-publish-button" onClick={onPublish}>
            <Glyph name="publish" /> Publish to MeowPack
          </button>
          <button type="button" className="button button--outline" onClick={onRebuild} disabled={rebuilding}>
            <Glyph name="refresh" /> {rebuilding ? 'Rebuilding…' : 'Rebuild'}
          </button>
          <button type="button" className="button button--ghost" onClick={onNewBuild}>
            <Glyph name="plus" /> Start a new build
          </button>
        </div>
        <p className="wtap-footnote">
          Downloads use a short-lived signed URL. The APK is built with a real Android SDK and Gradle, signed with the
          worker's release key and validated before it is stored. Install it on Android 8.0+ devices that allow installs
          from your browser or file manager.
        </p>
      </section>

      {logs.length > 0 && (
        <details className="wtap-panel wtap-result-logs">
          <summary>
            <span>
              <Glyph name="log" /> View build logs
            </span>
            <span className="wtap-pill">{logs.length} entries</span>
          </summary>
          <ol className="wtap-logs__list">
            {logs.map((entry, index) => (
              <li key={`${entry.at}-${index}`} className={`wtap-log wtap-log--${entry.level}`}>
                <time dateTime={entry.at}>{new Date(entry.at).toLocaleTimeString('en', { hour12: false })}</time>
                <span className="wtap-log__level">{entry.level}</span>
                <span className="wtap-log__message">{entry.message}</span>
              </li>
            ))}
          </ol>
        </details>
      )}
    </div>
  );
}
