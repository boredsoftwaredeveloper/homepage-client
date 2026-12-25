import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api } from './api';
import { HostContext } from './host-context';
import { GroupDetail } from './models';
import { CURRENCIES, errorMessage } from './util';

/** Rename the group, change its currency while it is empty, leave it, or delete it. */
@Component({
  selector: 'sw-group-settings',
  imports: [FormsModule],
  template: `
    <h2 class="sw-section sw-section-first">Group details</h2>
    <form ngNoForm class="sw-form sw-profile-form" (submit)="save($event)">
      <label class="sw-field">
        <span>Group name</span>
        <input class="sw-input" [ngModel]="name()" (ngModelChange)="name.set($event); saved.set(false)" maxlength="100" />
      </label>
      <label class="sw-field">
        <span>Currency</span>
        <select class="sw-input" [ngModel]="currency()" (ngModelChange)="currency.set($event); saved.set(false)" [disabled]="hasMoney()">
          @for (c of currencies(); track c) {
            <option [value]="c">{{ c }}</option>
          }
        </select>
        @if (hasMoney()) {
          <span class="sw-hint">The currency is fixed once the group has expenses or payments. To use another one, start a new group.</span>
        }
      </label>
      @if (error()) {
        <p class="sw-field-error" role="alert">{{ error() }}</p>
      }
      <div class="sw-actions sw-actions-start">
        <button type="submit" class="sw-btn sw-btn-primary" [disabled]="saving() || !name().trim()">{{ saving() ? 'Saving…' : 'Save changes' }}</button>
        <span class="sw-muted" role="status">{{ saved() ? 'Saved.' : '' }}</span>
      </div>
    </form>

    <h2 class="sw-section">Leave or delete</h2>
    <ul class="sw-ledger">
      <li class="sw-danger-row">
        <div>
          <strong>Leave this group</strong>
          <p class="sw-muted">You’ll stop seeing it. Everyone else keeps the history. You need to be settled up first.</p>
        </div>
        @if (confirm() === 'leave') {
          <span class="sw-confirm" role="alert">
            Leave “{{ group().name }}”?
            <button type="button" class="sw-btn sw-btn-danger" (click)="leave()" [disabled]="busy()">Leave group</button>
            <button type="button" class="sw-btn" (click)="confirm.set(null)">Stay</button>
          </span>
        } @else {
          <button type="button" class="sw-btn" (click)="ask('leave')">Leave group</button>
        }
      </li>
      @if (isCreator()) {
        <li class="sw-danger-row">
          <div>
            <strong>Delete this group</strong>
            <p class="sw-muted">Erases the group and all its expenses and payments for everyone. This can’t be undone.</p>
          </div>
          @if (confirm() === 'delete') {
            <span class="sw-confirm" role="alert">
              Delete “{{ group().name }}” for everyone?
              <button type="button" class="sw-btn sw-btn-danger" (click)="remove(false)" [disabled]="busy()">Delete group</button>
              <button type="button" class="sw-btn" (click)="confirm.set(null)">Keep it</button>
            </span>
          } @else if (confirm() === 'force') {
            <span class="sw-confirm" role="alert">
              It isn’t settled up. Delete it anyway and erase who owes what?
              <button type="button" class="sw-btn sw-btn-danger" (click)="remove(true)" [disabled]="busy()">Delete anyway</button>
              <button type="button" class="sw-btn" (click)="confirm.set(null)">Keep it</button>
            </span>
          } @else {
            <button type="button" class="sw-btn sw-btn-danger-outline" (click)="ask('delete')">Delete group</button>
          }
        </li>
      }
    </ul>
    @if (dangerError()) {
      <p class="sw-field-error" role="alert">{{ dangerError() }}</p>
    }
  `,
})
export class GroupSettings implements OnInit {
  private readonly api = inject(Api);
  private readonly me = inject(HostContext).me;

  readonly group = input.required<GroupDetail>();
  readonly hasMoney = input(false);
  readonly isCreator = input(false);
  /** The group was renamed or its currency changed. */
  readonly changed = output<GroupDetail>();
  /** The group was deleted, or you left it. */
  readonly gone = output<void>();

  readonly name = signal('');
  readonly currency = signal('');
  readonly saving = signal(false);
  readonly saved = signal(false);
  readonly error = signal<string | null>(null);
  readonly confirm = signal<'leave' | 'delete' | 'force' | null>(null);
  readonly busy = signal(false);
  readonly dangerError = signal<string | null>(null);

  readonly currencies = computed(() => (CURRENCIES.includes(this.currency()) ? CURRENCIES : [this.currency(), ...CURRENCIES]));

  ngOnInit(): void {
    this.name.set(this.group().name);
    this.currency.set(this.group().currency);
  }

  save(event: Event): void {
    event.preventDefault();
    const g = this.group();
    const body: { name?: string; currency?: string } = {};
    if (this.name().trim() !== g.name) body.name = this.name().trim();
    if (this.currency() !== g.currency) body.currency = this.currency();
    if (!body.name && !body.currency) {
      this.saved.set(true);
      return;
    }
    this.saving.set(true);
    this.error.set(null);
    this.api.updateGroup(g.id, body).subscribe({
      next: (updated) => {
        this.saving.set(false);
        this.saved.set(true);
        this.changed.emit(updated);
      },
      error: (e) => {
        this.saving.set(false);
        this.error.set(errorMessage(e));
      },
    });
  }

  ask(what: 'leave' | 'delete'): void {
    this.dangerError.set(null);
    this.confirm.set(what);
  }

  leave(): void {
    const me = this.me();
    if (!me) return;
    this.busy.set(true);
    this.api.removeMember(this.group().id, me.id).subscribe({
      next: () => this.gone.emit(),
      error: (e) => this.fail(e),
    });
  }

  remove(force: boolean): void {
    this.busy.set(true);
    this.api.deleteGroup(this.group().id, force).subscribe({
      next: () => this.gone.emit(),
      error: (e) => {
        // An unsettled group asks for a second, explicit confirmation instead of just failing.
        if (!force && e?.status === 400 && /settled up/i.test(errorMessage(e))) {
          this.busy.set(false);
          this.confirm.set('force');
        } else {
          this.fail(e);
        }
      },
    });
  }

  private fail(e: unknown): void {
    this.busy.set(false);
    this.confirm.set(null);
    this.dangerError.set(errorMessage(e));
  }
}
