import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, switchMap, tap, throwError } from 'rxjs';
import { environment } from '../../environments/environment';
import { AuthService } from '../services/auth.service';
import { GatewayCsrfService } from '../services/gateway-csrf.service';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Calls to the gateway carry the session cookie (`withCredentials`); that cookie is the only credential, the page
 * never attaches a token. Unsafe methods also send the CSRF token in the header the server names, once re-fetched if
 * the server rejects it. A 401 on any gateway call means the session ended.
 */
export const credentialsInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith(environment.apiGatewayUrl)) {
    return next(req);
  }
  const auth = inject(AuthService);
  const csrf = inject(GatewayCsrfService);
  const withCookie = req.clone({ withCredentials: true });

  const sessionAware = (request: typeof withCookie) =>
    next(request).pipe(
      tap({
        error: (error: unknown) => {
          if (error instanceof HttpErrorResponse && error.status === 401 && !req.url.endsWith('/session')) {
            auth.sessionEnded();
          }
        },
      }),
    );

  if (SAFE_METHODS.has(req.method.toUpperCase())) {
    return sessionAware(withCookie);
  }

  const withToken = (token: { headerName: string; token: string }) =>
    sessionAware(withCookie.clone({ setHeaders: { [token.headerName]: token.token } }));

  return csrf.token().pipe(
    switchMap(withToken),
    catchError((error: unknown) => {
      if (error instanceof HttpErrorResponse && error.status === 403) {
        return csrf.refresh().pipe(switchMap(withToken));
      }
      return throwError(() => error);
    }),
  );
};
