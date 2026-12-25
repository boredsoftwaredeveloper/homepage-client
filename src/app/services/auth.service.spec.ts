import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { AuthService } from './auth.service';
import { environment } from '../../environments/environment';

function jwt(claims: object): string {
  const encode = (value: object) => btoa(JSON.stringify(value)).replace(/=+$/, '');
  return `${encode({ alg: 'ES256' })}.${encode(claims)}.signature`;
}

describe('AuthService', () => {
  const gateway = environment.apiGatewayUrl;
  const ownerToken = jwt({ sub: 'u-1', email: 'owner@example.com', roles: ['OWNER', 'USER'] });
  let auth: AuthService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    auth = TestBed.inject(AuthService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('starts signed out', () => {
    expect(auth.isLoggedIn()).toBeFalse();
    expect(auth.email()).toBeNull();
    expect(auth.isOwner()).toBeFalse();
  });

  it('learns the user from the ID token at /session', async () => {
    const loading = auth.loadSession();
    const req = http.expectOne(`${gateway}/session`);
    expect(req.request.responseType).toBe('text');
    req.flush(ownerToken);
    await loading;

    expect(auth.isLoggedIn()).toBeTrue();
    expect(auth.email()).toBe('owner@example.com');
    expect(auth.isOwner()).toBeTrue();
  });

  it('is not the owner without the OWNER role', async () => {
    const loading = auth.loadSession();
    http.expectOne(`${gateway}/session`).flush(jwt({ sub: 'u-2', email: 'reader@example.com', roles: ['USER'] }));
    await loading;

    expect(auth.isLoggedIn()).toBeTrue();
    expect(auth.isOwner()).toBeFalse();
  });

  it('is signed out, quietly, when the gateway answers 204 because nobody is signed in', async () => {
    const loading = auth.loadSession();
    http.expectOne(`${gateway}/session`).flush(null, { status: 204, statusText: 'No Content' });
    await loading;

    expect(auth.isLoggedIn()).toBeFalse();
  });

  it('is signed out when the gateway answers 401 or garbage', async () => {
    let loading = auth.loadSession();
    http.expectOne(`${gateway}/session`).flush('', { status: 401, statusText: 'Unauthorized' });
    await loading;
    expect(auth.isLoggedIn()).toBeFalse();

    loading = auth.loadSession();
    http.expectOne(`${gateway}/session`).flush('<html></html>');
    await loading;
    expect(auth.isLoggedIn()).toBeFalse();
  });

  it('forgets the user when a call reports the session ended', async () => {
    const loading = auth.loadSession();
    http.expectOne(`${gateway}/session`).flush(ownerToken);
    await loading;

    auth.sessionEnded();

    expect(auth.isLoggedIn()).toBeFalse();
  });

  it('logs out with a top-level form post carrying the CSRF token', async () => {
    const submit = spyOn(HTMLFormElement.prototype, 'submit').and.stub();

    const loggingOut = auth.logout();
    http.expectOne(`${gateway}/csrf`).flush({ headerName: 'X-XSRF-TOKEN', parameterName: '_csrf', token: 'tok-9' });
    await loggingOut;

    expect(submit).toHaveBeenCalled();
    const form = document.body.querySelector<HTMLFormElement>(`form[action="${gateway}/logout"]`);
    expect(form?.method).toBe('post');
    expect(form?.querySelector<HTMLInputElement>('input[name="_csrf"]')?.value).toBe('tok-9');
    form?.remove();
  });

  it('never stores tokens or the user in the browser', async () => {
    const before = localStorage.length + sessionStorage.length;
    const loading = auth.loadSession();
    http.expectOne(`${gateway}/session`).flush(ownerToken);
    await loading;

    expect(localStorage.length + sessionStorage.length).toBe(before);
    expect(localStorage.getItem('access_token')).toBeNull();
  });
});
