import { useEffect } from 'react';
import { DeveloperAccess } from './DeveloperAccess';
import { Mark } from './Mark';

type PortalPageProps = {
  mode?: 'signin' | 'signup';
};

export function PortalPage({ mode }: PortalPageProps) {
  useEffect(() => {
    const previous = document.title;
    document.title =
      mode === 'signup'
        ? 'Create account — Elvett Developer Studio'
        : mode === 'signin'
          ? 'Sign in — Elvett Developer Studio'
          : 'Elvett Developer Studio';
    return () => {
      document.title = previous;
    };
  }, [mode]);

  return (
    <div className="page portal-page" id="top">
      <header className="portal-top">
        <div className="shell portal-top__inner">
          <a className="brand" href="/" aria-label="Elvett home">
            <Mark className="brand__mark" />
            <span>Elvett</span>
          </a>
          <span className="portal-top__label">Developer studio</span>
          <a className="portal-top__back" href="/">
            Back to Elvett
          </a>
        </div>
      </header>

      <main className="portal-main">
        <DeveloperAccess portal authMode={mode} />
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
