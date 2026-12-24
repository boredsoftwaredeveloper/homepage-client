import { UrlSegment } from '@angular/router';
import { homeMatcher } from './app.routes';

describe('homeMatcher', () => {
  const match = (...paths: string[]) => homeMatcher(paths.map((path) => new UrlSegment(path, {})), null as never, null as never);

  it('matches the homepage with no popup', () => {
    expect(match()?.posParams).toBeUndefined();
  });

  it('matches /login and /register as the homepage with the popup', () => {
    expect(match('login')?.posParams?.['dialog'].path).toBe('login');
    expect(match('register')?.posParams?.['dialog'].path).toBe('register');
  });

  it('leaves every other path to the other routes', () => {
    expect(match('verify-email')).toBeNull();
    expect(match('login', 'extra')).toBeNull();
    expect(match('Login')).toBeNull();
  });
});
