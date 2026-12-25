import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { authInterceptor, forgetCsrf } from './auth.interceptor';
import { HostContext } from './host-context';

describe('authInterceptor', () => {
  let http: HttpClient;
  let backend: HttpTestingController;
  let ctx: HostContext;

  beforeEach(() => {
    forgetCsrf();
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection(), provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
    ctx = TestBed.inject(HostContext);
    ctx.apiBaseUrl.set('https://api.example.com/api/v1/expenses');
  });

  afterEach(() => vi.unstubAllGlobals());

  it('token mode: sends the bearer token from the host', async () => {
    ctx.staticToken.set('abc');
    http.get('https://api.example.com/api/v1/expenses/me').subscribe();
    await Promise.resolve();

    const req = backend.expectOne('https://api.example.com/api/v1/expenses/me');
    expect(req.request.headers.get('Authorization')).toBe('Bearer abc');
    expect(req.request.withCredentials).toBe(false);
  });

  it('cookie mode: reads send the session cookie and no token', async () => {
    ctx.mode.set('cookie');
    http.get('https://api.example.com/api/v1/expenses/groups').subscribe();
    await Promise.resolve();

    const req = backend.expectOne('https://api.example.com/api/v1/expenses/groups');
    expect(req.request.withCredentials).toBe(true);
    expect(req.request.headers.has('Authorization')).toBe(false);
    expect(req.request.headers.has('X-XSRF-TOKEN')).toBe(false);
  });

  it('cookie mode: changes carry the CSRF header from the gateway', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ headerName: 'X-XSRF-TOKEN', token: 'csrf-1' }) });
    vi.stubGlobal('fetch', fetchMock);
    ctx.mode.set('cookie');

    http.post('https://api.example.com/api/v1/expenses/groups', {}).subscribe();
    await vi.waitFor(() => backend.expectOne('https://api.example.com/api/v1/expenses/groups'));
    expect(fetchMock).toHaveBeenCalledWith('https://api.example.com/csrf', { credentials: 'include' });
  });

  it('tells the host when the API answers 401', async () => {
    ctx.mode.set('cookie');
    const seen = vi.fn();
    ctx.authError.subscribe(seen);
    http.get('https://api.example.com/api/v1/expenses/me').subscribe({ error: () => undefined });
    await Promise.resolve();

    backend.expectOne('https://api.example.com/api/v1/expenses/me').flush({}, { status: 401, statusText: 'Unauthorized' });
    expect(seen).toHaveBeenCalledOnce();
  });

  describe('the calculators', () => {
    const compute = 'https://api.example.com/api/v1/expenses/guest/compute';
    const csrf = (token: string) => ({ ok: true, json: async () => ({ headerName: 'X-XSRF-TOKEN', token }) });
    let fetchMock: ReturnType<typeof vi.fn>;

    beforeEach(() => {
      fetchMock = vi.fn().mockResolvedValueOnce(csrf('csrf-1')).mockResolvedValueOnce(csrf('csrf-2'));
      vi.stubGlobal('fetch', fetchMock);
    });

    it('guest mode: a POST carries the session cookie and the gateway’s CSRF header', async () => {
      ctx.mode.set('guest');

      http.post(compute, { selfRef: 'me', people: [], groups: [] }).subscribe();
      const req = await vi.waitFor(() => backend.expectOne(compute));

      expect(fetchMock).toHaveBeenCalledWith('https://api.example.com/csrf', { credentials: 'include' });
      expect(req.request.withCredentials).toBe(true);
      expect(req.request.headers.get('X-XSRF-TOKEN')).toBe('csrf-1');
      expect(req.request.headers.has('Authorization')).toBe(false);
    });

    it('guest mode: a read needs no CSRF header', async () => {
      ctx.mode.set('guest');

      http.get('https://api.example.com/api/v1/expenses/anything').subscribe();
      await Promise.resolve();

      const req = backend.expectOne('https://api.example.com/api/v1/expenses/anything');
      expect(req.request.withCredentials).toBe(true);
      expect(req.request.headers.has('X-XSRF-TOKEN')).toBe(false);
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('retries a POST once with a fresh CSRF token when the gateway answers 403', async () => {
      ctx.mode.set('guest');
      let answered = false;

      http.post(compute, {}).subscribe(() => (answered = true));
      (await vi.waitFor(() => backend.expectOne(compute))).flush('', { status: 403, statusText: 'Forbidden' });
      const retry = await vi.waitFor(() => backend.expectOne(compute));
      retry.flush({ groups: [], people: [], totals: [] });

      expect(retry.request.headers.get('X-XSRF-TOKEN')).toBe('csrf-2');
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(answered).toBe(true);
    });

    it('gives up after the single retry', async () => {
      ctx.mode.set('guest');
      let status: number | undefined;

      http.post(compute, {}).subscribe({ error: (e) => (status = e.status) });
      (await vi.waitFor(() => backend.expectOne(compute))).flush('', { status: 403, statusText: 'Forbidden' });
      (await vi.waitFor(() => backend.expectOne(compute))).flush('', { status: 403, statusText: 'Forbidden' });

      expect(status).toBe(403);
      backend.expectNone(compute);
    });

    it('never tells the host to sign in again because of a calculator', async () => {
      const seen = vi.fn();
      ctx.authError.subscribe(seen);
      ctx.mode.set('guest');
      http.post(compute, {}).subscribe({ error: () => undefined });
      (await vi.waitFor(() => backend.expectOne(compute))).flush({}, { status: 401, statusText: 'Unauthorized' });

      ctx.mode.set('cookie');
      http.post('https://api.example.com/api/v1/expenses/guest/split', {}).subscribe({ error: () => undefined });
      (await vi.waitFor(() => backend.expectOne('https://api.example.com/api/v1/expenses/guest/split'))).flush({}, { status: 401, statusText: 'Unauthorized' });

      expect(seen).not.toHaveBeenCalled();
    });

    it('token mode: sends no CSRF header and does not retry a 403', async () => {
      ctx.staticToken.set('abc');
      let status: number | undefined;

      http.post('https://api.example.com/api/v1/expenses/groups', {}).subscribe({ error: (e) => (status = e.status) });
      await Promise.resolve();
      const req = backend.expectOne('https://api.example.com/api/v1/expenses/groups');
      req.flush('', { status: 403, statusText: 'Forbidden' });

      expect(req.request.headers.has('X-XSRF-TOKEN')).toBe(false);
      expect(status).toBe(403);
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });
});
