import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { signal } from '@angular/core';
import { HeaderComponent } from './header.component';
import { AuthService } from '../../services/auth.service';

describe('HeaderComponent', () => {
  const email = signal<string | null>(null);
  let fixture: ComponentFixture<HeaderComponent>;
  let auth: jasmine.SpyObj<AuthService> & { isLoggedIn: () => boolean; email: () => string | null };

  beforeEach(() => {
    email.set(null);
    auth = Object.assign(jasmine.createSpyObj<AuthService>('AuthService', ['logout']), {
      isLoggedIn: () => email() !== null,
      email: () => email(),
    });
    TestBed.configureTestingModule({
      imports: [HeaderComponent],
      providers: [provideRouter([]), { provide: AuthService, useValue: auth }],
    });
    fixture = TestBed.createComponent(HeaderComponent);
  });

  const el = (): HTMLElement => fixture.nativeElement;

  it('signed out: Login and Sign up are links, so the popup opens in place without a page load', () => {
    fixture.detectChanges();

    expect(el().querySelector('.login-btn')!.getAttribute('href')).toBe('/login');
    expect(el().querySelector('.signup-link')!.getAttribute('href')).toBe('/register');
    expect(el().querySelector('app-login-dialog')).toBeNull();
  });

  it('the logo goes to the main page in the same tab', () => {
    fixture.detectChanges();

    const logo = el().querySelector('.logo')!;
    expect(logo.getAttribute('href')).toBe('/');
    expect(logo.getAttribute('target')).toBeNull();
  });

  it('the menu button opens and closes the links, and picking a link closes it', () => {
    fixture.detectChanges();
    const nav = el().querySelector('.nav-links')!;
    const toggle = el().querySelector<HTMLButtonElement>('.menu-toggle')!;

    expect(nav.classList).not.toContain('open');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');

    toggle.click();
    fixture.detectChanges();
    expect(nav.classList).toContain('open');
    expect(toggle.getAttribute('aria-expanded')).toBe('true');

    el().querySelector<HTMLAnchorElement>('.nav-link')!.click();
    fixture.detectChanges();
    expect(nav.classList).not.toContain('open');
  });

  it('signed in: shows the email and logs out', () => {
    email.set('owner@example.com');
    fixture.detectChanges();

    expect(el().querySelector('.user-email')!.textContent).toContain('owner@example.com');
    expect(el().querySelector('.login-btn')).toBeNull();
    el().querySelector<HTMLButtonElement>('.logout-btn')!.click();
    expect(auth.logout).toHaveBeenCalled();
  });
});
