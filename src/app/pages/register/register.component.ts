import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AccountApiService } from '../../services/account-api.service';
import { accountErrorMessage } from '../../utils/account-error';
import { SocialButtonsComponent } from '../auth-shared/social-buttons.component';
import {
  EMAIL_MAX_LENGTH,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  passwordValidator,
  passwordsMatchValidator,
} from '../../utils/password-rules';

/**
 * Sign-up page. The success message is always the same ("check your inbox"), whether the address was new or already
 * registered, so the page cannot be used to find out who has an account. Nothing is stored in the browser.
 */
@Component({
  selector: 'app-register',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, SocialButtonsComponent],
  templateUrl: './register.component.html',
  styleUrl: '../auth-shared/auth-page.scss',
})
export class RegisterComponent {
  private readonly accounts = inject(AccountApiService);
  private readonly fb = inject(FormBuilder);

  readonly passwordMin = PASSWORD_MIN_LENGTH;
  readonly passwordMax = PASSWORD_MAX_LENGTH;
  readonly emailMax = EMAIL_MAX_LENGTH;

  readonly form = this.fb.nonNullable.group(
    {
      email: ['', [Validators.required, Validators.email, Validators.maxLength(EMAIL_MAX_LENGTH)]],
      password: ['', [Validators.required, passwordValidator]],
      confirm: ['', [Validators.required]],
    },
    { validators: passwordsMatchValidator },
  );

  readonly submitting = signal(false);
  readonly done = signal(false);
  readonly error = signal<string | null>(null);

  submit(): void {
    if (this.form.invalid || this.submitting()) {
      this.form.markAllAsTouched();
      return;
    }
    const { email, password } = this.form.getRawValue();
    this.submitting.set(true);
    this.error.set(null);
    this.accounts.register(email.trim(), password).subscribe({
      next: () => {
        this.form.reset();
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
