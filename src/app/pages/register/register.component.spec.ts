import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { RegisterComponent } from './register.component';
import { AccountApiService } from '../../services/account-api.service';

describe('RegisterComponent', () => {
  let register: jasmine.Spy;
  let fixture: ComponentFixture<RegisterComponent>;
  let component: RegisterComponent;

  beforeEach(() => {
    register = jasmine.createSpy('register').and.returnValue(of(void 0));
    TestBed.configureTestingModule({
      imports: [RegisterComponent],
      providers: [provideRouter([]), { provide: AccountApiService, useValue: { register } }],
    });
    fixture = TestBed.createComponent(RegisterComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  const fill = (email: string, password: string, confirm = password) =>
    component.form.setValue({ email, password, confirm });

  it('stays inside the popup: no separate-page chrome', () => {
    expect((fixture.nativeElement as HTMLElement).querySelector('a.back-link, main.auth-page')).toBeNull();
  });

  it('offers Google and GitHub next to the email form', () => {
    expect((fixture.nativeElement as HTMLElement).querySelectorAll('app-social-buttons a.oauth-btn').length).toBe(2);
  });

  it('does not call the server while the form is invalid', () => {
    fill('not-an-email', 'short');

    component.submit();

    expect(register).not.toHaveBeenCalled();
    expect(component.form.touched).toBeTrue();
  });

  it('rejects mismatching passwords', () => {
    fill('a@b.co', 'a-long-enough-password', 'something-else-entirely');

    component.submit();

    expect(register).not.toHaveBeenCalled();
    expect(component.form.hasError('passwordMismatch')).toBeTrue();
  });

  it('sends the email and shows the same generic message on success, clearing the form', () => {
    fill('a@b.co', 'a-long-enough-password');

    component.submit();

    expect(register).toHaveBeenCalledOnceWith('a@b.co', 'a-long-enough-password');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Check your inbox');
    expect(component.form.getRawValue().password).toBe('');
  });

  it('shows the server message for a rejected password and the throttling message for 429', () => {
    register.and.returnValue(throwError(() => new HttpErrorResponse({ status: 400, error: { message: 'Password is too common' } })));
    fill('a@b.co', 'a-long-enough-password');
    component.submit();
    expect(component.error()).toBe('Password is too common');
    expect(component.submitting()).toBeFalse();

    register.and.returnValue(throwError(() => new HttpErrorResponse({ status: 429 })));
    component.submit();
    expect(component.error()).toContain('Too many attempts');
  });
});
