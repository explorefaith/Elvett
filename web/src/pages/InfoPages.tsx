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
        developer under that developer&apos;s own terms and licence. Third-party apps can contain harmful code and
        request sensitive permissions; read our <Link to="/safety">Safety Policy</Link> before installing.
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

export function SafetyPolicyPage() {
  return (
    <InfoShell
      eyebrow="Safety Policy"
      title="Safety Policy"
      lede="MeowPack lists third-party Android apps. Even with checksum and release checks, no marketplace can promise that an app is completely safe — please protect your device and your data."
    >
      <h2>Third-party software warning</h2>
      <p>
        Every app and game on MeowPack is built and published by an independent developer, not by MeowPack. Although
        listings are tied to public GitHub releases and downloads are checked against their SHA-256 checksum, that only
        confirms the file matches the published release. It does not prove that the app is free of malware, viruses,
        spyware, adware, unwanted trackers, phishing code or other harmful behaviour. An app can also be safe today and
        become risky after an update, or its release account can be compromised.
      </p>
      <p>
        You install third-party apps at your own risk. MeowPack is not responsible for any damage, data loss, account
        compromise, device malfunction or financial loss caused by an app you choose to install.
      </p>

      <h2>Never grant sensitive permissions blindly</h2>
      <p>
        Android permissions can give an app deep access to your phone and your personal life. Do not approve a
        permission request just to get past a screen — read it first, and deny anything that does not clearly match the
        app&apos;s purpose.
      </p>
      <ul>
        <li>
          <strong>SMS, call logs and phone:</strong> a game, wallpaper, calculator or document app has no reason to read
          your messages or calls. This is one of the most common ways OTPs and bank alerts are stolen.
        </li>
        <li>
          <strong>Contacts and calendar:</strong> deny access unless you truly need contact sync; malware often harvests
          and uploads contact lists.
        </li>
        <li>
          <strong>Microphone and camera:</strong> only allow while you are actually using the feature, and look for the
          green or amber indicator when they are active.
        </li>
        <li>
          <strong>Location:</strong> refuse &ldquo;Allow all the time&rdquo; unless the app is a map, ride, weather or
          safety service that genuinely needs it. Prefer &ldquo;Only this time&rdquo;.
        </li>
        <li>
          <strong>Accessibility services:</strong> this permission can read your screen, tap buttons and control other
          apps. Never enable it for an app you do not fully trust.
        </li>
        <li>
          <strong>Notification access:</strong> it can read notification contents, including OTPs and messages. Deny it
          unless the app is a trusted tool you understand.
        </li>
        <li>
          <strong>Device administrator:</strong> this can lock, wipe or prevent uninstalling an app. Almost no ordinary
          app needs it.
        </li>
        <li>
          <strong>Display over other apps (screen overlays):</strong> overlays can fake login screens or steal taps. Deny
          unless clearly required.
        </li>
        <li>
          <strong>Install unknown apps and usage access:</strong> these let an app install other apps or monitor what you
          use. Keep them off for untrusted apps.
        </li>
        <li>
          <strong>Files, photos, videos and media:</strong> the system photo picker should be enough for choosing one
          image. Be cautious with full storage access.
        </li>
      </ul>
      <p>
        If an app refuses to work without a permission it clearly does not need, do not grant it — uninstall the app and
        look for an alternative. You can review and revoke permissions later in Android Settings → Apps → app →
        Permissions.
      </p>

      <h2>Do not share personal data with unfamiliar apps</h2>
      <ul>
        <li>
          Never type your passwords, OTP codes, PINs, card or bank details, national ID numbers or private messages into
          an app you do not trust.
        </li>
        <li>
          Do not upload personal photos, documents, chats, contact lists or account credentials unless you understand and
          trust how the app uses them.
        </li>
        <li>
          Be careful with login screens that ask for social, email or bank credentials; use official apps or websites for
          sensitive accounts.
        </li>
        <li>
          Use unique passwords and two-factor authentication for important accounts. If you reused a password in a
          third-party app, change it immediately.
        </li>
        <li>
          MeowPack never asks for your banking details, OTPs or device passwords. Anyone claiming to be MeowPack support
          and asking for them is a scam.
        </li>
      </ul>

      <h2>Check before you install</h2>
      <ol>
        <li>
          Check the developer name, GitHub repository and release history. Prefer apps with a clear source and recent,
          honest updates.
        </li>
        <li>Compare the package name, version, size and SHA-256 checksum shown on the listing.</li>
        <li>Read the permission list and the app&apos;s privacy policy; avoid apps with no explanation for sensitive access.</li>
        <li>
          Look for a suspiciously small or vague description, copied branding, fake reviews or a brand-new account with a
          &ldquo;too good to be true&rdquo; app.
        </li>
        <li>Keep Google Play Protect and your system security updates on, and run a scan if anything feels wrong.</li>
        <li>Avoid modified, cracked, patched or &ldquo;free premium&rdquo; APKs shared outside official channels.</li>
      </ol>

      <h2>About MeowPack checks and auto-update</h2>
      <p>
        MeowPack verifies release links, APK metadata and SHA-256 checksums, and may show automated security reports.
        These checks reduce risk but cannot detect every threat, especially a malicious update from an otherwise trusted
        developer. Automatic updates download only from the listed release link and are verified before Android&apos;s
        installer opens; even so, review the apps you keep and turn auto-update off in Profile if you prefer to approve
        each update yourself. Installation still requires your confirmation in Android&apos;s system installer.
      </p>

      <h2>If you suspect an app is unsafe</h2>
      <ol>
        <li>
          Disconnect from the internet if you see strange pop-ups, excessive battery drain, unknown charges or apps you
          did not install.
        </li>
        <li>Uninstall the app and revoke any permissions, accessibility access or notification access you granted it.</li>
        <li>Run a device scan with Google Play Protect or another trusted security app.</li>
        <li>
          Change passwords for accounts you used while the app was installed, enable two-factor authentication, and
          contact your bank if you entered payment details.
        </li>
        <li>Check for unknown devices or sessions in your important accounts and back up your data.</li>
      </ol>

      <h2>Children and vulnerable users</h2>
      <p>
        Supervise installs for children and anyone who needs help managing their device. Use Android Family Link or
        similar controls, keep &ldquo;install unknown apps&rdquo; off for untrusted sources, and review new apps together.
      </p>

      <h2>Reporting unsafe apps</h2>
      <p>
        If an app looks malicious, deceptive, abusive or broken, report it using the report option on its listing or open
        an issue on the <a href={GITHUB_REPO_URL} target="_blank" rel="noreferrer">MeowPack GitHub repository</a>.
        MeowPack may hide, restrict or remove listings that fail verification or violate our policies, but we cannot
        guarantee that every report will be reviewed before you download an app.
      </p>

      <h2>No guarantee and limitation of liability</h2>
      <p>
        MeowPack and its verification tools are provided &ldquo;as is&rdquo;. This Safety Policy is practical guidance,
        not legal, security or antivirus advice, and it does not replace your own judgement or the security controls on
        your device. To the fullest extent permitted by law, MeowPack is not liable for loss or damage arising from
        third-party apps, downloads, websites or permissions you approve. See also our{' '}
        <Link to="/terms">Terms of Service</Link> and <Link to="/privacy">Privacy Policy</Link>.
      </p>
    </InfoShell>
  );
}
