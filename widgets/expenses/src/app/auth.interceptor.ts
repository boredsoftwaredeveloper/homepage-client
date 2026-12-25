import { HttpErrorResponse, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { from, switchMap, tap } from 'rxjs';
import { HostContext } from './host-context';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** The gateway's origin: the CSRF endpoint lives next to the API, e.g. https://api.example.com/csrf. */
function csrfUrl(apiBaseUrl: string): string {
  return new URL('/csrf', new URL(apiBaseUrl, document.baseURI)).toString();
}

interface Csrf {
  headerName: string;
  token: string;
}

let cachedCsrf: Promise<Csrf> | null = null;

function loadCsrf(apiBaseUrl: string): Promise<Csrf> {
  cachedCsrf ??= fetch(csrfUrl(apiBaseUrl), { credentials: 'include' })
    .then((r) => {
      if (!r.ok) throw new Error('Could not get a CSRF token');
      return r.json() as Promise<Csrf>;
    })
    .catch((e) => {
      cachedCsrf = null;
      throw e;
    });
  return cachedCsrf;
}

/** Cookie mode: the session cookie rides along; changing requests also carry the CSRF header the gateway hands out. */
async function withCookieSession(req: HttpRequest<unknown>, apiBaseUrl: string): Promise<HttpRequest<unknown>> {
  if (SAFE_METHODS.has(req.method)) return req.clone({ withCredentials: true });
  const csrf = await loadCsrf(apiBaseUrl);
  return req.clone({ withCredentials: true, setHeaders: { [csrf.headerName]: csrf.token } });
}

/**
 * Attaches the host page's credentials to every API call: a bearer token fetched fresh (so refreshes are honoured), or
 * the session cookie in cookie mode. Guest mode never reaches the network, so nothing is added.
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const ctx = inject(HostContext);
  const authenticated =
    ctx.mode() === 'cookie'
      ? from(withCookieSession(req, ctx.apiBaseUrl()))
      : from(ctx.getToken()).pipe(
          switchMap((token) => [token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req]),
        );
  return authenticated.pipe(
    switchMap((r) => next(r)),
    tap({
      error: (e) => {
        if (e instanceof HttpErrorResponse && e.status === 401) ctx.authError.next();
        // A stale CSRF token (the session was renewed): forget it so the next changing request fetches a new one.
        if (e instanceof HttpErrorResponse && e.status === 403) cachedCsrf = null;
      },
    }),
  );
};
