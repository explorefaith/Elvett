import { useEffect, type ReactNode } from 'react';
import { AdminPage } from './admin/AdminPage';
import { DeveloperAccess } from './components/DeveloperAccess';
import { PortalPage } from './components/PortalPage';
import { SiteFooter } from './components/site/SiteFooter';
import { SiteHeader } from './components/site/SiteHeader';
import { AppDetailPage } from './pages/AppDetailPage';
import { CatalogPage } from './pages/CatalogPage';
import { HomePage } from './pages/HomePage';
import { NotFoundPage } from './pages/NotFoundPage';
import { DocsPage, PrivacyPage, SafetyPolicyPage, TermsPage } from './pages/InfoPages';
import { usePathname } from './lib/router';

function App() {
  const pathname = usePathname();
  const path = pathname.replace(/\/+$/, '') || '/';
  const isPortal =
    path === '/portal/signin' ||
    path === '/portal/signup' ||
    path === '/portal/web-to-apk' ||
    path === '/portal';
  const isAdmin = path === '/admin' || path.startsWith('/admin/');

  let page: ReactNode = null;
  let title = '';
  let notFound = false;

  if (!isPortal && !isAdmin) {
    title = 'MeowPack — a quieter place for Android';
    const appMatch = path.match(/^\/app\/(.+)$/);
    if (appMatch) {
      page = <AppDetailPage slug={decodeURIComponent(appMatch[1])} />;
      title = 'MeowPack';
    } else if (path === '/apps') {
      page = <CatalogPage type="app" />;
      title = 'Apps — MeowPack';
    } else if (path === '/games') {
      page = <CatalogPage type="game" />;
      title = 'Games — MeowPack';
    } else if (path === '/docs') {
      page = <DocsPage />;
      title = 'Documentation — MeowPack';
    } else if (path === '/privacy') {
      page = <PrivacyPage />;
      title = 'Privacy Policy — MeowPack';
    } else if (path === '/terms') {
      page = <TermsPage />;
      title = 'Terms of Service — MeowPack';
    } else if (path === '/safety') {
      page = <SafetyPolicyPage />;
      title = 'Safety Policy — MeowPack';
    } else if (path === '/') {
      page = <HomePage />;
    } else {
      notFound = true;
      title = '404 — Page not found · MeowPack';
    }
  }

  useDocumentTitle(title);

  // The admin panel brings its own shell (rail + top bar) and session gate.
  if (isAdmin) return <AdminPage />;

  // The 404 page takes over the whole viewport with its pixel meadow.
  if (notFound) return <NotFoundPage path={path} />;

  // Portal and studio keep their existing, fully functional screens.
  if (path === '/portal/signin') return <PortalPage mode="signin" />;
  if (path === '/portal/signup') return <PortalPage mode="signup" />;
  if (path === '/portal/web-to-apk') return <PortalPage variant="web-to-apk" />;
  if (path === '/portal') return <PortalPage />;

  return (
    <div className="as-app-shell" key={path}>
      <SiteHeader />
      <main key={path} className="as-page-enter">{page}</main>
      <SiteFooter />
    </div>
  );
}

function useDocumentTitle(title: string) {
  useEffect(() => {
    if (title && title !== 'MeowPack') document.title = title;
  }, [title]);
}

export { DeveloperAccess };
export default App;
