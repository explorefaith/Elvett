import { ArrowUpRight, DownloadIcon, Mark } from './components/Mark';
import { ReleasePlate } from './components/ReleasePlate';
import { DeveloperAccess } from './components/DeveloperAccess';
import { PortalPage } from './components/PortalPage';
import { formatFileSize, GITHUB_REPO_URL, usePreviewRelease } from './lib/release';

function App() {
  const isPortal = typeof window !== 'undefined' && window.location.pathname.replace(/\/+$/, '') === '/portal';
  if (isPortal) return <PortalPage />;
  return <Landing />;
}

function Landing() {
  const release = usePreviewRelease();

  return (
    <div className="page" id="top">
      <header className="header">
        <div className="shell header__inner">
          <a className="brand" href="#top" aria-label="Elvett home">
            <Mark className="brand__mark" />
            <span>elvett</span>
          </a>
          <nav className="nav" aria-label="Main">
            <a href="#app">The app</a>
            <a href="#publishing">Publishing</a>
            <a href="#developers">Developers</a>
          </nav>
          <div className="header__actions">
            <a className="header__text-link" href="/portal">Developer sign in</a>
            <a className="header__download" href={release.apkUrl} download={release.apkName}>
              Download APK
            </a>
          </div>
        </div>
      </header>

      <main>
        <section className="hero" aria-labelledby="hero-title">
          <div className="shell hero__grid">
            <div className="hero__copy">
              <p className="kicker">An Android marketplace, considered</p>
              <h1 id="hero-title">
                A quieter
                <br />
                shelf for
                <br />
                Android.
              </h1>
              <p className="hero__lede">
                Elvett gathers apps and games without the noise. Clear listings, releases you can trace, and a download
                that starts with one tap.
              </p>
              <div className="hero__actions">
                <a className="button button--primary" href={release.apkUrl} download={release.apkName}>
                  <DownloadIcon />
                  <span>Download Elvett for Android</span>
                </a>
                <a className="text-link" href={release.htmlUrl} target="_blank" rel="noreferrer">
                  Release notes on GitHub
                  <ArrowUpRight />
                </a>
              </div>
              <p className="hero__meta">
                <span>Version {release.version} preview</span>
                <span>{formatFileSize(release.size)}</span>
                <span>Android 8.0 and newer</span>
              </p>
            </div>

            <ReleasePlate release={release} />
          </div>
        </section>

        <section className="manifesto" id="app" aria-labelledby="manifesto-title">
          <div className="shell manifesto__grid">
            <div className="manifesto__rail">
              <Mark className="manifesto__mark" />
              <h2 id="manifesto-title">The shelf, reconsidered.</h2>
              <p>An app store should help you find something good, then get out of the way.</p>
            </div>

            <div className="manifesto__body">
              <p className="manifesto__lead">
                Most app stores feel like a busy high street. Elvett is closer to a well-kept library: every listing has
                a maker, a history, and a release you can check.
              </p>
              <p>
                The Android app is deliberately calm. Games and apps sit side by side, search opens without three
                screens of promotion, and each download shows where the file came from before it touches your phone.
              </p>

              <div className="principles">
                <article>
                  <h3>Made to be read</h3>
                  <p>
                    Every listing leads with what the app does, who made it, and what changed in the latest release. No
                    carousel of things you did not ask for.
                  </p>
                </article>
                <article>
                  <h3>Downloads you can trust</h3>
                  <p>
                    Files come from GitHub Releases. Elvett shows the release, checks the APK, and verifies its SHA-256
                    checksum before the installer opens.
                  </p>
                </article>
                <article>
                  <h3>Recommendations that stay quiet</h3>
                  <p>
                    Search, public developer pages and honest reviews do the work. There are no pop-ups between you and
                    the thing you came to find.
                  </p>
                </article>
              </div>

              <figure className="pullquote">
                <blockquote>Fewer interruptions between you and the thing you came to find.</blockquote>
              </figure>
            </div>
          </div>
        </section>

        <section className="model" id="publishing" aria-labelledby="model-title">
          <div className="shell">
            <div className="model__head">
              <p className="kicker kicker--light">The release model</p>
              <h2 id="model-title">
                From a GitHub release
                <br />
                to the shelf.
              </h2>
              <p>
                Elvett does not ask developers to upload a file into a void. A public release is the source of truth, and
                every listing traces back to it.
              </p>
            </div>

            <ol className="steps">
              <li>
                <span className="steps__num">01</span>
                <div>
                  <h3>Open a developer account</h3>
                  <p>Use the same Elvett account as the app, then add your studio details and GitHub username below.</p>
                </div>
              </li>
              <li>
                <span className="steps__num">02</span>
                <div>
                  <h3>Submit a release link</h3>
                  <p>Open the web developer studio and paste a GitHub Release URL. There is no manual APK upload into a private bucket.</p>
                </div>
              </li>
              <li>
                <span className="steps__num">03</span>
                <div>
                  <h3>Elvett inspects the build</h3>
                  <p>Ownership, the release asset, package metadata, SDK level, ABIs and checksum are checked before anything goes live.</p>
                </div>
              </li>
              <li>
                <span className="steps__num">04</span>
                <div>
                  <h3>The listing publishes</h3>
                  <p>Passing builds appear on the shelf. Later releases update the same listing, with their own notes and history.</p>
                </div>
              </li>
            </ol>

            <div className="model__note">
              <Mark className="model__note-mark" />
              <p>
                <strong>Where this preview stands.</strong> Developer accounts and the web developer studio are live.
                Sign in to publish GitHub releases, manage listings and answer reviews. Publishing from inside the
                Android app arrives in a later build.
              </p>
            </div>
          </div>
        </section>

        <DeveloperAccess />
      </main>

      <footer className="footer">
        <div className="shell footer__grid">
          <div>
            <a className="brand" href="#top" aria-label="Elvett home">
              <Mark className="brand__mark" />
              <span>elvett</span>
            </a>
            <p>Preview software, made carefully. Elvett is in active development.</p>
          </div>
          <div className="footer__links">
            <a href={release.apkUrl} download={release.apkName}>Download APK</a>
            <a href="#developers">Developer access</a>
            <a href={GITHUB_REPO_URL} target="_blank" rel="noreferrer">GitHub</a>
          </div>
          <div className="footer__legal">
            <span>© 2026 Elvett. Android is a trademark of Google LLC.</span>
            <span>Built on GitHub Releases and Supabase.</span>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default App;
