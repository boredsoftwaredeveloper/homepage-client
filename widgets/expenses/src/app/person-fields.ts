import { Component, input, model } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MAX_EMAIL_LENGTH, MAX_NAME_LENGTH, PersonInput } from './models';
import { EMAIL_RE } from './util';

/**
 * Reads a name and an optional email the way the contract wants them: a name of 1 to 60 characters, and an email only
 * when one was typed. Nothing is sent to the server before this has said it is fine.
 */
export function personInput(name: string, email: string): { value: PersonInput } | { error: string } {
  const trimmed = name.trim();
  if (!trimmed) return { error: 'Give the person a name.' };
  const address = email.trim();
  if (address && (address.length > MAX_EMAIL_LENGTH || !EMAIL_RE.test(address))) {
    return { error: `“${address}” isn’t a valid email address.` };
  }
  return { value: address ? { name: trimmed, email: address } : { name: trimmed } };
}

/** The two fields for a person: a name, and an email that may be left empty. */
@Component({
  selector: 'sw-person-fields',
  imports: [FormsModule],
  template: `
    <div class="sw-grid-2">
      <label class="sw-field">
        <span>Name</span>
        <input class="sw-input" [ngModel]="name()" (ngModelChange)="name.set($event)" [attr.maxlength]="nameMax" placeholder="Name" autocomplete="off" />
      </label>
      <label class="sw-field">
        <span>Email (optional)</span>
        <input class="sw-input" type="text" inputmode="email" autocapitalize="off" [ngModel]="email()" (ngModelChange)="email.set($event)" [attr.maxlength]="emailMax" [placeholder]="emailHint() || 'name@example.com'" autocomplete="off" />
      </label>
    </div>
  `,
})
export class PersonFields {
  readonly name = model('');
  readonly email = model('');
  /** Shown in the empty email field: the masked address of the person being edited. */
  readonly emailHint = input('');
  readonly nameMax = MAX_NAME_LENGTH;
  readonly emailMax = MAX_EMAIL_LENGTH;
}
