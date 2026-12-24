import { Component, HostListener, inject, input } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { LoginComponent } from '../../pages/login/login.component';
import { RegisterComponent } from '../../pages/register/register.component';

export type AuthDialogMode = 'login' | 'register';

/**
 * The sign-in / create-account popup over the homepage. It is what `/login` and `/register` show: the auth server
 * sends the browser to `/login` during sign-in, and the popup appears over the site instead of a separate page.
 * The two tabs are plain links (the URL changes, the page behind does not reload); closing returns to `/`.
 */
@Component({
  selector: 'app-auth-dialog',
  standalone: true,
  imports: [RouterLink, LoginComponent, RegisterComponent],
  templateUrl: './auth-dialog.component.html',
  styleUrl: './auth-dialog.component.scss',
})
export class AuthDialogComponent {
  private readonly router = inject(Router);

  readonly mode = input.required<AuthDialogMode>();

  @HostListener('document:keydown.escape')
  close(): void {
    void this.router.navigateByUrl('/');
  }

  stopPropagation(event: Event): void {
    event.stopPropagation();
  }
}
