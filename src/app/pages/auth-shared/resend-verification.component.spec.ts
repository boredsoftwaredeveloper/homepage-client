import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { ResendVerificationComponent } from './resend-verification.component';
import { AccountApiService } from '../../services/account-api.service';

describe('ResendVerificationComponent', () => {
  let resend: jasmine.Spy;

  function create() {
    TestBed.configureTestingModule({
      imports: [ResendVerificationComponent],
      providers: [{ provide: AccountApiService, useValue: { resendVerification: resend } }],
    });
    const fixture = TestBed.createComponent(ResendVerificationComponent);
    fixture.detectChanges();
    return fixture;
  }

  beforeEach(() => {
    resend = jasmine.createSpy('resend').and.returnValue(of(void 0));
  });

  it('asks for an address instead of calling the server with an empty one', () => {
    const fixture = create();

    fixture.componentInstance.resend('   ');

    expect(resend).not.toHaveBeenCalled();
    expect(fixture.componentInstance.error()).toBe('Enter your email address.');
  });

  it('shows the same neutral confirmation for any address', () => {
    const fixture = create();

    fixture.componentInstance.resend(' a@b.co ');
    fixture.detectChanges();

    expect(resend).toHaveBeenCalledOnceWith('a@b.co');
    expect(fixture.nativeElement.textContent).toContain('If that address has an account');
  });

  it('shows the throttling message when too many links were requested', () => {
    resend.and.returnValue(throwError(() => new HttpErrorResponse({ status: 429 })));
    const fixture = create();

    fixture.componentInstance.resend('a@b.co');

    expect(fixture.componentInstance.error()).toContain('Too many attempts');
    expect(fixture.componentInstance.sending()).toBeFalse();
  });
});
