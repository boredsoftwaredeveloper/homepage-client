import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { Subject, of, throwError } from 'rxjs';
import { ForgotPasswordComponent } from './forgot-password.component';
import { AccountApiService } from '../../services/account-api.service';

describe('ForgotPasswordComponent', () => {
  let forgotPassword: jasmine.Spy;
  let fixture: ComponentFixture<ForgotPasswordComponent>;
  let component: ForgotPasswordComponent;

  beforeEach(() => {
    forgotPassword = jasmine.createSpy('forgotPassword').and.returnValue(of(void 0));
    TestBed.configureTestingModule({
      imports: [ForgotPasswordComponent],
      providers: [provideRouter([]), { provide: AccountApiService, useValue: { forgotPassword } }],
    });
    fixture = TestBed.createComponent(ForgotPasswordComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  const el = (): HTMLElement => fixture.nativeElement;

  it('stays inside the popup and links back to sign in', () => {
    expect(el().querySelector('a.back-link, main.auth-page')).toBeNull();
    expect(el().querySelector('.auth-links a')?.getAttribute('href')).toBe('/login');
  });

  it('does not call the server while the address is invalid', () => {
    component.form.setValue({ email: 'not-an-email' });

    component.submit();

    expect(forgotPassword).not.toHaveBeenCalled();
    expect(component.form.touched).toBeTrue();
  });

  it('sends the address and shows the same generic message on success', () => {
    component.form.setValue({ email: 'a@b.co' });

    component.submit();
    fixture.detectChanges();

    expect(forgotPassword).toHaveBeenCalledOnceWith('a@b.co');
    expect(el().textContent).toContain('Check your inbox');
    expect(el().textContent).toContain('expires in 24');
    expect(el().querySelector('form')).toBeNull();
  });

  it('shows the throttling message for 429 and keeps the form for another try', () => {
    forgotPassword.and.returnValue(throwError(() => new HttpErrorResponse({ status: 429 })));
    component.form.setValue({ email: 'a@b.co' });

    component.submit();
    fixture.detectChanges();

    expect(component.error()).toContain('Too many attempts');
    expect(component.submitting()).toBeFalse();
    expect(el().querySelector('form')).toBeTruthy();
  });

  it('does not submit twice while a request is running', () => {
    forgotPassword.and.returnValue(new Subject<void>());
    component.form.setValue({ email: 'a@b.co' });

    component.submit();
    component.submit();

    expect(forgotPassword).toHaveBeenCalledTimes(1);
  });
});
