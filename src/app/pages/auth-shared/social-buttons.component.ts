import { Component } from '@angular/core';
import { environment } from '../../../environments/environment';

/**
 * "Google" and "GitHub" for the sign-in and create-account popup. They are plain links, not API calls: the auth server
 * starts the provider sign-in and everything after is browser navigation, so the page never sees a token (the same
 * reason the password form is a native form post). Signing in and creating an account are one step here: the first
 * sign-in with a provider creates the account.
 */
@Component({
  selector: 'app-social-buttons',
  standalone: true,
  templateUrl: './social-buttons.component.html',
  styleUrl: './social-buttons.component.scss',
})
export class SocialButtonsComponent {
  readonly google = `${environment.authUrl}/oauth2/authorization/google`;
  readonly github = `${environment.authUrl}/oauth2/authorization/github`;
}
