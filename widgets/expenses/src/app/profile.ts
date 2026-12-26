import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api } from './api';
import { GroupsStore } from './groups-store';
import { HostContext } from './host-context';
import { MAX_NAME_LENGTH } from './models';
import { Nav } from './nav';
import { Person } from './person';
import { Theme, ThemeChoice } from './theme';
import { CURRENCIES, errorMessage } from './util';

@Component({
  selector: 'sw-profile',
  imports: [Person, FormsModule],
  template: `
    <div class="sw-bar"><h1 class="sw-title">Profile</h1></div>

    @if (ctx.me(); as me) {
      <div class="sw-balance">
        <div class="sw-person"><sw-person [user]="{ personId: me.selfPersonId, name: me.label }" [compact]="true" /><span class="sw-person-name">{{ me.label }}</span></div>
      </div>

      <h2 class="sw-section">Your details</h2>
      <form ngNoForm class="sw-form sw-profile-form" (submit)="save($event)">
        <label class="sw-field">
          <span>Your name</span>
          <input class="sw-input" [ngModel]="draftName()" (ngModelChange)="draftName.set($event); saved.set(false)" [attr.maxlength]="nameMax" placeholder="You" />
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

      @if (ctx.mode() === 'guest') {
        <h2 class="sw-section">Your data</h2>
        <ul class="sw-ledger">
          <li class="sw-danger-row">
            <div>
              <strong>Clear my data</strong>
              <p class="sw-muted">Erases the people, groups and expenses you added in this browser tab. This can’t be undone.</p>
            </div>
            @if (confirmClear()) {
              <span class="sw-confirm" role="alert">
                Erase everything you added here?
                <button type="button" class="sw-btn sw-btn-danger" (click)="clearData()">Clear my data</button>
                <button type="button" class="sw-btn" (click)="confirmClear.set(false)">Keep it</button>
              </span>
            } @else {
              <button type="button" class="sw-btn sw-btn-danger-outline" (click)="confirmClear.set(true)">Clear my data</button>
            }
          </li>
        </ul>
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
  private readonly store = inject(GroupsStore);
  private readonly nav = inject(Nav);

  readonly themes: { id: ThemeChoice; label: string }[] = [
    { id: 'auto', label: 'Match device' },
    { id: 'light', label: 'Light' },
    { id: 'dark', label: 'Dark' },
  ];

  readonly nameMax = MAX_NAME_LENGTH;
  readonly draftName = signal(this.ctx.me()?.label ?? '');
  readonly draftCurrency = signal(this.ctx.newGroupCurrency());
  readonly saving = signal(false);
  readonly saved = signal(false);
  readonly error = signal<string | null>(null);
  readonly confirmClear = signal(false);

  /** The usual currencies, plus whatever is currently chosen, so a code from the portal is never lost. */
  readonly currencies = computed(() => (CURRENCIES.includes(this.draftCurrency()) ? CURRENCIES : [this.draftCurrency(), ...CURRENCIES]));

  save(event: Event): void {
    event.preventDefault();
    const label = this.draftName().trim();
    if (!label) {
      this.error.set('Enter a name.');
      return;
    }
    this.saving.set(true);
    this.error.set(null);
    this.api.updateMe({ label, defaultCurrency: this.draftCurrency() }).subscribe({
      next: (me) => {
        this.ctx.me.set(me);
        this.draftName.set(me.label);
        this.draftCurrency.set(this.ctx.newGroupCurrency());
        this.saving.set(false);
        this.saved.set(true);
      },
      error: (e) => {
        this.saving.set(false);
        this.error.set(errorMessage(e));
      },
    });
  }

  /** Guest only: forgets this tab's ledger and starts over from the home screen, as a new person. */
  clearData(): void {
    this.api.clearGuestData();
    this.confirmClear.set(false);
    this.api.me().subscribe((me) => this.ctx.me.set(me));
    this.store.load();
    this.nav.toTab('home');
  }
}
