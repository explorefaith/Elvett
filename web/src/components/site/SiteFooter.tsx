import { useState } from 'react';
import { Mark } from '../Mark';
import { Link } from '../../lib/router';
import { GITHUB_REPO_URL } from '../../lib/release';
import { SiteDialog } from './SiteDialog';

export function SiteFooter() {
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  return (
    <>
      <footer className="as-footer">
        <div className="as-shell">
          <div className="as-footer__top">
            <div className="as-footer__brand">
              <Link to="/" className="as-brand" aria-label="MeowPack home">
                <Mark className="as-brand__mark" />
                <span>MeowPack</span>
              </Link>
              <p>
                A quieter shelf for Android. Thoughtfully curated apps and games, with releases you can trace and a
                download that respects your time.
              </p>
            </div>
            <div className="as-footer__cols">
              <div>
                <h4>Discover</h4>
                <Link to="/#discover">Today&apos;s picks</Link>
                <Link to="/apps">Apps</Link>
                <Link to="/games">Games</Link>
                <Link to="/#publishing">Publishing</Link>
              </div>
              <div>
                <h4>Developers</h4>
                <Link to="/portal">Developer Studio</Link>
                <Link to="/portal/signin">Developer Sign In</Link>
                <Link to="/portal/web-to-apk">ZIP to APK Builder</Link>
                <Link to="/#developers">Why MeowPack</Link>
              </div>
              <div>
                <h4>Resources</h4>
                <Link to="/docs">Documentation</Link>
                <a href={GITHUB_REPO_URL} target="_blank" rel="noreferrer">GitHub</a>
                <button type="button" className="as-footer__linkbtn" onClick={() => setFeedbackOpen(true)}>
                  Send feedback
                </button>
                <Link to="/safety">Safety Policy</Link>
                <Link to="/privacy">Privacy Policy</Link>
                <Link to="/terms">Terms of Service</Link>
              </div>
            </div>
          </div>
          <div className="as-footer__bottom">
            <span>© 2026 MeowPack. Android is a trademark of Google LLC.</span>
            <span>Releases are verified from public GitHub repositories.</span>
          </div>
        </div>
      </footer>
      {feedbackOpen && <SiteDialog mode="feedback" onClose={() => setFeedbackOpen(false)} />}
    </>
  );
}
