import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { AccountApiService } from './account-api.service';
import { environment } from '../../environments/environment';

describe('AccountApiService', () => {
  const api = `${environment.authUrl}/api`;
  const csrf = { headerName: 'X-XSRF-TOKEN', parameterName: '_csrf', token: 'tok-1' };
  let service: AccountApiService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(AccountApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('fetches the CSRF token once with credentials and shares it', () => {
    service.csrf().subscribe();
    service.csrf().subscribe();

    const req = http.expectOne(`${api}/csrf`);
    expect(req.request.withCredentials).toBeTrue();
    req.flush(csrf);
  });

  it('registers with the token in the header the server named', () => {
    service.register('a@b.co', 'a-long-enough-password').subscribe();

    http.expectOne(`${api}/csrf`).flush(csrf);
    const req = http.expectOne(`${api}/register`);
    expect(req.request.method).toBe('POST');
    expect(req.request.withCredentials).toBeTrue();
    expect(req.request.headers.get('X-XSRF-TOKEN')).toBe('tok-1');
    expect(req.request.body).toEqual({ email: 'a@b.co', password: 'a-long-enough-password' });
    req.flush(null, { status: 202, statusText: 'Accepted' });
  });

  it('posts verify-email and resend to their endpoints', () => {
    service.verifyEmail('raw').subscribe();
    http.expectOne(`${api}/csrf`).flush(csrf);
    const verify = http.expectOne(`${api}/verify-email`);
    expect(verify.request.body).toEqual({ token: 'raw' });
    verify.flush(null, { status: 204, statusText: 'No Content' });

    service.resendVerification('a@b.co').subscribe();
    const resend = http.expectOne(`${api}/verify-email/resend`);
    expect(resend.request.body).toEqual({ email: 'a@b.co' });
    resend.flush(null, { status: 202, statusText: 'Accepted' });
  });

  it('posts forgot-password and reset-password to their endpoints', () => {
    service.forgotPassword('a@b.co').subscribe();
    http.expectOne(`${api}/csrf`).flush(csrf);
    const forgot = http.expectOne(`${api}/forgot-password`);
    expect(forgot.request.method).toBe('POST');
    expect(forgot.request.body).toEqual({ email: 'a@b.co' });
    forgot.flush(null, { status: 202, statusText: 'Accepted' });

    service.resetPassword('raw-token', 'a-long-enough-password').subscribe();
    const reset = http.expectOne(`${api}/reset-password`);
    expect(reset.request.headers.get('X-XSRF-TOKEN')).toBe('tok-1');
    expect(reset.request.body).toEqual({ token: 'raw-token', password: 'a-long-enough-password' });
    reset.flush(null, { status: 204, statusText: 'No Content' });
  });

  it('refreshes the token and retries once when the call is rejected with 403', () => {
    let done = false;
    service.register('a@b.co', 'a-long-enough-password').subscribe(() => (done = true));

    http.expectOne(`${api}/csrf`).flush(csrf);
    http.expectOne(`${api}/register`).flush(null, { status: 403, statusText: 'Forbidden' });
    http.expectOne(`${api}/csrf`).flush({ ...csrf, token: 'tok-2' });
    const retry = http.expectOne(`${api}/register`);
    expect(retry.request.headers.get('X-XSRF-TOKEN')).toBe('tok-2');
    retry.flush(null, { status: 202, statusText: 'Accepted' });

    expect(done).toBeTrue();
  });

  it('gives up after one retry and surfaces the error', () => {
    let status = 0;
    service.register('a@b.co', 'a-long-enough-password').subscribe({ error: (e) => (status = e.status) });

    http.expectOne(`${api}/csrf`).flush(csrf);
    http.expectOne(`${api}/register`).flush(null, { status: 403, statusText: 'Forbidden' });
    http.expectOne(`${api}/csrf`).flush(csrf);
    http.expectOne(`${api}/register`).flush(null, { status: 403, statusText: 'Forbidden' });

    expect(status).toBe(403);
  });

  it('does not retry validation errors', () => {
    let status = 0;
    service.register('a@b.co', 'short').subscribe({ error: (e) => (status = e.status) });

    http.expectOne(`${api}/csrf`).flush(csrf);
    http.expectOne(`${api}/register`).flush({ message: 'bad' }, { status: 400, statusText: 'Bad Request' });

    expect(status).toBe(400);
  });
});
