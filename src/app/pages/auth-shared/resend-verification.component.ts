import { Component, inject, signal } from '@angular/core';
import { AccountApiService } from '../../services/account-api.service';
import { accountErrorMessage } from '../../utils/account-error';

/**
 * "Send the link again" form, shared by the login page (unverified account) and the verify-email page (expired link).
 * The answer is the same whether or not the address exists, so it never reveals which addresses are registered.
 */
@Component({
  selector: 'app-resend-verification',
  standalone: true,
  templateUrl: './resend-verification.component.html',
  styleUrl: './auth-page.scss',
})
export class ResendVerificationComponent {
  private readonly accounts = inject(AccountApiService);

  readonly sending = signal(false);
  readonly sent = signal(false);
  readonly error = signal<string | null>(null);

  resend(email: string): void {
    const trimmed = email.trim();
    if (trimmed.length === 0) {
      this.error.set('Enter your email address.');
      return;
    }
    this.sending.set(true);
    this.error.set(null);
    this.accounts.resendVerification(trimmed).subscribe({
      next: () => {
        this.sent.set(true);
        this.sending.set(false);
      },
      error: (error) => {
        this.error.set(accountErrorMessage(error));
        this.sending.set(false);
      },
    });
  }
}
