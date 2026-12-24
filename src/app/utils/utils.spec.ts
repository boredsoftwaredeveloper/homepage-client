import { HttpErrorResponse } from '@angular/common/http';
import { FormControl, FormGroup } from '@angular/forms';
import { accountErrorMessage } from './account-error';
import { passwordValidator, passwordsMatchValidator } from './password-rules';

describe('accountErrorMessage', () => {
  it('maps throttling, validation messages and network failures', () => {
    expect(accountErrorMessage(new HttpErrorResponse({ status: 429 }))).toContain('Too many attempts');
    expect(accountErrorMessage(new HttpErrorResponse({ status: 400, error: { message: 'Password is too weak' } }))).toBe(
      'Password is too weak',
    );
    expect(accountErrorMessage(new HttpErrorResponse({ status: 0 }))).toContain('Cannot reach');
  });

  it('falls back to a generic sentence and never echoes other bodies', () => {
    expect(accountErrorMessage(new HttpErrorResponse({ status: 500, error: { message: 'stack trace' } }))).toBe(
      'Something went wrong. Please try again.',
    );
    expect(accountErrorMessage(new HttpErrorResponse({ status: 400, error: null }))).toBe('Something went wrong. Please try again.');
    expect(accountErrorMessage('boom')).toBe('Something went wrong. Please try again.');
  });
});

describe('password rules', () => {
  it('accepts 12 to 128 characters and leaves the empty case to required', () => {
    expect(passwordValidator(new FormControl('a'.repeat(12)))).toBeNull();
    expect(passwordValidator(new FormControl('a'.repeat(128)))).toBeNull();
    expect(passwordValidator(new FormControl(''))).toBeNull();
  });

  it('rejects too short and too long', () => {
    expect(passwordValidator(new FormControl('a'.repeat(11)))).toEqual({ passwordTooShort: { min: 12 } });
    expect(passwordValidator(new FormControl('a'.repeat(129)))).toEqual({ passwordTooLong: { max: 128 } });
  });

  it('requires both password fields to match', () => {
    const group = (a: string, b: string) => new FormGroup({ password: new FormControl(a), confirm: new FormControl(b) });
    expect(passwordsMatchValidator(group('x', 'x'))).toBeNull();
    expect(passwordsMatchValidator(group('x', 'y'))).toEqual({ passwordMismatch: true });
  });
});
