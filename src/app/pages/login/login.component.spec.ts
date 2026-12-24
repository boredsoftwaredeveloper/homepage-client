import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, ActivatedRoute, convertToParamMap } from '@angular/router';
import { of, throwError } from 'rxjs';
import { LoginComponent } from './login.component';
import { AccountApiService } from '../../services/account-api.service';
import { environment } from '../../../environments/environment';

describe('LoginComponent', () => {
  const csrf = { headerName: 'X-XSRF-TOKEN', parameterName: '_csrf', token: 'tok-1' };

  function create(query: Record<string, string>, refresh = () => of(csrf)): ComponentFixture<LoginComponent> {
    TestBed.configureTestingModule({
      imports: [LoginComponent],
      providers: [
        provideRouter([]),
        { provide: AccountApiService, useValue: { refreshCsrf: refresh, resendVerification: () => of(void 0) } },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(query) } } },
      ],
    });
    const fixture = TestBed.createComponent(LoginComponent);
    fixture.detectChanges();
    return fixture;
  }

  it('renders a native form posting to the auth server with the CSRF field the server named', () => {
    const el: HTMLElement = create({}).nativeElement;

    const form = el.querySelector('form')!;
    expect(form.getAttribute('method')).toBe('post');
    expect(form.getAttribute('action')).toBe(`${environment.authUrl}/login`);
    expect(el.querySelector('input[name="username"]')).toBeTruthy();
    expect(el.querySelector('input[name="password"]')).toBeTruthy();
    const hidden = el.querySelector('input[type="hidden"]') as HTMLInputElement;
    expect(hidden.name).toBe('_csrf');
    expect(hidden.value).toBe('tok-1');
  });

  it('disables submit until the token is loaded and offers a retry if it cannot be', () => {
    const el: HTMLElement = create({}, () => throwError(() => new Error('down'))).nativeElement;

    expect((el.querySelector('button[type="submit"]') as HTMLButtonElement).disabled).toBeTrue();
    expect(el.textContent).toContain('Could not reach the sign-in server');
    expect(el.querySelector('input[type="hidden"]')).toBeNull();
  });

  it('shows the matching message for each error reason and treats unknown reasons as invalid', () => {
    expect(create({ error: '' }).nativeElement.textContent).toContain('Invalid email or password');
    TestBed.resetTestingModule();
    expect(create({ error: 'throttled' }).nativeElement.textContent).toContain('Too many attempts');
    TestBed.resetTestingModule();
    expect(create({ error: '<script>' }).nativeElement.textContent).toContain('Invalid email or password');
    TestBed.resetTestingModule();
    expect(create({ error: 'sso' }).nativeElement.textContent).toContain('Sign-in could not be completed');
  });

  it('offers to resend the link only for an unverified account', () => {
    expect(create({ error: 'unverified' }).nativeElement.querySelector('app-resend-verification')).toBeTruthy();
    TestBed.resetTestingModule();
    expect(create({ error: '' }).nativeElement.querySelector('app-resend-verification')).toBeNull();
  });

  it('has no return-URL handling at all', () => {
    const fixture = create({ returnUrl: 'https://evil.example' });
    expect(fixture.nativeElement.innerHTML).not.toContain('evil.example');
  });

  it('points to the create-account tab instead of a separate page', () => {
    const link = create({}).nativeElement.querySelector('.auth-links a') as HTMLAnchorElement;

    expect(link.getAttribute('href')).toBe('/register');
  });
});
