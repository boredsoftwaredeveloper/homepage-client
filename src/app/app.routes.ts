import { Routes, UrlMatcher, UrlSegment } from '@angular/router';

/**
 * One route for `/`, `/login` and `/register`: the homepage, with the sign-in / create-account popup open on the last
 * two. A single route means the page behind the popup is not rebuilt when the user switches between them.
 */
export const homeMatcher: UrlMatcher = (segments: UrlSegment[]) => {
  if (segments.length === 0) {
    return { consumed: [] };
  }
  if (segments.length === 1 && (segments[0].path === 'login' || segments[0].path === 'register')) {
    return { consumed: segments, posParams: { dialog: segments[0] } };
  }
  return null;
};

export const routes: Routes = [
  {
    matcher: homeMatcher,
    loadComponent: () =>
      import('./pages/homepage/homepage.component').then(
        (m) => m.HomepageComponent
      ),
  },
  {
    path: 'verify-email',
    loadComponent: () =>
      import('./pages/verify-email/verify-email.component').then((m) => m.VerifyEmailComponent),
  },
  {
    path: 'apps',
    loadComponent: () => import('./pages/apps/apps-page.component').then((m) => m.AppsPageComponent),
  },
  {
    path: 'apps/barabar',
    loadComponent: () =>
      import('./pages/expenses/expenses-page.component').then((m) => m.ExpensesPageComponent),
  },
  {
    path: '**',
    redirectTo: '',
  },
];
