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
    auth = Object.assign(jasmine.createSpyObj<AuthService>('AuthService', ['login', 'logout']), {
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

  it('signed out: Login leaves for the gateway directly and Sign up links to the register page', () => {
    fixture.detectChanges();

    el().querySelector<HTMLButtonElement>('.login-btn')!.click();
    expect(auth.login).toHaveBeenCalled();
    expect(el().querySelector('.signup-link')!.getAttribute('href')).toBe('/register');
    expect(el().querySelector('app-login-dialog')).toBeNull();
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
