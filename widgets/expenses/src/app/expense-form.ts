import { Component, OnInit, computed, effect, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Subscription, switchMap } from 'rxjs';
import { Api } from './api';
import { HostContext } from './host-context';
import { Expense, ExpenseInput, GroupDetail, GuestSplitRequest, MAX_DESCRIPTION_LENGTH, SplitInput, SplitType } from './models';
import { Modal } from './modal';
import { BASIS_POINTS_TOTAL, amountProblem, formatBasisPoints, formatMinor, parseBasisPoints, parseMinor, parseShares } from './money';
import { MoneyPipe } from './money.pipe';
import { Person } from './person';
import { PersonFields, personInput } from './person-fields';
import { DATE_WINDOW, errorMessage, todayIso } from './util';

interface RowState {
  included: boolean;
  value: string;
}

/** How long the preview waits after the last keystroke before it asks for the shares. */
const PREVIEW_DELAY_MS = 400;

const SPLIT_TYPES: { type: SplitType; label: string; unit: string; field: string }[] = [
  { type: 'EQUAL', label: 'Equally', unit: '', field: '' },
  { type: 'EXACT', label: 'Exact amounts', unit: '', field: 'Amount' },
  { type: 'PERCENT', label: 'Percentages', unit: '%', field: 'Percentage' },
  { type: 'SHARES', label: 'Shares', unit: 'shares', field: 'Shares' },
];

type Preview =
  | { status: 'idle' }
  | { status: 'pending' }
  | { status: 'ready'; owed: ReadonlyMap<string, number> }
  | { status: 'error'; message: string };

/** What the form can say about the amounts so far: a problem to fix, or the split as it will be sent. */
type Plan = { problem: string } | { amountMinor: number; splits: SplitInput[] };

/** What a person typed in a row, as the integer the contract wants for this kind of split. Null when it is not one. */
function parseValue(type: SplitType, text: string, currency: string): number | null {
  switch (type) {
    case 'EXACT':
      return parseMinor(text, currency);
    case 'PERCENT':
      return parseBasisPoints(text);
    default:
      return parseShares(text);
  }
}

/** A stored value as it was typed: the inverse of parseValue. */
function valueText(type: SplitType, value: number | null, currency: string): string {
  if (value === null) return '';
  switch (type) {
    case 'EXACT':
      return formatMinor(value, currency);
    case 'PERCENT':
      return formatBasisPoints(value);
    default:
      return String(value);
  }
}

@Component({
  selector: 'sw-expense-form',
  imports: [FormsModule, Modal, MoneyPipe, Person, PersonFields],
  template: `
    <sw-modal [title]="expense() ? 'Edit expense' : 'Add an expense'" (closed)="closed.emit()">
      <form ngNoForm class="sw-form" (submit)="save($event)">
        <label class="sw-field">
          <span>What was it for?</span>
          <input class="sw-input" [ngModel]="description()" (ngModelChange)="description.set($event)" [attr.maxlength]="descriptionMax" placeholder="Dinner at Toscana" />
        </label>

        <div class="sw-grid-2">
          <label class="sw-field">
            <span>Amount ({{ group().currency }})</span>
            <input class="sw-input" type="text" inputmode="decimal" autocomplete="off" [ngModel]="amount()" (ngModelChange)="amount.set($event)" [placeholder]="amountPlaceholder()" />
          </label>
          <label class="sw-field">
            <span>Date</span>
            <input class="sw-input" type="date" [attr.min]="dates.min" [attr.max]="dates.max" [ngModel]="date()" (ngModelChange)="date.set($event)" />
          </label>
        </div>

        <label class="sw-field">
          <span>Paid by</span>
          <select class="sw-input" [ngModel]="paidBy()" (ngModelChange)="paidBy.set($event)">
            @for (m of group().members; track m.personId) {
              <option [value]="m.personId">{{ m.personId === ctx.me()?.selfPersonId ? 'You' : m.name }}</option>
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
            @for (r of rows(); track r.person.personId) {
              <li class="sw-split-row" [class.sw-off]="!r.included">
                <label class="sw-check">
                  <input type="checkbox" [ngModel]="r.included" (ngModelChange)="patch(r.person.personId, { included: $event })" [attr.aria-label]="'Include ' + r.person.name" />
                  <sw-person [user]="r.person" />
                </label>
                @if (r.included && splitType() !== 'EQUAL') {
                  <span class="sw-split-input">
                    <input class="sw-input sw-input-sm" type="text" [attr.inputmode]="splitType() === 'SHARES' ? 'numeric' : 'decimal'" autocomplete="off" [ngModel]="r.value" (ngModelChange)="patch(r.person.personId, { value: $event })" [attr.aria-label]="field() + ' for ' + r.person.name" />
                    <span class="sw-muted">{{ unit() || group().currency }}</span>
                  </span>
                }
                <span class="sw-num sw-split-share">
                  @if (!r.included) {
                    <span class="sw-muted">not included</span>
                  } @else if (r.share !== null) {
                    {{ r.share | money: group().currency }}
                  } @else {
                    <span class="sw-muted">{{ calculating() ? '…' : '–' }}</span>
                  }
                </span>
              </li>
            }
          </ul>

          @if (previewError(); as message) {
            <p class="sw-hint sw-hint-warn" role="status">{{ message }} <button type="button" class="sw-link" (click)="retry()">Try again</button></p>
          }
          @if (problem(); as p) {
            <p class="sw-hint sw-hint-warn" role="status">{{ p }}</p>
          }
        </fieldset>

        <fieldset class="sw-field sw-fieldset">
          <legend>Splitting with someone new?</legend>
          <sw-person-fields [(name)]="newName" [(email)]="newEmail" (keydown.enter)="addPerson($event)" />
          <div class="sw-actions">
            <button type="button" class="sw-btn" (click)="addPerson()" [disabled]="addingPerson()">Add to group</button>
          </div>
          @if (memberError()) {
            <p class="sw-field-error" role="alert">{{ memberError() }}</p>
          }
        </fieldset>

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
  readonly expense = input<Expense | null>(null);
  readonly closed = output<void>();
  readonly saved = output<void>();
  /** The group changed because someone new was added from inside this form. */
  readonly groupChanged = output<GroupDetail>();

  readonly splitTypes = SPLIT_TYPES;
  readonly descriptionMax = MAX_DESCRIPTION_LENGTH;
  readonly description = signal('');
  readonly amount = signal('');
  readonly date = signal(todayIso());
  readonly dates = DATE_WINDOW;
  readonly paidBy = signal(this.ctx.me()?.selfPersonId ?? '');
  readonly splitType = signal<SplitType>('EQUAL');
  private readonly state = signal<Record<string, RowState>>({});

  readonly newName = signal('');
  readonly newEmail = signal('');
  readonly memberError = signal<string | null>(null);
  readonly addingPerson = signal(false);
  readonly error = signal<string | null>(null);
  readonly saving = signal(false);

  /** What the calculator says each person owes, for the amounts as they stand. Nothing is worked out here. */
  private readonly preview = signal<Preview>({ status: 'idle' });
  /** Counts the presses of "Try again", which asks for the shares again. */
  private readonly attempt = signal(0);

  readonly unit = computed(() => SPLIT_TYPES.find((s) => s.type === this.splitType())?.unit ?? '');
  readonly field = computed(() => SPLIT_TYPES.find((s) => s.type === this.splitType())?.field ?? '');
  readonly amountPlaceholder = computed(() => formatMinor(0, this.group().currency));
  readonly calculating = computed(() => this.preview().status === 'pending');
  readonly previewError = computed(() => {
    const preview = this.preview();
    return preview.status === 'error' ? preview.message : null;
  });

  /** Everyone in the group, included by default, with what they typed. */
  private readonly entries = computed(() => {
    const state = this.state();
    return this.group().members.map((person) => {
      const row: RowState = state[person.personId] ?? { included: true, value: '' };
      return { person, included: row.included, value: row.value };
    });
  });

  /** The rows as shown: the people, what they typed and the share the calculator gave them. */
  readonly rows = computed(() => {
    const preview = this.preview();
    const owed = preview.status === 'ready' ? preview.owed : null;
    return this.entries().map((r) => ({ ...r, share: owed?.get(r.person.personId) ?? null }));
  });

  /**
   * The amount and the split, checked. The sums here (what is still to assign, the percentages) only catch a typing
   * mistake before anything is sent; how an amount is divided is the server's work.
   */
  private readonly plan = computed<Plan>(() => {
    const currency = this.group().currency;
    const text = this.amount().trim();
    if (!text) return { problem: 'Enter an amount greater than zero.' };
    const amountMinor = parseMinor(text, currency);
    if (amountMinor === null) return { problem: amountProblem(text, currency) ?? 'Enter an amount.' };
    if (amountMinor === 0) return { problem: 'Enter an amount greater than zero.' };
    const included = this.entries().filter((r) => r.included);
    if (included.length === 0) return { problem: 'Choose at least one person to split with.' };

    const type = this.splitType();
    const splits: SplitInput[] = [];
    let sum = 0;
    for (const row of included) {
      let value: number | null = null;
      if (type !== 'EQUAL') {
        const typed = row.value.trim();
        value = typed === '' ? 0 : parseValue(type, typed, currency);
        if (value === null) return { problem: `Check the ${this.field().toLowerCase()} for ${row.person.name}.` };
        sum += value;
      }
      splits.push({ personId: row.person.personId, value });
    }

    if (type === 'EXACT' && sum !== amountMinor) {
      const diff = amountMinor - sum;
      return {
        problem: diff > 0 ? `${formatMinor(diff, currency)} ${currency} still to assign.` : `Amounts are ${formatMinor(-diff, currency)} ${currency} over the total.`,
      };
    }
    if (type === 'PERCENT' && sum !== BASIS_POINTS_TOTAL) {
      return { problem: `Percentages add up to ${formatBasisPoints(sum)}%. They need to total 100%.` };
    }
    if (type === 'SHARES' && sum === 0) return { problem: 'Give at least one person a share greater than zero.' };
    return { amountMinor, splits };
  });

  /** What still needs fixing before the expense can be saved, in plain words. */
  readonly problem = computed<string | null>(() => {
    if (!this.description().trim()) return 'Add a description.';
    if (!this.date()) return 'Pick a date.';
    const plan = this.plan();
    return 'problem' in plan ? plan.problem : null;
  });

  /** The question for the calculator, when the amounts are complete. The same question is not asked twice. */
  private readonly splitRequest = computed<GuestSplitRequest | null>(
    () => {
      const plan = this.plan();
      if ('problem' in plan) return null;
      return {
        currency: this.group().currency,
        amountMinor: plan.amountMinor,
        splitType: this.splitType(),
        splits: plan.splits.map((s) => ({ ref: s.personId, value: s.value })),
      };
    },
    { equal: (a, b) => JSON.stringify(a) === JSON.stringify(b) },
  );

  constructor() {
    // The preview: a pause after the last change, then one call to the calculator. A change meanwhile cancels it.
    effect((onCleanup) => {
      const request = this.splitRequest();
      this.attempt();
      if (!request) {
        this.preview.set({ status: 'idle' });
        return;
      }
      this.preview.set({ status: 'pending' });
      let call: Subscription | undefined;
      const timer = setTimeout(() => {
        call = this.api.split(request).subscribe({
          next: (r) => this.preview.set({ status: 'ready', owed: new Map(r.owed.map((o) => [o.ref, o.owedMinor])) }),
          error: (e) => this.preview.set({ status: 'error', message: errorMessage(e) }),
        });
      }, PREVIEW_DELAY_MS);
      onCleanup(() => {
        clearTimeout(timer);
        call?.unsubscribe();
      });
    });
  }

  ngOnInit(): void {
    const e = this.expense();
    if (!e) return;
    const currency = this.group().currency;
    this.description.set(e.description);
    this.amount.set(formatMinor(e.amountMinor, currency));
    this.date.set(e.date);
    this.paidBy.set(e.paidByPersonId);
    // The percentages and shares were saved next to what each person owes, so they reopen as they were typed.
    this.splitType.set(e.splitType);
    const splits = new Map(e.splits.map((s) => [s.personId, s]));
    const state: Record<string, RowState> = {};
    for (const m of this.group().members) {
      const split = splits.get(m.personId);
      state[m.personId] = { included: !!split, value: split ? valueText(e.splitType, split.value, currency) : '' };
    }
    this.state.set(state);
  }

  retry(): void {
    this.attempt.update((n) => n + 1);
  }

  patch(personId: string, change: { included?: boolean; value?: string | null }): void {
    const next: Partial<RowState> = {};
    if (change.included !== undefined) next.included = change.included;
    if (change.value !== undefined) next.value = change.value ?? '';
    this.state.update((s) => {
      const current: RowState = s[personId] ?? { included: true, value: '' };
      return { ...s, [personId]: { ...current, ...next } };
    });
  }

  /** Someone new: added to your people with a name and, if you have it, an email, then put in this group. */
  addPerson(event?: Event): void {
    event?.preventDefault();
    if (!this.newName().trim() && !this.newEmail().trim()) return;
    const parsed = personInput(this.newName(), this.newEmail());
    if ('error' in parsed) {
      this.memberError.set(parsed.error);
      return;
    }
    this.memberError.set(null);
    this.addingPerson.set(true);
    this.api
      .createPerson(parsed.value)
      .pipe(switchMap((person) => this.api.addMember(this.group().id, person.id)))
      .subscribe({
        next: (g) => {
          this.groupChanged.emit(g);
          this.newName.set('');
          this.newEmail.set('');
          this.addingPerson.set(false);
        },
        error: (e) => {
          this.memberError.set(errorMessage(e));
          this.addingPerson.set(false);
        },
      });
  }

  /**
   * Sends what is on screen. The server (or, for a guest, the calculator) works out each person's share from it, so a
   * preview that has gone stale cannot be saved: nothing here carries the preview's numbers.
   */
  save(event: Event): void {
    event.preventDefault();
    const plan = this.plan();
    if (this.problem() || 'problem' in plan) return;
    this.error.set(null);
    this.saving.set(true);
    const body: ExpenseInput = {
      description: this.description().trim(),
      amountMinor: plan.amountMinor,
      paidByPersonId: this.paidBy(),
      splitType: this.splitType(),
      date: this.date(),
      splits: plan.splits,
    };
    const existing = this.expense();
    (existing ? this.api.updateExpense(this.group().id, existing.id, { ...body, version: existing.version }) : this.api.createExpense(this.group().id, body)).subscribe({
      next: () => this.saved.emit(),
      error: (e) => {
        this.error.set(errorMessage(e));
        this.saving.set(false);
      },
    });
  }
}
