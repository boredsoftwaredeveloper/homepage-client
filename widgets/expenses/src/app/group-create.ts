import { Component, inject, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api } from './api';
import { HostContext } from './host-context';
import { GroupDetail } from './models';
import { Modal } from './modal';
import { CURRENCIES, EMAIL_RE, errorMessage } from './util';

@Component({
  selector: 'sw-group-create',
  imports: [FormsModule, Modal],
  template: `
    <sw-modal title="New group" (closed)="closed.emit()">
      <form ngNoForm class="sw-form" (submit)="save($event)">
        <label class="sw-field">
          <span>Group name</span>
          <input class="sw-input" [ngModel]="name()" (ngModelChange)="name.set($event)" maxlength="100" placeholder="Goa trip, Flat 4B, Team lunch" />
        </label>

        <label class="sw-field">
          <span>Currency</span>
          <select class="sw-input" [ngModel]="currency()" (ngModelChange)="currency.set($event)">
            @for (c of currencies; track c) {
              <option [value]="c">{{ c }}</option>
            }
          </select>
        </label>

        <div class="sw-field">
          <label for="sw-member-email">Add people by email</label>
          <div class="sw-inline">
            <input
              id="sw-member-email"
              class="sw-input"
              type="email"
              [ngModel]="draft()"
              (ngModelChange)="draft.set($event); emailError.set(null)"
              (keydown.enter)="addDraft($event)"
              placeholder="name@company.com"
            />
            <button type="button" class="sw-btn" (click)="addDraft()">Add</button>
          </div>
          @if (emailError()) {
            <p class="sw-field-error" role="alert">{{ emailError() }}</p>
          }
          @if (emails().length) {
            <ul class="sw-chips">
              @for (e of emails(); track e) {
                <li class="sw-chip">
                  {{ e }}
                  <button type="button" class="sw-chip-x" [attr.aria-label]="'Remove ' + e" (click)="remove(e)">✕</button>
                </li>
              }
            </ul>
          }
          <p class="sw-hint">You’re added automatically. People who haven’t used the app yet will see the group when they first open it.</p>
        </div>

        @if (error()) {
          <p class="sw-alert" role="alert">{{ error() }}</p>
        }
        <div class="sw-actions">
          <button type="button" class="sw-btn" (click)="closed.emit()">Cancel</button>
          <button type="submit" class="sw-btn sw-btn-primary" [disabled]="saving()">{{ saving() ? 'Creating…' : 'Create group' }}</button>
        </div>
      </form>
    </sw-modal>
  `,
})
export class GroupCreate {
  private readonly api = inject(Api);
  private readonly ctx = inject(HostContext);

  readonly closed = output<void>();
  readonly created = output<GroupDetail>();

  readonly currencies = CURRENCIES;
  readonly name = signal('');
  readonly currency = signal(this.ctx.newGroupCurrency());
  readonly draft = signal('');
  readonly emails = signal<string[]>([]);
  readonly emailError = signal<string | null>(null);
  readonly error = signal<string | null>(null);
  readonly saving = signal(false);

  /** Accepts one or several addresses pasted together, separated by commas, spaces or semicolons. */
  addDraft(event?: Event): boolean {
    event?.preventDefault();
    const parts = this.draft().split(/[\s,;]+/).map((p) => p.trim().toLowerCase()).filter(Boolean);
    if (parts.length === 0) return true;
    const bad = parts.find((p) => !EMAIL_RE.test(p));
    if (bad) {
      this.emailError.set(`“${bad}” isn’t a valid email address.`);
      return false;
    }
    this.emails.update((list) => [...new Set([...list, ...parts])]);
    this.draft.set('');
    return true;
  }

  remove(email: string): void {
    this.emails.update((list) => list.filter((e) => e !== email));
  }

  save(event: Event): void {
    event.preventDefault();
    if (!this.addDraft()) return;
    const name = this.name().trim();
    if (!name) {
      this.error.set('Give the group a name.');
      return;
    }
    this.error.set(null);
    this.saving.set(true);
    this.api.createGroup({ name, currency: this.currency(), memberEmails: this.emails() }).subscribe({
      next: (g) => this.created.emit(g),
      error: (e) => {
        this.error.set(errorMessage(e));
        this.saving.set(false);
      },
    });
  }
}
