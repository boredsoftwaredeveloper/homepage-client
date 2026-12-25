import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AccountApiService } from '../../services/account-api.service';
import { accountErrorMessage } from '../../utils/account-error';
import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  passwordValidator,
  passwordsMatchValidator,
} from '../../utils/password-rules';

/**
 * Landing page of the reset email, shown in the popup. The token is read once from the address and removed from it, so
 * it does not linger in history or referrers; it lives in memory until the new password is accepted. A password the
 * server refuses (too common, say) leaves the link usable, so the form stays and shows the reason.
 */
@Component({
  selector: 'app-reset-password',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './reset-password.component.html',
  styleUrl: '../auth-shared/auth-page.scss',
})
export class ResetPasswordComponent implements OnInit {
  private readonly accounts = inject(AccountApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly fb = inject(FormBuilder);

  private token: string | null = null;

  readonly passwordMin = PASSWORD_MIN_LENGTH;
  readonly passwordMax = PASSWORD_MAX_LENGTH;

  readonly form = this.fb.nonNullable.group(
    {
      password: ['', [Validators.required, passwordValidator]],
      confirm: ['', [Validators.required]],
    },
    { validators: passwordsMatchValidator },
  );

  readonly missingToken = signal(false);
  readonly submitting = signal(false);
  readonly done = signal(false);
  readonly error = signal<string | null>(null);

  ngOnInit(): void {
    this.token = this.route.snapshot.queryParamMap.get('token');
    if (!this.token) {
      this.missingToken.set(true);
      return;
    }
    void this.router.navigate([], { queryParams: { token: null }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  submit(): void {
    if (!this.token || this.form.invalid || this.submitting()) {
      this.form.markAllAsTouched();
      return;
    }
    this.submitting.set(true);
    this.error.set(null);
    this.accounts.resetPassword(this.token, this.form.getRawValue().password).subscribe({
      next: () => {
        this.token = null;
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
