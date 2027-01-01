import { Mark } from '../components/Mark';
import { PixelRenderScene } from '../components/notfound/PixelRenderScene';
import { Link } from '../lib/router';

export function NotFoundPage({ path }: { path: string }) {
  const shown = path.length > 54 ? `${path.slice(0, 51)}…` : path;

  return (
    <div className="nf">
      <PixelRenderScene />
      <div className="nf__veil" aria-hidden="true" />

      <header className="nf__bar">
        <Link to="/" className="nf__brand" aria-label="MeowPack home">
          <Mark className="nf__brand-mark" />
          <span>MeowPack</span>
        </Link>
        <nav className="nf__nav" aria-label="Site">
          <Link to="/apps">Apps</Link>
          <Link to="/games">Games</Link>
          <Link to="/docs">Docs</Link>
        </nav>
      </header>

      <div className="nf__code" aria-hidden="true">
        404
      </div>

      <main className="nf__hero">
        <h1 className="nf__title">This page slipped off the shelf.</h1>
        <p className="nf__lede">
          <strong>404 — Page not found.</strong> The link is broken, the app moved, or the page never existed.
          Move your cursor across the meadow — the cats and pandas are still here.
        </p>
        <p className="nf__path">
          <span>Requested</span>
          <code>{shown}</code>
        </p>
        <div className="nf__actions">
          <Link to="/" className="as-btn as-btn--primary as-btn--large">
            Back to the storefront
          </Link>
          <Link to="/apps" className="as-btn as-btn--secondary as-btn--large">
            Browse apps
          </Link>
        </div>
      </main>
    </div>
  );
}
