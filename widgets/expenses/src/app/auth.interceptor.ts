import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { from, switchMap, tap } from 'rxjs';
import { HostContext } from './host-context';

/** Attaches the host page's token to every API call, fetched fresh so refreshes are honoured. */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const ctx = inject(HostContext);
  return from(ctx.getToken()).pipe(
    switchMap((token) => next(token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req)),
    tap({
      error: (e) => {
        if (e instanceof HttpErrorResponse && e.status === 401) ctx.authError.next();
      },
    }),
  );
};
