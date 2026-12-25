import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { Subject, of, throwError } from 'rxjs';
import { ResetPasswordComponent } from './reset-password.component';
import { AccountApiService } from '../../services/account-api.service';

describe('ResetPasswordComponent', () => {
  const GOOD = 'a-long-enough-password';
  let resetPassword: jasmine.Spy;
  let navigate: jasmine.Spy;

  function create(query: Record<string, string>): ComponentFixture<ResetPasswordComponent> {
    TestBed.configureTestingModule({
      imports: [ResetPasswordComponent],
      providers: [
        provideRouter([]),
        { provide: AccountApiService, useValue: { resetPassword } },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(query) } } },
      ],
    });
    navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    const fixture = TestBed.createComponent(ResetPasswordComponent);
    fixture.detectChanges();
    return fixture;
  }

  const el = (fixture: ComponentFixture<unknown>): HTMLElement => fixture.nativeElement;

  beforeEach(() => {
    resetPassword = jasmine.createSpy('resetPassword').and.returnValue(of(void 0));
  });

  it('removes the token from the address bar and stays inside the popup', () => {
    const fixture = create({ token: 'raw-token' });

    expect(navigate).toHaveBeenCalledWith([], jasmine.objectContaining({ queryParams: { token: null }, replaceUrl: true }));
    expect(el(fixture).querySelector('a.back-link, main.auth-page')).toBeNull();
  });

  it('says the link is incomplete and offers a new one when there is no token', () => {
    const fixture = create({});

    expect(fixture.componentInstance.missingToken()).toBeTrue();
    expect(el(fixture).textContent).toContain('incomplete');
    expect(el(fixture).querySelector('a[href="/forgot-password"]')).toBeTruthy();
    expect(el(fixture).querySelector('form')).toBeNull();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('does not call the server while the form is invalid or the passwords differ', () => {
    const component = create({ token: 'raw-token' }).componentInstance;

    component.form.setValue({ password: 'short', confirm: 'short' });
    component.submit();
    component.form.setValue({ password: GOOD, confirm: 'something-else-entirely' });
    component.submit();

    expect(resetPassword).not.toHaveBeenCalled();
    expect(component.form.hasError('passwordMismatch')).toBeTrue();
  });

  it('sends the token it read with the new password, then offers sign-in and forgets the token', () => {
    const fixture = create({ token: 'raw-token' });
    const component = fixture.componentInstance;
    component.form.setValue({ password: GOOD, confirm: GOOD });

    component.submit();
    fixture.detectChanges();

    expect(resetPassword).toHaveBeenCalledOnceWith('raw-token', GOOD);
    expect(component.done()).toBeTrue();
    expect(el(fixture).textContent).toContain('password is changed');
    expect(el(fixture).querySelector('a[href="/login"]')).toBeTruthy();
    expect(component.form.getRawValue().password).toBe('');

    component.submit();
    expect(resetPassword).toHaveBeenCalledTimes(1);
  });

  it('keeps the form and the link usable when the server refuses the password', () => {
    resetPassword.and.returnValue(
      throwError(() => new HttpErrorResponse({ status: 400, error: { message: 'Password is too common' } })),
    );
    const fixture = create({ token: 'raw-token' });
    const component = fixture.componentInstance;
    component.form.setValue({ password: GOOD, confirm: GOOD });

    component.submit();
    fixture.detectChanges();

    expect(component.error()).toBe('Password is too common');
    expect(component.done()).toBeFalse();
    expect(component.submitting()).toBeFalse();
    expect(el(fixture).querySelector('form')).toBeTruthy();

    component.form.setValue({ password: 'another-long-enough-one', confirm: 'another-long-enough-one' });
    component.submit();
    expect(resetPassword).toHaveBeenCalledTimes(2);
    expect(resetPassword.calls.mostRecent().args[0]).toBe('raw-token');
  });

  it('offers a new link under the form for an expired or used link', () => {
    const fixture = create({ token: 'raw-token' });

    expect(el(fixture).querySelector('.auth-links a[href="/forgot-password"]')).toBeTruthy();
  });

  it('does not submit twice while a request is running', () => {
    resetPassword.and.returnValue(new Subject<void>());
    const component = create({ token: 'raw-token' }).componentInstance;
    component.form.setValue({ password: GOOD, confirm: GOOD });

    component.submit();
    component.submit();

    expect(resetPassword).toHaveBeenCalledTimes(1);
  });
});
