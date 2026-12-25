import { useEffect } from 'react';
import { DeveloperAccess } from './DeveloperAccess';
import { Mark } from './Mark';

export function PortalPage() {
  useEffect(() => {
    const previous = document.title;
    document.title = 'Elvett Developer Studio';
    return () => {
      document.title = previous;
    };
  }, []);

  return (
    <div className="page portal-page" id="top">
      <header className="portal-top">
        <div className="shell portal-top__inner">
          <a className="brand" href="/" aria-label="Elvett home">
            <Mark className="brand__mark" />
            <span>elvett</span>
          </a>
          <span className="portal-top__label">Developer studio</span>
          <a className="portal-top__back" href="/">
            Back to Elvett
          </a>
        </div>
      </header>

      <main className="portal-main">
        <DeveloperAccess portal />
      </main>

      <footer className="portal-foot">
        <div className="shell portal-foot__inner">
          <span>Elvett developer studio</span>
          <span>Releases come from public GitHub repositories. APKs are checked before publishing.</span>
        </div>
      </footer>
    </div>
  );
}
