import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { authInterceptor } from './auth.interceptor';
import { HostContext } from './host-context';

describe('authInterceptor', () => {
  let http: HttpClient;
  let backend: HttpTestingController;
  let ctx: HostContext;

  beforeEach(() => {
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
});
