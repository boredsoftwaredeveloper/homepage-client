import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, catchError, shareReplay, switchMap, throwError } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  CsrfToken,
  ForgotPasswordRequest,
  RegisterRequest,
  ResendVerificationRequest,
  ResetPasswordRequest,
  VerifyEmailRequest,
} from '../models/account.model';

/**
 * Client for the auth-service account API (sign-up, email verification and password reset).
 *
 * State-changing calls need the CSRF token: it is fetched once from `GET /api/csrf` (the matching HttpOnly cookie is
 * set by the browser) and sent back in the header the server names. The token is kept in memory only. If a call is
 * rejected (403, or status 0 when the server answers with a cross-origin redirect), the token is fetched again and
 * the call is retried once.
 */
@Injectable({ providedIn: 'root' })
export class AccountApiService {
  private readonly baseUrl = `${environment.authUrl}/api`;
  private csrfToken$?: Observable<CsrfToken>;

  constructor(private readonly http: HttpClient) {}

  /** The CSRF token, fetched on first use and shared afterwards. */
  csrf(): Observable<CsrfToken> {
    if (!this.csrfToken$) {
      this.csrfToken$ = this.http
        .get<CsrfToken>(`${this.baseUrl}/csrf`, { withCredentials: true })
        .pipe(shareReplay(1));
    }
    return this.csrfToken$;
  }

  /** Always asks the server for a new token (used after a rejected call). */
  refreshCsrf(): Observable<CsrfToken> {
    this.csrfToken$ = undefined;
    return this.csrf();
  }

  /** Creates an account; the answer is always the same whether or not the address was already registered. */
  register(email: string, password: string): Observable<void> {
    const body: RegisterRequest = { email, password };
    return this.post('/register', body);
  }

  /** Confirms an address with the one-time token from the email link. */
  verifyEmail(token: string): Observable<void> {
    const body: VerifyEmailRequest = { token };
    return this.post('/verify-email', body);
  }

  /** Mails a fresh link to an unverified address; silent for unknown or verified ones. */
  resendVerification(email: string): Observable<void> {
    const body: ResendVerificationRequest = { email };
    return this.post('/verify-email/resend', body);
  }

  /** Mails a one-time reset link to an account; the answer is the same for every address. */
  forgotPassword(email: string): Observable<void> {
    const body: ForgotPasswordRequest = { email };
    return this.post('/forgot-password', body);
  }

  /** Sets a new password with the token from the reset link. */
  resetPassword(token: string, password: string): Observable<void> {
    const body: ResetPasswordRequest = { token, password };
    return this.post('/reset-password', body);
  }

  private post(path: string, body: object, retry = true): Observable<void> {
    return this.csrf().pipe(
      switchMap((csrf) =>
        this.http.post<void>(`${this.baseUrl}${path}`, body, {
          withCredentials: true,
          headers: { [csrf.headerName]: csrf.token },
        }),
      ),
      catchError((error) => {
        const csrfRejected = error?.status === 403 || error?.status === 0;
        if (retry && csrfRejected) {
          return this.refreshCsrf().pipe(switchMap(() => this.post(path, body, false)));
        }
        return throwError(() => error);
      }),
    );
  }
}
