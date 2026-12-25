import { Injectable, computed, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { IdClaims } from '../models/auth.model';
import { decodeIdToken } from '../utils/id-token';
import { GatewayCsrfService } from './gateway-csrf.service';

/**
 * Who is signed in, as far as the page is concerned.
 *
 * Signing in and out are browser navigations, not API calls: the sign-in popup posts a native form to the auth
 * service, which sends the browser through the gateway and back, and logout posts one to the gateway. The gateway keeps
 * the tokens in a server-side session behind an HttpOnly cookie. The page never sees a password or an access/refresh
 * token: it only learns the signed-in user from the ID token at `GET /session`, for display. Nothing is stored in the
 * browser.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly user = signal<IdClaims | null>(null);
  private readonly checked = signal(false);

  /** True once the first `GET /session` has answered (signed in or not), so pages don't flash the signed-out view. */
  readonly sessionChecked = this.checked.asReadonly();

  readonly isLoggedIn = computed(() => this.user() !== null);
  readonly isOwner = computed(() => this.user()?.roles.includes('OWNER') ?? false);
  readonly email = computed(() => this.user()?.email ?? null);

  constructor(
    private readonly http: HttpClient,
    private readonly csrf: GatewayCsrfService,
  ) {}

  /** Asks the gateway whether a session exists; 204 (nobody signed in) or any failure means signed out. */
  async loadSession(): Promise<void> {
    try {
      const jwt = await firstValueFrom(
        this.http.get(`${environment.apiGatewayUrl}/session`, { responseType: 'text' }),
      );
      this.user.set(jwt ? decodeIdToken(jwt) : null);
    } catch {
      this.user.set(null);
    } finally {
      this.checked.set(true);
    }
  }

  /** The page forgets the user once a call comes back 401. */
  sessionEnded(): void {
    this.user.set(null);
  }

  /**
   * Ends the session. Logout has to be a real form post (a top-level navigation): the gateway answers with the
   * redirect to the auth service's end-session endpoint and back, which an XHR cannot follow across origins.
   */
  async logout(): Promise<void> {
    const csrf = await firstValueFrom(this.csrf.refresh());
    const form = document.createElement('form');
    form.method = 'post';
    form.action = `${environment.apiGatewayUrl}/logout`;
    const field = document.createElement('input');
    field.type = 'hidden';
    field.name = csrf.parameterName;
    field.value = csrf.token;
    form.appendChild(field);
    document.body.appendChild(form);
    form.submit();
  }
}
