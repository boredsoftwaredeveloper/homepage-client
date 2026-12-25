import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { AuthDialogComponent, AuthDialogMode } from './auth-dialog.component';

describe('AuthDialogComponent', () => {
  let router: Router;

  function create(mode: AuthDialogMode): ComponentFixture<AuthDialogComponent> {
    TestBed.configureTestingModule({
      imports: [AuthDialogComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    router = TestBed.inject(Router);
    spyOn(router, 'navigateByUrl').and.resolveTo(true);
    const fixture = TestBed.createComponent(AuthDialogComponent);
    fixture.componentRef.setInput('mode', mode);
    fixture.detectChanges();
    return fixture;
  }

  const el = (fixture: ComponentFixture<unknown>): HTMLElement => fixture.nativeElement;

  it('shows the sign-in form on the sign-in tab, with the original copy', () => {
    const fixture = create('login');

    expect(el(fixture).querySelector('app-login')).toBeTruthy();
    expect(el(fixture).querySelector('app-register')).toBeNull();
    expect(el(fixture).textContent).toContain("Oh, it's you again.");
    expect(el(fixture).querySelector('.tab.active')?.textContent).toContain('Sign in');
    expect(el(fixture).querySelector('[role="dialog"]')?.getAttribute('aria-label')).toBe('Sign in or create an account');
  });

  it('shows the create-account form on the other tab, in the same popup', () => {
    const fixture = create('register');

    expect(el(fixture).querySelector('app-register')).toBeTruthy();
    expect(el(fixture).querySelector('app-login')).toBeNull();
    expect(el(fixture).querySelector('.tab.active')?.textContent).toContain('Create account');
  });

  it('shows the forgot-password form in the same popup, without the tabs', () => {
    const fixture = create('forgot-password');

    expect(el(fixture).querySelector('app-forgot-password')).toBeTruthy();
    expect(el(fixture).querySelector('app-login, app-register')).toBeNull();
    expect(el(fixture).querySelector('nav.tabs')).toBeNull();
    expect(el(fixture).querySelector('[role="dialog"]')?.getAttribute('aria-label')).toBe('Reset your password');
  });

  it('shows the reset-password form in the same popup, without the tabs', () => {
    const fixture = create('reset-password');

    expect(el(fixture).querySelector('app-reset-password')).toBeTruthy();
    expect(el(fixture).querySelector('app-login, app-register')).toBeNull();
    expect(el(fixture).querySelector('nav.tabs')).toBeNull();
  });

  it('switches tabs with plain links, so the page behind is not reloaded', () => {
    const tabs = Array.from(el(create('login')).querySelectorAll<HTMLAnchorElement>('a.tab'));

    expect(tabs.map((tab) => tab.getAttribute('href'))).toEqual(['/login', '/register']);
  });

  it('closes back to the homepage from the close button, the backdrop and Escape', () => {
    const fixture = create('login');

    el(fixture).querySelector<HTMLButtonElement>('.close-btn')!.click();
    el(fixture).querySelector<HTMLElement>('.overlay')!.click();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));

    expect(router.navigateByUrl).toHaveBeenCalledTimes(3);
    expect(router.navigateByUrl).toHaveBeenCalledWith('/');
  });

  it('does not close when the dialog itself is clicked', () => {
    const fixture = create('login');

    el(fixture).querySelector<HTMLElement>('.dialog')!.click();

    expect(router.navigateByUrl).not.toHaveBeenCalled();
  });
});
