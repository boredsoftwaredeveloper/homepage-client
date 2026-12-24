import { AbstractControl, ValidationErrors } from '@angular/forms';

/** Same limits as the server's password policy, so people get feedback before the request. The server stays the authority. */
export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;
export const EMAIL_MAX_LENGTH = 320;

/** Angular validator for the password field. */
export function passwordValidator(control: AbstractControl): ValidationErrors | null {
  const value: string = control.value ?? '';
  if (value.length === 0) {
    return null; // `required` reports the empty case
  }
  if (value.length < PASSWORD_MIN_LENGTH) {
    return { passwordTooShort: { min: PASSWORD_MIN_LENGTH } };
  }
  if (value.length > PASSWORD_MAX_LENGTH) {
    return { passwordTooLong: { max: PASSWORD_MAX_LENGTH } };
  }
  return null;
}

/** Group validator: the `confirm` control must equal the `password` control. */
export function passwordsMatchValidator(group: AbstractControl): ValidationErrors | null {
  const password = group.get('password')?.value;
  const confirm = group.get('confirm')?.value;
  return password === confirm ? null : { passwordMismatch: true };
}
