import { Injectable, computed, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { IdClaims } from '../models/auth.model';
import { decodeIdToken } from '../utils/id-token';
import { BrowserNavigation } from './browser-navigation.service';
import { GatewayCsrfService } from './gateway-csrf.service';

/**
 * Who is signed in, as far as the page is concerned.
 *
 * Signing in and out are browser navigations handled by the gateway, which keeps the tokens in a server-side session
 * behind an HttpOnly cookie. The page never sees a password or an access/refresh token: it only learns the signed-in
 * user from the ID token at `GET /session`, for display. Nothing is stored in the browser.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly user = signal<IdClaims | null>(null);

  readonly isLoggedIn = computed(() => this.user() !== null);
  readonly isOwner = computed(() => this.user()?.roles.includes('OWNER') ?? false);
  readonly email = computed(() => this.user()?.email ?? null);

  constructor(
    private readonly http: HttpClient,
    private readonly csrf: GatewayCsrfService,
    private readonly navigation: BrowserNavigation,
  ) {}

  /** Asks the gateway whether a session exists; 401 (or any failure) means signed out. */
  async loadSession(): Promise<void> {
    try {
      const jwt = await firstValueFrom(
        this.http.get(`${environment.apiGatewayUrl}/session`, { responseType: 'text' }),
      );
      this.user.set(decodeIdToken(jwt));
    } catch {
      this.user.set(null);
    }
  }

  /** The browser leaves for the auth service and comes back signed in. */
  login(): void {
    this.navigation.assign(`${environment.apiGatewayUrl}/oauth2/authorization/bored`);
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
