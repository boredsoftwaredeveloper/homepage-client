import { Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AccountApiService } from '../../services/account-api.service';
import { accountErrorMessage } from '../../utils/account-error';
import { ResendVerificationComponent } from '../auth-shared/resend-verification.component';

export type VerifyState = 'ready' | 'working' | 'done' | 'failed' | 'missing';

/**
 * Landing page of the verification email. The token is only used when the person presses the button, never on page
 * load: mail scanners and link previewers fetch links automatically and would otherwise use up the one-time token.
 * The token is read once and removed from the address bar so it does not linger in history or referrers.
 */
@Component({
  selector: 'app-verify-email',
  standalone: true,
  imports: [RouterLink, ResendVerificationComponent],
  templateUrl: './verify-email.component.html',
  styleUrl: '../auth-shared/auth-page.scss',
})
export class VerifyEmailComponent implements OnInit {
  private readonly accounts = inject(AccountApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  private token: string | null = null;

  readonly state = signal<VerifyState>('ready');
  readonly error = signal<string | null>(null);

  ngOnInit(): void {
    this.token = this.route.snapshot.queryParamMap.get('token');
    if (!this.token) {
      this.state.set('missing');
      return;
    }
    void this.router.navigate([], { queryParams: { token: null }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  confirm(): void {
    if (!this.token || this.state() === 'working') {
      return;
    }
    this.state.set('working');
    this.error.set(null);
    this.accounts.verifyEmail(this.token).subscribe({
      next: () => {
        this.token = null;
        this.state.set('done');
      },
      error: (error) => {
        this.error.set(accountErrorMessage(error));
        this.state.set('failed');
      },
    });
  }
}
