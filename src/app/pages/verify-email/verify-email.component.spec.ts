import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { VerifyEmailComponent } from './verify-email.component';
import { AccountApiService } from '../../services/account-api.service';

describe('VerifyEmailComponent', () => {
  let verifyEmail: jasmine.Spy;
  let navigate: jasmine.Spy;

  function create(query: Record<string, string>): ComponentFixture<VerifyEmailComponent> {
    TestBed.configureTestingModule({
      imports: [VerifyEmailComponent],
      providers: [
        provideRouter([]),
        { provide: AccountApiService, useValue: { verifyEmail, resendVerification: () => of(void 0) } },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(query) } } },
      ],
    });
    navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    const fixture = TestBed.createComponent(VerifyEmailComponent);
    fixture.detectChanges();
    return fixture;
  }

  beforeEach(() => {
    verifyEmail = jasmine.createSpy('verifyEmail').and.returnValue(of(void 0));
  });

  it('does not use the token on page load, so mail scanners cannot consume it', () => {
    const fixture = create({ token: 'raw-token' });

    expect(verifyEmail).not.toHaveBeenCalled();
    expect(fixture.componentInstance.state()).toBe('ready');
    expect(fixture.nativeElement.textContent).toContain('Confirm my email');
  });

  it('links back to the site', () => {
    const fixture = create({ token: 'raw-token' });

    expect((fixture.nativeElement as HTMLElement).querySelector('a.back-link')?.getAttribute('href')).toBe('/');
  });

  it('removes the token from the address bar', () => {
    create({ token: 'raw-token' });

    expect(navigate).toHaveBeenCalledWith([], jasmine.objectContaining({ queryParams: { token: null }, replaceUrl: true }));
  });

  it('verifies on click with the token it read and then offers sign-in', () => {
    const fixture = create({ token: 'raw-token' });

    fixture.componentInstance.confirm();
    fixture.detectChanges();

    expect(verifyEmail).toHaveBeenCalledOnceWith('raw-token');
    expect(fixture.componentInstance.state()).toBe('done');
    expect(fixture.nativeElement.textContent).toContain('confirmed');
  });

  it('does not submit twice and forgets the token once used', () => {
    const fixture = create({ token: 'raw-token' });
    fixture.componentInstance.confirm();

    fixture.componentInstance.confirm();

    expect(verifyEmail).toHaveBeenCalledTimes(1);
  });

  it('shows the failure and the resend form for an expired or used link', () => {
    verifyEmail.and.returnValue(
      throwError(() => new HttpErrorResponse({ status: 400, error: { message: 'This verification link is invalid or has expired' } })),
    );
    const fixture = create({ token: 'raw-token' });

    fixture.componentInstance.confirm();
    fixture.detectChanges();

    expect(fixture.componentInstance.state()).toBe('failed');
    expect(fixture.nativeElement.textContent).toContain('invalid or has expired');
    expect(fixture.nativeElement.querySelector('app-resend-verification')).toBeTruthy();
  });

  it('handles a link without a token', () => {
    const fixture = create({});

    fixture.componentInstance.confirm();

    expect(fixture.componentInstance.state()).toBe('missing');
    expect(verifyEmail).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });
});
