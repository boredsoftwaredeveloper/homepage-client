import { Component, HostListener, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { environment } from '../../../environments/environment';
import { CsrfToken } from '../../models/account.model';
import { AccountApiService } from '../../services/account-api.service';
import { ResendVerificationComponent } from '../auth-shared/resend-verification.component';
import { SocialButtonsComponent } from '../auth-shared/social-buttons.component';

/** Why the auth server sent the browser back here, from its `?error=` redirect. */
export type LoginFailure = 'invalid' | 'unverified' | 'throttled' | 'sso';

/**
 * Sign-in page. The form is a real HTML form posted straight to the auth server (`POST /login`), not an HTTP call:
 * the server answers with redirects that continue the OAuth authorization, which only a browser navigation can
 * follow. That is also why this component must not import Angular's FormsModule, which would intercept the submit.
 * The CSRF token comes from the auth server and goes in the hidden field it names.
 *
 * There is deliberately no return-URL parameter: where the user lands afterwards is decided by the gateway, so
 * there is no redirect target in this page for anyone to tamper with.
 */
@Component({
  selector: 'app-login',
  standalone: true,
  imports: [RouterLink, ResendVerificationComponent, SocialButtonsComponent],
  templateUrl: './login.component.html',
  styleUrl: '../auth-shared/auth-page.scss',
})
export class LoginComponent implements OnInit {
  private readonly accounts = inject(AccountApiService);
  private readonly route = inject(ActivatedRoute);

  readonly loginAction = `${environment.authUrl}/login`;
  readonly csrf = signal<CsrfToken | null>(null);
  readonly csrfFailed = signal(false);
  readonly failure = signal<LoginFailure | null>(null);
  readonly submitting = signal(false);

  ngOnInit(): void {
    const params = this.route.snapshot.queryParamMap;
    if (params.has('error')) {
      const reason = params.get('error');
      this.failure.set(reason === 'unverified' || reason === 'throttled' || reason === 'sso' ? reason : 'invalid');
    }
    this.loadCsrf();
  }

  loadCsrf(): void {
    this.csrfFailed.set(false);
    this.accounts.refreshCsrf().subscribe({
      next: (token) => this.csrf.set(token),
      error: () => this.csrfFailed.set(true),
    });
  }

  /** The browser is about to leave for the auth server; the sign-in takes a few seconds, so say so. */
  onSubmit(): void {
    this.submitting.set(true);
  }

  /** Back from the site restores this page from the back/forward cache; it must not stay stuck on "Signing in…". */
  @HostListener('window:pageshow', ['$event'])
  onPageShow(event: PageTransitionEvent): void {
    if (event.persisted) {
      this.submitting.set(false);
    }
  }
}
