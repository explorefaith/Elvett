import type { ReactNode } from 'react';
import { Link } from '../lib/router';
import { GITHUB_REPO_URL } from '../lib/release';
import { ChevronRight } from '../components/site/Icons';

function InfoShell({ eyebrow, title, lede, children }: { eyebrow: string; title: string; lede: string; children: ReactNode }) {
  return (
    <div className="as-site as-info-page">
      <div className="as-shell as-info-page__inner">
        <Link to="/" className="as-back-link">
          MeowPack
          <ChevronRight size={13} />
          {eyebrow}
        </Link>
        <h1>{title}</h1>
        <p className="as-info-page__lede">{lede}</p>
        <div className="as-prose">{children}</div>
      </div>
    </div>
  );
}

export function DocsPage() {
  return (
    <InfoShell
      eyebrow="Documentation"
      title="Developer documentation"
      lede="Everything you need to publish and maintain Android apps and games on MeowPack."
    >
      <h2>Getting started</h2>
      <p>
        MeowPack uses one account across the Android app and the web developer studio. Create an account or sign in at{' '}
        <Link to="/portal/signin">Developer Sign In</Link>, then add your studio details and GitHub username in the{' '}
        <Link to="/portal">Developer Studio</Link>.
      </p>

      <h2>Publishing an Android app</h2>
      <ol>
        <li>Create a public GitHub repository and publish your APK as a GitHub Release asset.</li>
        <li>Open the Developer Studio and paste the public GitHub Release link.</li>
        <li>
          MeowPack checks repository ownership, the release asset, package metadata, SDK level, supported ABIs and the
          APK checksum before the listing is published.
        </li>
        <li>Once verified, the listing appears in the catalogue. Later releases update the same listing with their own notes and history.</li>
      </ol>

      <h2>Web-to-APK Studio</h2>
      <p>
        The <Link to="/portal/web-to-apk">ZIP to APK Builder</Link> turns an HTML/CSS/JavaScript project into an Android
        app. Upload a ZIP, configure the app name, package and icon, then let the isolated Android build worker assemble
        and sign the APK. When the build finishes you can download the APK or publish it through the normal listing flow.
      </p>
      <p>
        Projects are built in an isolated worker. Nothing uploaded is executed on the website, and build duration depends
        on the project and the Gradle build.
      </p>

      <h2>Managing listings</h2>
      <ul>
        <li>Manage listings, icons, descriptions and release details from the Developer Studio.</li>
        <li>Reply to reviews and track downloads for each application.</li>
        <li>Developer profiles are public; your email address stays private.</li>
      </ul>

      <h2>Verification</h2>
      <p>
        Every release is tied to a public GitHub release and its SHA-256 checksum is shown on the listing. The Android app
        verifies the checksum before opening the installer.
      </p>

      <h2>Source and support</h2>
      <p>
        MeowPack&apos;s documentation and issue tracker live on{' '}
        <a href={`${GITHUB_REPO_URL}#readme`} target="_blank" rel="noreferrer">GitHub</a>.
      </p>
    </InfoShell>
  );
}

export function PrivacyPage() {
  return (
    <InfoShell
      eyebrow="Privacy Policy"
      title="Privacy Policy"
      lede="A plain-language summary of what MeowPack stores and how the service works."
    >
      <h2>What we store</h2>
      <p>
        MeowPack uses Supabase for authentication and catalogue data. When you create an account, we store the profile
        details you provide, such as your name, email address and developer profile information. Your email address is
        not shown on public developer profiles.
      </p>

      <h2>Public catalogue data</h2>
      <p>
        Listings, releases, app metadata and checksums are tied to public GitHub repositories and GitHub Releases.
        Information shown on a listing comes from that public release and the developer&apos;s submitted details.
      </p>

      <h2>Downloads</h2>
      <p>
        APK files are served directly from GitHub Releases. Downloading an APK from MeowPack does not require an account.
      </p>

      <h2>Reviews and developer replies</h2>
      <p>
        Reviews and developer replies are stored with the catalogue so they can be shown on app listings. Some catalogue
        listings include clearly labelled seeded sample data for demonstration.
      </p>

      <h2>Contact</h2>
      <p>
        For privacy questions or removal requests, open an issue in the{' '}
        <a href={GITHUB_REPO_URL} target="_blank" rel="noreferrer">MeowPack GitHub repository</a>.
      </p>
    </InfoShell>
  );
}

export function TermsPage() {
  return (
    <InfoShell
      eyebrow="Terms of Service"
      title="Terms of Service"
      lede="The ground rules for using MeowPack and publishing applications on the shelf."
    >
      <h2>Using MeowPack</h2>
      <p>
        MeowPack is an Android application marketplace for discovering and downloading apps and games. Use the service
        lawfully and respect the developers and people who publish here.
      </p>

      <h2>Developer responsibilities</h2>
      <ul>
        <li>You must own or have the right to distribute every application you publish.</li>
        <li>Releases must be available from a public GitHub repository and match the metadata and checksum shown on the listing.</li>
        <li>Do not publish malware, deceptive software, or content that infringes the rights of others.</li>
        <li>You are responsible for your listing content, privacy policy and replies to reviews.</li>
      </ul>

      <h2>Catalogue content</h2>
      <p>
        Listings are derived from verified GitHub Releases. MeowPack may hide or remove listings that fail verification
        or violate these terms. Some catalogue entries include clearly labelled sample statistics and reviews for
        demonstration.
      </p>

      <h2>Downloads and third-party software</h2>
      <p>
        APKs are downloaded from GitHub Releases and installed by Android. Application software is provided by its
        developer under that developer&apos;s own terms and licence.
      </p>

      <h2>Changes</h2>
      <p>
        MeowPack is under active development. These terms and the service may change as the marketplace evolves.
      </p>

      <h2>Contact</h2>
      <p>
        Questions about these terms can be raised in the{' '}
        <a href={GITHUB_REPO_URL} target="_blank" rel="noreferrer">MeowPack GitHub repository</a>.
      </p>
    </InfoShell>
  );
}
