import { TestBed } from '@angular/core/testing';
import { environment } from '../../../environments/environment';
import { SocialButtonsComponent } from './social-buttons.component';

describe('SocialButtonsComponent', () => {
  it('links to the auth server sign-in for each provider, as plain links the page never handles', () => {
    const fixture = TestBed.createComponent(SocialButtonsComponent);
    fixture.detectChanges();

    const links: HTMLAnchorElement[] = Array.from(fixture.nativeElement.querySelectorAll('a.oauth-btn'));

    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      `${environment.authUrl}/oauth2/authorization/google`,
      `${environment.authUrl}/oauth2/authorization/github`,
    ]);
    expect(links.map((link) => link.getAttribute('aria-label'))).toEqual(['Continue with Google', 'Continue with GitHub']);
  });
});
