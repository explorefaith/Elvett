import { DownloadIcon, Mark, ReleaseSeal } from './Mark';
import { formatFileSize, formatReleaseDate, type ReleaseInfo } from '../lib/release';

export function ReleasePlate({ release }: { release: ReleaseInfo }) {
  return (
    <aside className="plate" aria-label="Current MeowPack release">
      <div className="plate__top">
        <span>Current release</span>
        <span className="plate__live">
          <i className="dot dot--bronze" aria-hidden="true" />
          {release.source === 'github' ? 'Live from GitHub' : 'Preview build'}
        </span>
      </div>

      <div className="plate__mark">
        <Mark className="plate__mark-svg" />
        <span className="plate__word">MeowPack</span>
      </div>
      <ReleaseSeal className="plate__seal" />

      <dl className="plate__rows">
        <div>
          <dt>Version</dt>
          <dd>{release.version} preview</dd>
        </div>
        <div>
          <dt>File</dt>
          <dd className="mono">{release.apkName}</dd>
        </div>
        <div>
          <dt>Size</dt>
          <dd>{formatFileSize(release.size)}</dd>
        </div>
        <div>
          <dt>Published</dt>
          <dd>{formatReleaseDate(release.publishedAt)}</dd>
        </div>
        <div>
          <dt>SHA-256</dt>
          <dd className="mono" title={release.sha256 ?? undefined}>
            {release.sha256 ? `${release.sha256.slice(0, 16)}…` : 'Listed on GitHub'}
          </dd>
        </div>
      </dl>

      <a className="plate__cta" href={release.apkUrl} download={release.apkName}>
        Download the APK
        <DownloadIcon />
      </a>
      <p className="plate__foot">
        Direct from GitHub Releases. No account needed. Updating from a development build? Uninstall the old MeowPack first.
      </p>
    </aside>
  );
}
