import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api } from './api';
import { HostContext } from './host-context';
import { ExpenseDto, GroupDetail, SplitType } from './models';
import { Modal } from './modal';
import { MoneyPipe } from './money.pipe';
import { Person } from './person';
import { allocate, fromMinor, toMinor } from './split-math';
import { EMAIL_RE, currencyDigits, errorMessage, todayIso } from './util';

interface RowState {
  included: boolean;
  value: string;
}

const SPLIT_TYPES: { type: SplitType; label: string; unit: string }[] = [
  { type: 'EQUAL', label: 'Equally', unit: '' },
  { type: 'EXACT', label: 'Exact amounts', unit: '' },
  { type: 'PERCENT', label: 'Percentages', unit: '%' },
  { type: 'SHARES', label: 'Shares', unit: 'shares' },
];

@Component({
  selector: 'sw-expense-form',
  imports: [FormsModule, Modal, MoneyPipe, Person],
  template: `
    <sw-modal [title]="expense() ? 'Edit expense' : 'Add an expense'" (closed)="closed.emit()">
      <form ngNoForm class="sw-form" (submit)="save($event)">
        <label class="sw-field">
          <span>What was it for?</span>
          <input class="sw-input" [ngModel]="description()" (ngModelChange)="description.set($event)" maxlength="200" placeholder="Dinner at Toscana" />
        </label>

        <div class="sw-grid-2">
          <label class="sw-field">
            <span>Amount ({{ group().currency }})</span>
            <input class="sw-input" type="number" inputmode="decimal" min="0" [step]="step" [ngModel]="amount()" (ngModelChange)="amount.set($event)" placeholder="0.00" />
          </label>
          <label class="sw-field">
            <span>Date</span>
            <input class="sw-input" type="date" [ngModel]="date()" (ngModelChange)="date.set($event)" />
          </label>
        </div>

        <label class="sw-field">
          <span>Paid by</span>
          <select class="sw-input" [ngModel]="paidBy()" (ngModelChange)="paidBy.set($event)">
            @for (m of group().members; track m.id) {
              <option [value]="m.email">{{ m.id === ctx.me()?.id ? 'You' : m.displayName || m.email }}</option>
            }
          </select>
        </label>

        <fieldset class="sw-field sw-fieldset">
          <legend>Split</legend>
          <div class="sw-seg sw-seg-wrap" role="group" aria-label="How to split">
            @for (s of splitTypes; track s.type) {
              <button type="button" class="sw-seg-btn" [class.sw-on]="splitType() === s.type" [attr.aria-pressed]="splitType() === s.type" (click)="splitType.set(s.type)">
                {{ s.label }}
              </button>
            }
          </div>

          <ul class="sw-ledger sw-split-list">
            @for (r of rows(); track r.user.id) {
              <li class="sw-split-row" [class.sw-off]="!r.included">
                <label class="sw-check">
                  <input type="checkbox" [ngModel]="r.included" (ngModelChange)="patch(r.user.email, { included: $event })" [attr.aria-label]="'Include ' + r.user.email" />
                  <sw-person [user]="r.user" />
                </label>
                @if (r.included && splitType() !== 'EQUAL') {
                  <span class="sw-split-input">
                    <input class="sw-input sw-input-sm" type="number" inputmode="decimal" min="0" step="any" [ngModel]="r.value" (ngModelChange)="patch(r.user.email, { value: $event })" [attr.aria-label]="unit() + ' for ' + r.user.email" />
                    <span class="sw-muted">{{ unit() || group().currency }}</span>
                  </span>
                }
                <span class="sw-num sw-split-share">
                  @if (r.included) {
                    {{ r.share | money: group().currency }}
                  } @else {
                    <span class="sw-muted">not included</span>
                  }
                </span>
              </li>
            }
          </ul>

          @if (editNote()) {
            <p class="sw-hint">{{ editNote() }}</p>
          }
          @if (problem(); as p) {
            <p class="sw-hint sw-hint-warn" role="status">{{ p }}</p>
          }
        </fieldset>

        <div class="sw-field">
          <label for="sw-split-email">Splitting with someone new?</label>
          <div class="sw-inline">
            <input id="sw-split-email" class="sw-input" type="email" [ngModel]="newEmail()" (ngModelChange)="newEmail.set($event); memberError.set(null)" (keydown.enter)="addPerson($event)" placeholder="name@company.com" />
            <button type="button" class="sw-btn" (click)="addPerson()" [disabled]="addingPerson()">Add to group</button>
          </div>
          @if (memberError()) {
            <p class="sw-field-error" role="alert">{{ memberError() }}</p>
          }
        </div>

        @if (error()) {
          <p class="sw-alert" role="alert">{{ error() }}</p>
        }
        <div class="sw-actions">
          <button type="button" class="sw-btn" (click)="closed.emit()">Cancel</button>
          <button type="submit" class="sw-btn sw-btn-primary" [disabled]="saving() || !!problem()">{{ saving() ? 'Saving…' : expense() ? 'Save changes' : 'Save expense' }}</button>
        </div>
      </form>
    </sw-modal>
  `,
})
export class ExpenseForm implements OnInit {
  private readonly api = inject(Api);
  readonly ctx = inject(HostContext);

  readonly group = input.required<GroupDetail>();
  /** Set to edit an existing expense; leave unset to add a new one. */
  readonly expense = input<ExpenseDto | null>(null);
  readonly closed = output<void>();
  readonly saved = output<void>();
  /** The group changed because someone was added by email from inside this form. */
  readonly groupChanged = output<GroupDetail>();

  readonly splitTypes = SPLIT_TYPES;
  readonly description = signal('');
  readonly amount = signal<number | null>(null);
  readonly date = signal(todayIso());
  readonly paidBy = signal(this.ctx.me()?.email ?? '');
  readonly splitType = signal<SplitType>('EQUAL');
  private readonly state = signal<Record<string, RowState>>({});

  readonly newEmail = signal('');
  readonly memberError = signal<string | null>(null);
  readonly addingPerson = signal(false);
  readonly error = signal<string | null>(null);
  readonly saving = signal(false);

  readonly editNote = signal<string | null>(null);

  ngOnInit(): void {
    const e = this.expense();
    if (!e) return;
    this.description.set(e.description);
    this.amount.set(e.amount);
    this.date.set(e.date);
    this.paidBy.set(e.paidBy.email);
    // The server keeps what each person owes, not the percentages or share counts they came from, so those reopen as exact amounts.
    const asExact = e.splitType !== 'EQUAL';
    this.splitType.set(asExact ? 'EXACT' : 'EQUAL');
    if (asExact) this.editNote.set('Percentages and shares reopen as exact amounts. Switch the split type to change how it is divided.');
    const owed = new Map(e.splits.map((s) => [s.user.email, s.owed]));
    const state: Record<string, RowState> = {};
    for (const m of this.group().members) {
      const amount = owed.get(m.email);
      state[m.email] = { included: amount !== undefined, value: amount !== undefined ? String(amount) : '' };
    }
    this.state.set(state);
  }

  private readonly digits = computed(() => currencyDigits(this.group().currency));
  readonly unit = computed(() => SPLIT_TYPES.find((s) => s.type === this.splitType())?.unit ?? '');

  get step(): string {
    return String(1 / 10 ** this.digits());
  }

  private readonly totalMinor = computed(() => {
    const a = Number(this.amount());
    return Number.isFinite(a) && a > 0 ? toMinor(a, this.digits()) : 0;
  });

  /** Everyone in the group, included by default, with the share each would be charged. */
  readonly rows = computed(() => {
    const state = this.state();
    const base = this.group().members.map((user) => {
      const row: RowState = state[user.email] ?? { included: true, value: '' };
      return { user, included: row.included, value: row.value };
    });
    const included = base.filter((r) => r.included);
    const num = (v: string) => (Number.isFinite(Number.parseFloat(v)) ? Math.max(0, Number.parseFloat(v)) : 0);

    let minor: number[];
    switch (this.splitType()) {
      case 'EXACT':
        minor = included.map((r) => toMinor(num(r.value), this.digits()));
        break;
      case 'PERCENT':
      case 'SHARES':
        minor = allocate(this.totalMinor(), included.map((r) => num(r.value)));
        break;
      default:
        minor = allocate(this.totalMinor(), included.map(() => 1));
    }
    let i = 0;
    return base.map((r) => ({ ...r, share: r.included ? fromMinor(minor[i++], this.digits()) : 0 }));
  });

  /** What still needs fixing before the expense can be saved, in plain words. */
  readonly problem = computed<string | null>(() => {
    const included = this.rows().filter((r) => r.included);
    const money = (n: number) => n.toFixed(this.digits());
    if (!this.description().trim()) return 'Add a description.';
    if (this.totalMinor() <= 0) return 'Enter an amount greater than zero.';
    if (included.length === 0) return 'Choose at least one person to split with.';
    const num = (v: string) => (Number.isFinite(Number.parseFloat(v)) ? Number.parseFloat(v) : 0);
    switch (this.splitType()) {
      case 'EXACT': {
        const diff = this.totalMinor() - included.reduce((s, r) => s + toMinor(num(r.value), this.digits()), 0);
        if (diff > 0) return `${money(fromMinor(diff, this.digits()))} ${this.group().currency} still to assign.`;
        if (diff < 0) return `Amounts are ${money(fromMinor(-diff, this.digits()))} ${this.group().currency} over the total.`;
        break;
      }
      case 'PERCENT': {
        const sum = included.reduce((s, r) => s + num(r.value), 0);
        if (Math.abs(sum - 100) > 0.0001) return `Percentages add up to ${Math.round(sum * 100) / 100}%. They need to total 100%.`;
        break;
      }
      case 'SHARES':
        if (included.every((r) => num(r.value) <= 0)) return 'Give at least one person a share greater than zero.';
        break;
    }
    return null;
  });

  patch(email: string, change: { included?: boolean; value?: string | number | null }): void {
    const next: Partial<RowState> = {};
    if (change.included !== undefined) next.included = change.included;
    if (change.value !== undefined) next.value = change.value === null ? '' : String(change.value);
    this.state.update((s) => {
      const current: RowState = s[email] ?? { included: true, value: '' };
      return { ...s, [email]: { ...current, ...next } };
    });
  }

  addPerson(event?: Event): void {
    event?.preventDefault();
    const email = this.newEmail().trim().toLowerCase();
    if (!email) return;
    if (!EMAIL_RE.test(email)) {
      this.memberError.set(`“${email}” isn’t a valid email address.`);
      return;
    }
    this.addingPerson.set(true);
    this.api.addMember(this.group().id, email).subscribe({
      next: (g) => {
        this.groupChanged.emit(g);
        this.newEmail.set('');
        this.addingPerson.set(false);
      },
      error: (e) => {
        this.memberError.set(errorMessage(e));
        this.addingPerson.set(false);
      },
    });
  }

  save(event: Event): void {
    event.preventDefault();
    if (this.problem()) return;
    this.error.set(null);
    this.saving.set(true);
    const equal = this.splitType() === 'EQUAL';
    const body = {
        description: this.description().trim(),
        amount: Number(this.amount()),
        paidByEmail: this.paidBy(),
        splitType: this.splitType(),
        date: this.date(),
        splits: this.rows()
          .filter((r) => r.included)
          .map((r) => ({ email: r.user.email, value: equal ? null : Math.round((Number.parseFloat(r.value) || 0) * 1e4) / 1e4 })),
    };
    const existing = this.expense();
    (existing ? this.api.updateExpense(this.group().id, existing.id, body) : this.api.createExpense(this.group().id, body))
      .subscribe({
        next: () => this.saved.emit(),
        error: (e) => {
          this.error.set(errorMessage(e));
          this.saving.set(false);
        },
      });
  }
}
