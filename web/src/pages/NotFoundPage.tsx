import { Mark } from '../components/Mark';
import { PixelRenderScene } from '../components/notfound/PixelRenderScene';
import { Link } from '../lib/router';

export function NotFoundPage({ path }: { path: string }) {
  const shown = path.length > 38 ? `${path.slice(0, 35)}…` : path;

  return (
    <div className="as-site nf">
      <div className="as-shell nf__shell">
        <section className="nf__copy" aria-labelledby="nf-title">
          <span className="nf__eyebrow">
            <i aria-hidden="true" />
            Error 404 · Page not found
          </span>
          <div className="nf__code" aria-hidden="true">
            404
          </div>
          <h1 className="nf__title" id="nf-title">
            This page slipped <em>off the shelf.</em>
          </h1>
          <p className="nf__lede">
            <strong>404 — Page not found.</strong> The link may be broken, the app moved, or the page never
            existed. While the render finishes, the studio cats and pandas are keeping the meadow warm.
          </p>
          <div className="nf__route" aria-label="Requested route">
            <span className="nf__route-method">GET</span>
            <code>{shown}</code>
            <span className="nf__route-status">404 Not Found</span>
          </div>
          <div className="nf__actions">
            <Link to="/" className="as-btn as-btn--primary as-btn--large">
              Back to the storefront
            </Link>
            <Link to="/apps" className="as-btn as-btn--secondary as-btn--large">
              Browse apps
            </Link>
          </div>
          <p className="nf__hint">
            <i aria-hidden="true" />
            Move your cursor to wake them up · click anywhere for hearts
          </p>
        </section>

        <section className="nf__stage" aria-label="404 render preview">
          <PixelRenderScene />
          <div className="nf__caption">
            <span className="nf__caption-brand">
              <Mark className="nf__caption-mark" />
              MeowPack render room
            </span>
            <span>clip_404.mp4 · 00:00:18 · loop</span>
          </div>
        </section>
      </div>
    </div>
  );
}
