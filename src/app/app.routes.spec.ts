import { UrlSegment } from '@angular/router';
import { homeMatcher, routes } from './app.routes';

describe('routes', () => {
  it('opens Hisab Barabar as a child of the Applications page, so it is a popup over that page', () => {
    const apps = routes.find((route) => route.path === 'apps');

    expect(apps?.children?.map((child) => child.path)).toEqual(['hisab-barabar']);
    expect(routes.some((route) => route.path === 'apps/hisab-barabar')).toBeFalse();
  });
});

describe('homeMatcher', () => {
  const match = (...paths: string[]) => homeMatcher(paths.map((path) => new UrlSegment(path, {})), null as never, null as never);

  it('matches the homepage with no popup', () => {
    expect(match()?.posParams).toBeUndefined();
  });

  it('matches the account popups as the homepage with the popup', () => {
    for (const path of ['login', 'register', 'forgot-password', 'reset-password']) {
      expect(match(path)?.posParams?.['dialog'].path).toBe(path);
    }
  });

  it('leaves every other path to the other routes', () => {
    expect(match('verify-email')).toBeNull();
    expect(match('login', 'extra')).toBeNull();
    expect(match('Login')).toBeNull();
  });
});
