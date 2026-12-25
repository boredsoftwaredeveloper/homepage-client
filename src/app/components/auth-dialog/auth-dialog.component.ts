import { Component, HostListener, computed, inject, input } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ForgotPasswordComponent } from '../../pages/forgot-password/forgot-password.component';
import { LoginComponent } from '../../pages/login/login.component';
import { RegisterComponent } from '../../pages/register/register.component';
import { ResetPasswordComponent } from '../../pages/reset-password/reset-password.component';

/** The value is the URL segment that opens the popup (see `homeMatcher`). */
export type AuthDialogMode = 'login' | 'register' | 'forgot-password' | 'reset-password';

/**
 * The account popup over the homepage. It is what `/login`, `/register`, `/forgot-password` and `/reset-password`
 * show: the auth server sends the browser to `/login` during sign-in, and the popup appears over the site instead of a
 * separate page. The sign-in and create-account tabs are plain links (the URL changes, the page behind does not
 * reload); the two password pages have no tabs and link back to sign in. Closing returns to `/`.
 */
@Component({
  selector: 'app-auth-dialog',
  standalone: true,
  imports: [RouterLink, LoginComponent, RegisterComponent, ForgotPasswordComponent, ResetPasswordComponent],
  templateUrl: './auth-dialog.component.html',
  styleUrl: './auth-dialog.component.scss',
})
export class AuthDialogComponent {
  private readonly router = inject(Router);

  readonly mode = input.required<AuthDialogMode>();
  readonly tabs = computed(() => this.mode() === 'login' || this.mode() === 'register');
  readonly label = computed(() => (this.tabs() ? 'Sign in or create an account' : 'Reset your password'));

  @HostListener('document:keydown.escape')
  close(): void {
    void this.router.navigateByUrl('/');
  }

  stopPropagation(event: Event): void {
    event.stopPropagation();
  }
}
