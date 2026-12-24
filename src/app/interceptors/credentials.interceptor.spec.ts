import { TestBed } from '@angular/core/testing';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { credentialsInterceptor } from './credentials.interceptor';
import { AuthService } from '../services/auth.service';
import { environment } from '../../environments/environment';

describe('credentialsInterceptor', () => {
  const gateway = environment.apiGatewayUrl;
  const csrf = { headerName: 'X-XSRF-TOKEN', parameterName: '_csrf', token: 'tok-1' };
  let client: HttpClient;
  let http: HttpTestingController;
  let auth: AuthService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withInterceptors([credentialsInterceptor])), provideHttpClientTesting()],
    });
    client = TestBed.inject(HttpClient);
    http = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthService);
  });

  afterEach(() => http.verify());

  it('sends the session cookie on reads, with no token and no CSRF header', () => {
    client.get(`${gateway}/api/v1/profiles/1`).subscribe();

    const req = http.expectOne(`${gateway}/api/v1/profiles/1`);
    expect(req.request.withCredentials).toBeTrue();
    expect(req.request.headers.has('Authorization')).toBeFalse();
    expect(req.request.headers.has('X-XSRF-TOKEN')).toBeFalse();
    req.flush({});
  });

  it('leaves other hosts alone', () => {
    client.post('https://other.example/api', {}).subscribe();

    const req = http.expectOne('https://other.example/api');
    expect(req.request.withCredentials).toBeFalse();
    expect(req.request.headers.has('X-XSRF-TOKEN')).toBeFalse();
    req.flush({});
  });

  it('adds the CSRF token to writes, fetching it once', () => {
    client.put(`${gateway}/api/v1/profiles/1`, {}).subscribe();
    client.delete(`${gateway}/api/v1/experiences/2`).subscribe();

    http.expectOne(`${gateway}/csrf`).flush(csrf);
    const put = http.expectOne(`${gateway}/api/v1/profiles/1`);
    const del = http.expectOne(`${gateway}/api/v1/experiences/2`);
    expect(put.request.headers.get('X-XSRF-TOKEN')).toBe('tok-1');
    expect(del.request.headers.get('X-XSRF-TOKEN')).toBe('tok-1');
    expect(put.request.withCredentials).toBeTrue();
    put.flush({});
    del.flush({});
  });

  it('fetches a new CSRF token and retries once when a write is rejected with 403', () => {
    client.post(`${gateway}/api/v1/feed`, {}).subscribe();
    http.expectOne(`${gateway}/csrf`).flush(csrf);
    http.expectOne(`${gateway}/api/v1/feed`).flush('', { status: 403, statusText: 'Forbidden' });

    http.expectOne(`${gateway}/csrf`).flush({ ...csrf, token: 'tok-2' });
    const retry = http.expectOne(`${gateway}/api/v1/feed`);
    expect(retry.request.headers.get('X-XSRF-TOKEN')).toBe('tok-2');
    retry.flush({});
  });

  it('gives up after the single retry', () => {
    let failure: number | undefined;
    client.post(`${gateway}/api/v1/feed`, {}).subscribe({ error: (e) => (failure = e.status) });
    http.expectOne(`${gateway}/csrf`).flush(csrf);
    http.expectOne(`${gateway}/api/v1/feed`).flush('', { status: 403, statusText: 'Forbidden' });
    http.expectOne(`${gateway}/csrf`).flush(csrf);
    http.expectOne(`${gateway}/api/v1/feed`).flush('', { status: 403, statusText: 'Forbidden' });

    expect(failure).toBe(403);
  });

  it('treats a 401 from the gateway as the end of the session', async () => {
    const loading = auth.loadSession();
    http.expectOne(`${gateway}/session`).flush(
      `${btoa('{}')}.${btoa(JSON.stringify({ sub: 'u', email: 'a@b.co', roles: [] }))}.s`,
    );
    await loading;
    expect(auth.isLoggedIn()).toBeTrue();

    client.get(`${gateway}/api/v1/profiles/1`).subscribe({ error: () => undefined });
    http.expectOne(`${gateway}/api/v1/profiles/1`).flush('', { status: 401, statusText: 'Unauthorized' });

    expect(auth.isLoggedIn()).toBeFalse();
  });

  it('does not log out the page when /session itself says 401', () => {
    client.get(`${gateway}/session`, { responseType: 'text' }).subscribe({ error: () => undefined });
    http.expectOne(`${gateway}/session`).flush('', { status: 401, statusText: 'Unauthorized' });

    expect(auth.isLoggedIn()).toBeFalse();
  });
});
