import { useEffect } from 'react';
import { DeveloperAccess } from './DeveloperAccess';
import { Mark } from './Mark';

type PortalPageProps = {
  mode?: 'signin' | 'signup';
  variant?: 'studio' | 'web-to-apk';
};

export function PortalPage({ mode, variant = 'studio' }: PortalPageProps) {
  const isWebToApk = variant === 'web-to-apk';

  useEffect(() => {
    const previous = document.title;
    document.title = isWebToApk
      ? 'Web-to-APK Studio — MeowPack'
      : mode === 'signup'
        ? 'Create account — MeowPack Developer Studio'
        : mode === 'signin'
          ? 'Sign in — MeowPack Developer Studio'
          : 'MeowPack Developer Studio';
    return () => {
      document.title = previous;
    };
  }, [mode, isWebToApk]);

  return (
    <div className="page portal-page" id="top">
      <header className="portal-top">
        <div className="shell portal-top__inner">
          <a className="brand" href="/" aria-label="MeowPack home">
            <Mark className="brand__mark" />
            <span>MeowPack</span>
          </a>
          <span className="portal-top__label">{isWebToApk ? 'Web-to-APK Studio' : 'Developer studio'}</span>
          <a className="portal-top__back" href={isWebToApk ? '/portal' : '/'}>
            {isWebToApk ? 'Developer studio' : 'Back to MeowPack'}
          </a>
        </div>
      </header>

      <main className="portal-main">
        <DeveloperAccess portal authMode={mode} variant={variant} />
      </main>

      <footer className="portal-foot">
        <div className="shell portal-foot__inner">
          <span>{isWebToApk ? 'MeowPack Web-to-APK Studio' : 'MeowPack developer studio'}</span>
          <span>
            {isWebToApk
              ? 'ZIP projects are built in an isolated Android worker. Nothing uploaded is executed on the website.'
              : 'Releases come from public GitHub repositories. APKs are checked before publishing.'}
          </span>
        </div>
      </footer>
    </div>
  );
}
