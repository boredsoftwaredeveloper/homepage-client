import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { LoginDialogComponent } from './login-dialog.component';
import { AuthService } from '../../services/auth.service';

describe('LoginDialogComponent', () => {
  let fixture: ComponentFixture<LoginDialogComponent>;
  let closed: jasmine.Spy;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [LoginDialogComponent],
      providers: [provideRouter([]), { provide: AuthService, useValue: { login: () => Promise.resolve(), loginWithOAuth: () => Promise.resolve() } }],
    });
    fixture = TestBed.createComponent(LoginDialogComponent);
    closed = jasmine.createSpy('closed');
    fixture.componentInstance.closed.subscribe(closed);
    fixture.detectChanges();
  });

  it('links to the registration page', () => {
    const link = (fixture.nativeElement as HTMLElement).querySelector('.signup-note a') as HTMLAnchorElement;

    expect(link.textContent).toContain('Create an account');
    expect(link.getAttribute('href')).toBe('/register');
  });

  it('closes the dialog when the sign-up link is followed', () => {
    ((fixture.nativeElement as HTMLElement).querySelector('.signup-note a') as HTMLAnchorElement).click();

    expect(closed).toHaveBeenCalledTimes(1);
  });

  it('keeps the existing email and password form', () => {
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelector('input#email')).toBeTruthy();
    expect(el.querySelector('input#password')).toBeTruthy();
  });
});
