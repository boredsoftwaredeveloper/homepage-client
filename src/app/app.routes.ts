import { Routes, UrlMatcher, UrlSegment } from '@angular/router';

/**
 * One route for `/`, `/login`, `/register`, `/forgot-password` and `/reset-password`: the homepage, with the account
 * popup open on all but the first. A single route means the page behind the popup is not rebuilt when the user moves
 * between them.
 */
const POPUP_PATHS = ['login', 'register', 'forgot-password', 'reset-password'];

export const homeMatcher: UrlMatcher = (segments: UrlSegment[]) => {
  if (segments.length === 0) {
    return { consumed: [] };
  }
  if (segments.length === 1 && POPUP_PATHS.includes(segments[0].path)) {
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
    children: [
      {
        // Opens as a popup over the Applications page, which stays behind it.
        path: 'hisab-barabar',
        loadComponent: () =>
          import('./pages/expenses/expenses-page.component').then((m) => m.ExpensesPageComponent),
      },
    ],
  },
  {
    path: '**',
    redirectTo: '',
  },
];
