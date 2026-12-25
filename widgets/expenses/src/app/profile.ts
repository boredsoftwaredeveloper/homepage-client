import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api } from './api';
import { HostContext } from './host-context';
import { Person } from './person';
import { Theme, ThemeChoice } from './theme';
import { CURRENCIES, displayName, errorMessage } from './util';

@Component({
  selector: 'sw-profile',
  imports: [Person, FormsModule],
  template: `
    <div class="sw-bar"><h1 class="sw-title">Profile</h1></div>

    @if (ctx.me(); as me) {
      <div class="sw-balance">
        <div class="sw-person"><sw-person [user]="me" [compact]="true" /><span class="sw-person-name">{{ name() }}</span></div>
        <span class="sw-muted">{{ me.email }}</span>
      </div>

      <h2 class="sw-section">Your details</h2>
      <form ngNoForm class="sw-form sw-profile-form" (submit)="save($event)">
        <label class="sw-field">
          <span>Display name</span>
          <input class="sw-input" [ngModel]="draftName()" (ngModelChange)="draftName.set($event); saved.set(false)" maxlength="200" [placeholder]="'Leave blank to use the name from your sign-in'" />
        </label>
        <label class="sw-field">
          <span>Default currency for new groups</span>
          <select class="sw-input" [ngModel]="draftCurrency()" (ngModelChange)="draftCurrency.set($event); saved.set(false)">
            @for (c of currencies(); track c) {
              <option [value]="c">{{ c }}</option>
            }
          </select>
        </label>
        @if (error()) {
          <p class="sw-field-error" role="alert">{{ error() }}</p>
        }
        <div class="sw-actions sw-actions-start">
          <button type="submit" class="sw-btn sw-btn-primary" [disabled]="saving()">{{ saving() ? 'Saving…' : 'Save changes' }}</button>
          <span class="sw-muted" role="status">{{ saved() ? 'Saved.' : '' }}</span>
        </div>
      </form>

      <h2 class="sw-section">Appearance</h2>
      <div class="sw-seg" role="group" aria-label="Theme">
        @for (t of themes; track t.id) {
          <button type="button" class="sw-seg-btn" [class.sw-on]="theme.choice() === t.id" [attr.aria-pressed]="theme.choice() === t.id" [disabled]="theme.lockedByHost()" (click)="theme.set(t.id)">{{ t.label }}</button>
        }
      </div>
      @if (theme.lockedByHost()) {
        <p class="sw-hint">Your portal sets the theme, so it can’t be changed here.</p>
      } @else {
        <p class="sw-hint">“Match device” follows your system setting. Your choice is remembered on this device.</p>
      }

      <h2 class="sw-section">Account</h2>
      <ul class="sw-ledger">
        <li class="sw-member"><span>Sign-in</span><span class="sw-muted">Managed by your portal</span></li>
      </ul>
    }
  `,
})
export class Profile {
  readonly ctx = inject(HostContext);
  readonly theme = inject(Theme);
  private readonly api = inject(Api);

  readonly themes: { id: ThemeChoice; label: string }[] = [
    { id: 'auto', label: 'Match device' },
    { id: 'light', label: 'Light' },
    { id: 'dark', label: 'Dark' },
  ];

  readonly name = computed(() => {
    const me = this.ctx.me();
    return me ? displayName(me) : '';
  });

  readonly draftName = signal(this.ctx.me()?.displayName ?? '');
  readonly draftCurrency = signal(this.ctx.newGroupCurrency());
  /** What the currency was when the form last loaded or saved, so we only send it when the person changes it. */
  private baseCurrency = this.ctx.newGroupCurrency();
  readonly saving = signal(false);
  readonly saved = signal(false);
  readonly error = signal<string | null>(null);

  /** The usual currencies, plus whatever is currently chosen, so a code from the portal is never lost. */
  readonly currencies = computed(() => (CURRENCIES.includes(this.draftCurrency()) ? CURRENCIES : [this.draftCurrency(), ...CURRENCIES]));

  save(event: Event): void {
    event.preventDefault();
    this.saving.set(true);
    this.error.set(null);
    const currency = this.draftCurrency();
    this.api.updateMe({ displayName: this.draftName().trim(), ...(currency !== this.baseCurrency ? { defaultCurrency: currency } : {}) }).subscribe({
      next: (me) => {
        this.ctx.me.set(me);
        this.draftName.set(me.displayName ?? '');
        this.baseCurrency = this.ctx.newGroupCurrency();
        this.draftCurrency.set(this.baseCurrency);
        this.saving.set(false);
        this.saved.set(true);
      },
      error: (e) => {
        this.saving.set(false);
        this.error.set(errorMessage(e));
      },
    });
  }
}
