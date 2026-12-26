import { HttpErrorResponse, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, from, switchMap, tap, throwError } from 'rxjs';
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

/** Forgets the cached token, so the next changing request fetches a new one. */
export function forgetCsrf(): void {
  cachedCsrf = null;
}

/** Cookie mode: the session cookie rides along; changing requests also carry the CSRF header the gateway hands out. */
async function withCookieSession(req: HttpRequest<unknown>, apiBaseUrl: string): Promise<HttpRequest<unknown>> {
  if (SAFE_METHODS.has(req.method)) return req.clone({ withCredentials: true });
  const csrf = await loadCsrf(apiBaseUrl);
  return req.clone({ withCredentials: true, setHeaders: { [csrf.headerName]: csrf.token } });
}

/** The two anonymous calculators. They answer without a session, so a 401 from them never means "sign in again". */
const CALCULATOR_URL = /\/guest\/(split|compute)(\?|$)/;

/**
 * Attaches the host page's credentials to every API call: a bearer token fetched fresh (so refreshes are honoured), or
 * the session cookie in cookie mode. A guest has no session, but the gateway still wants its CSRF token and cookie on
 * the calculators' POSTs, so guest mode sends them like cookie mode does. A changing request refused with 403 is retried
 * once with a new CSRF token (the old one went stale when the session was renewed).
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const ctx = inject(HostContext);
  const apiBaseUrl = ctx.apiBaseUrl();
  const withSession = ctx.mode() !== 'token';
  const guestCall = ctx.mode() === 'guest' || CALCULATOR_URL.test(req.url);

  const attempt = () => from(withCookieSession(req, apiBaseUrl)).pipe(switchMap((r) => next(r)));
  const authenticated = withSession
    ? attempt().pipe(
        catchError((e: unknown) => {
          if (e instanceof HttpErrorResponse && e.status === 403 && !SAFE_METHODS.has(req.method)) {
            forgetCsrf();
            return attempt();
          }
          return throwError(() => e);
        }),
      )
    : from(ctx.getToken()).pipe(
        switchMap((token) => next(token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req)),
      );
  return authenticated.pipe(
    tap({
      error: (e) => {
        if (e instanceof HttpErrorResponse && e.status === 401 && !guestCall) ctx.authError.next();
      },
    }),
  );
};
