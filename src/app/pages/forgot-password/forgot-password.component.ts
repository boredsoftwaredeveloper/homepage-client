import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AccountApiService } from '../../services/account-api.service';
import { accountErrorMessage } from '../../utils/account-error';
import { EMAIL_MAX_LENGTH } from '../../utils/password-rules';

/**
 * "Forgot your password" popup. The success message is always the same ("check your inbox"), whether or not the address
 * has an account, so the page cannot be used to find out who is registered. Nothing is stored in the browser.
 */
@Component({
  selector: 'app-forgot-password',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './forgot-password.component.html',
  styleUrl: '../auth-shared/auth-page.scss',
})
export class ForgotPasswordComponent {
  private readonly accounts = inject(AccountApiService);
  private readonly fb = inject(FormBuilder);

  readonly emailMax = EMAIL_MAX_LENGTH;

  readonly form = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email, Validators.maxLength(EMAIL_MAX_LENGTH)]],
  });

  readonly submitting = signal(false);
  readonly done = signal(false);
  readonly error = signal<string | null>(null);

  submit(): void {
    if (this.form.invalid || this.submitting()) {
      this.form.markAllAsTouched();
      return;
    }
    this.submitting.set(true);
    this.error.set(null);
    this.accounts.forgotPassword(this.form.getRawValue().email.trim()).subscribe({
      next: () => {
        this.done.set(true);
        this.submitting.set(false);
      },
      error: (error) => {
        this.error.set(accountErrorMessage(error));
        this.submitting.set(false);
      },
    });
  }
}
