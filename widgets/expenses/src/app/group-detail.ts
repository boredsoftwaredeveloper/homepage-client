import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { forkJoin, of, switchMap } from 'rxjs';
import { Api } from './api';
import { GroupsStore } from './groups-store';
import { Balances } from './balances';
import { ExpenseForm } from './expense-form';
import { GroupSettings } from './group-settings';
import { HostContext } from './host-context';
import { Expense, GroupBalances, GroupDetail as Group, Person as PersonRecord, Settlement, Transfer } from './models';
import { MoneyPipe } from './money.pipe';
import { Nav } from './nav';
import { Person } from './person';
import { PersonFields, personInput } from './person-fields';
import { SettleDialog } from './settle-dialog';
import { errorMessage, hueOf, personOf, shortDate, who } from './util';

type Tab = 'expenses' | 'balances' | 'members' | 'settings';
type TimelineItem =
  | { kind: 'expense'; date: string; key: string; expense: Expense }
  | { kind: 'payment'; date: string; key: string; payment: Settlement };

@Component({
  selector: 'sw-group-detail',
  imports: [FormsModule, Balances, ExpenseForm, GroupSettings, MoneyPipe, Person, PersonFields, SettleDialog],
  template: `
    <button type="button" class="sw-link sw-back" (click)="nav.toGroups()">‹ All groups</button>

    @if (error()) {
      <p class="sw-alert" role="alert">
        {{ error() }} <button type="button" class="sw-link" (click)="load()">Try again</button>
      </p>
    }

    @if (group(); as g) {
      <header class="sw-bar">
        <div class="sw-heading">
          <span class="sw-tile" [style.--h]="hue(g.name)" aria-hidden="true">{{ g.name.charAt(0).toUpperCase() }}</span>
          <div>
            <h1 class="sw-title">{{ g.name }}</h1>
            <p class="sw-subtitle sw-muted">{{ g.members.length }} {{ g.members.length === 1 ? 'person' : 'people' }} · {{ g.currency }}</p>
          </div>
        </div>
      </header>

      <div class="sw-balance" [class.sw-balance-pos]="myNet() > 0" [class.sw-balance-neg]="myNet() < 0">
        <div>
          <span class="sw-balance-label">{{ myNet() < 0 ? 'you owe' : myNet() > 0 ? 'you are owed' : 'your balance' }}</span>
          <span class="sw-balance-value sw-num">{{ myNet() | money: g.currency }}</span>
          <span class="sw-balance-note">{{ myNet() === 0 ? 'you’re all settled up' : 'across everyone in this group' }}</span>
        </div>
        <button type="button" class="sw-btn sw-btn-primary" (click)="adding.set(true)">+ Add expense</button>
      </div>

      <div class="sw-cards">
        <div class="sw-card">
          <span class="sw-card-label">Payments to settle</span>
          <span class="sw-card-value sw-num">{{ balances()?.simplified?.length ?? 0 }}</span>
        </div>
      </div>

      <div class="sw-tabs" role="tablist">
        @for (t of tabs; track t.id) {
          <button type="button" role="tab" class="sw-tab" [class.sw-on]="tab() === t.id" [attr.aria-selected]="tab() === t.id" (click)="selectTab(t.id)">{{ t.label }}@if (t.id === 'expenses' && expenses().length) { <span class="sw-seg-count">{{ expenses().length }}{{ expensesNext() ? '+' : '' }}</span> }</button>
        }
      </div>

      @switch (tab()) {
        @case ('expenses') {
          @if (timeline().length === 0) {
            <div class="sw-empty">
              <p class="sw-empty-title">No expenses yet</p>
              <p class="sw-muted">Add the first one and choose who shares it.</p>
              <button type="button" class="sw-btn sw-btn-primary" (click)="adding.set(true)">Add expense</button>
            </div>
          } @else {
            <ul class="sw-ledger">
              @for (item of timeline(); track item.key) {
                @if (item.kind === 'expense') {
                  @let e = item.expense;
                  <li>
                    <button type="button" class="sw-row" [attr.aria-expanded]="open() === e.id" (click)="toggle(e.id)">
                      <span class="sw-date">{{ date(e.date) }}</span>
                      <span class="sw-row-main">
                        <span class="sw-row-title">{{ e.description }}</span>
                        <span class="sw-muted">{{ who(e.paidByPersonId) }} paid {{ e.amountMinor | money: g.currency }}</span>
                      </span>
                      <span class="sw-row-side">
                        @let p = position(e);
                        <span class="sw-num">{{ e.amountMinor | money: g.currency }}</span>
                        @if (p > 0) {
                          <span class="sw-pill sw-pill-pos">you lent {{ p | money: g.currency }}</span>
                        } @else if (p < 0) {
                          <span class="sw-pill sw-pill-neg">you owe {{ p | money: g.currency }}</span>
                        } @else {
                          <span class="sw-muted">not involved</span>
                        }
                      </span>
                    </button>
                    @if (open() === e.id) {
                      <div class="sw-detail">
                        <ul class="sw-detail-list">
                          @for (s of e.splits; track s.personId) {
                            <li>
                              <sw-person [user]="member(s.personId)" />
                              <span class="sw-muted">{{ s.personId === me()?.selfPersonId ? 'owe' : 'owes' }}</span>
                              <span class="sw-num">{{ s.owedMinor | money: g.currency }}</span>
                            </li>
                          }
                        </ul>
                        <p class="sw-hint">Split {{ splitLabel(e) }}.</p>
                        <button type="button" class="sw-link sw-link-gap" (click)="editing.set(e)">Edit expense</button>
                        @if (confirming() === e.id) {
                          <p class="sw-confirm" role="alert">
                            Delete this expense? Balances will update.
                            <button type="button" class="sw-btn sw-btn-danger" (click)="remove(e)">Delete expense</button>
                            <button type="button" class="sw-btn" (click)="confirming.set(null)">Keep it</button>
                          </p>
                        } @else {
                          <button type="button" class="sw-link sw-link-danger" (click)="confirming.set(e.id)">Delete expense</button>
                        }
                      </div>
                    }
                  </li>
                } @else {
                  @let pay = item.payment;
                  <li class="sw-payment">
                    <span class="sw-date">{{ date(pay.date) }}</span>
                    <span class="sw-row-main">
                      <span class="sw-row-title">{{ who(pay.fromPersonId) }} paid {{ who(pay.toPersonId) }}</span>
                      <span class="sw-muted">Payment</span>
                    </span>
                    <span class="sw-num sw-pos">{{ pay.amountMinor | money: g.currency }}</span>
                  </li>
                }
              }
            </ul>
          }
          @if (expensesNext() || paymentsNext()) {
            <button type="button" class="sw-btn" [disabled]="loadingMore()" (click)="showMore()">{{ loadingMore() ? 'Loading…' : 'Show more' }}</button>
          }
        }
        @case ('balances') {
          @if (balances(); as b) {
            <sw-balances [data]="b" [members]="g.members" (settle)="settling.set($event)" />
          } @else {
            <p class="sw-muted" role="status">Working out balances…</p>
          }
        }
        @case ('members') {
          <ul class="sw-ledger">
            @for (m of g.members; track m.personId) {
              <li class="sw-member">
                <sw-person [user]="m" [hint]="emailOf(m.personId)" />
                @if (m.personId !== me()?.selfPersonId) {
                  @if (removing() === m.personId) {
                    <span class="sw-confirm" role="alert">
                      Remove {{ m.name }}?
                      <button type="button" class="sw-btn sw-btn-danger" (click)="removeMember(m.personId)">Remove</button>
                      <button type="button" class="sw-btn" (click)="removing.set(null)">Keep</button>
                    </span>
                  } @else {
                    <button type="button" class="sw-link sw-link-danger" (click)="removing.set(m.personId); memberError.set(null)">Remove</button>
                  }
                }
              </li>
            }
          </ul>
          <div class="sw-form sw-add-member">
            <h2 class="sw-section sw-section-first">Add someone</h2>
            @if (available().length) {
              <form ngNoForm class="sw-inline" (submit)="addKnown($event)">
                <select class="sw-input" aria-label="Someone you already know" [ngModel]="pick()" (ngModelChange)="pick.set($event); memberError.set(null)">
                  <option value="">Someone you already know…</option>
                  @for (p of available(); track p.id) {
                    <option [value]="p.id">{{ p.name }}{{ p.emailMasked ? ' · ' + p.emailMasked : '' }}</option>
                  }
                </select>
                <button type="submit" class="sw-btn" [disabled]="!pick()">Add</button>
              </form>
            }
            <form ngNoForm class="sw-form" (submit)="addNew($event)">
              <sw-person-fields [(name)]="newName" [(email)]="newEmail" />
              <div class="sw-actions"><button type="submit" class="sw-btn">Add new person</button></div>
            </form>
            @if (memberError()) {
              <p class="sw-field-error" role="alert">{{ memberError() }}</p>
            }
          </div>
        }
        @case ('settings') {
          <sw-group-settings [group]="g" [hasMoney]="expenses().length > 0 || payments().length > 0" (changed)="group.set($event)" (gone)="onGone()" />
        }
      }

      @if (adding()) {
        <sw-expense-form [group]="g" (closed)="adding.set(false)" (groupChanged)="onGroupChanged($event)" (saved)="onChanged(true)" />
      }
      @if (editing(); as x) {
        <sw-expense-form [group]="g" [expense]="x" (closed)="editing.set(null)" (groupChanged)="onGroupChanged($event)" (saved)="onEdited()" />
      }
      @if (settling(); as t) {
        <sw-settle-dialog [groupId]="g.id" [currency]="g.currency" [transfer]="t" [members]="g.members" (closed)="settling.set(null)" (saved)="onChanged(false)" />
      }
    } @else if (!error()) {
      <p class="sw-muted" role="status">Loading group…</p>
    }
  `,
})
export class GroupDetail implements OnInit {
  private readonly api = inject(Api);
  private readonly store = inject(GroupsStore);
  private readonly ctx = inject(HostContext);
  readonly nav = inject(Nav);
  readonly me = this.ctx.me;

  readonly groupId = input.required<string>();

  readonly tabs: { id: Tab; label: string }[] = [
    { id: 'balances', label: 'Balances' },
    { id: 'expenses', label: 'Expenses' },
    { id: 'members', label: 'People' },
    { id: 'settings', label: 'Settings' },
  ];
  readonly tab = signal<Tab>('balances');

  readonly group = signal<Group | null>(null);
  readonly expenses = signal<Expense[]>([]);
  /** Where the next page of expenses starts, or null when they are all loaded. */
  readonly expensesNext = signal<string | null>(null);
  readonly payments = signal<Settlement[]>([]);
  readonly paymentsNext = signal<string | null>(null);
  readonly balances = signal<GroupBalances | null>(null);
  /** Everyone you have, for the masked emails and for adding someone you already know. Read when the People tab opens. */
  readonly people = signal<PersonRecord[] | null>(null);
  readonly error = signal<string | null>(null);
  readonly loadingMore = signal(false);

  readonly adding = signal(false);
  readonly editing = signal<Expense | null>(null);
  readonly removing = signal<string | null>(null);
  readonly settling = signal<Transfer | null>(null);
  readonly open = signal<string | null>(null);
  readonly confirming = signal<string | null>(null);

  readonly pick = signal('');
  readonly newName = signal('');
  readonly newEmail = signal('');
  readonly memberError = signal<string | null>(null);

  readonly myNet = computed(() => {
    const id = this.me()?.selfPersonId;
    return this.balances()?.balances.find((b) => b.personId === id)?.netMinor ?? 0;
  });

  /** People you have who are not in this group yet. */
  readonly available = computed(() => {
    const inGroup = new Set(this.group()?.members.map((m) => m.personId));
    return (this.people() ?? []).filter((p) => !p.isSelf && !inGroup.has(p.id));
  });

  /**
   * While a list has more pages to load, nothing older than the oldest date it reaches is shown: below that, an older
   * payment (or expense) of the other list could be missing between the ones on screen.
   */
  private readonly horizon = computed(() => {
    const reach: string[] = [];
    const expenses = this.expenses();
    const payments = this.payments();
    if (this.expensesNext() && expenses.length) reach.push(expenses[expenses.length - 1].date);
    if (this.paymentsNext() && payments.length) reach.push(payments[payments.length - 1].date);
    return reach.reduce((newest, date) => (date > newest ? date : newest), '');
  });

  /** Expenses and recorded payments in one newest-first list, like a ledger. */
  readonly timeline = computed<TimelineItem[]>(() => {
    const horizon = this.horizon();
    const items: TimelineItem[] = [
      ...this.payments().map((payment): TimelineItem => ({ kind: 'payment', date: payment.date, key: `p${payment.id}`, payment })),
      ...this.expenses().map((expense): TimelineItem => ({ kind: 'expense', date: expense.date, key: `e${expense.id}`, expense })),
    ];
    return items.filter((i) => i.date >= horizon).sort((a, b) => b.date.localeCompare(a.date));
  });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.error.set(null);
    const id = this.groupId();
    forkJoin({
      group: this.api.group(id),
      expenses: this.api.expenses(id),
      payments: this.api.settlements(id),
      balances: this.api.balances(id),
    }).subscribe({
      next: (r) => {
        this.group.set(r.group);
        this.expenses.set(r.expenses.items);
        this.expensesNext.set(r.expenses.nextBefore);
        this.payments.set(r.payments.items);
        this.paymentsNext.set(r.payments.nextBefore);
        this.balances.set(r.balances);
        this.store.load();
      },
      error: (e) => this.error.set(errorMessage(e)),
    });
  }

  /** The next page of whichever list has more. */
  showMore(): void {
    const id = this.groupId();
    const expensesBefore = this.expensesNext();
    const paymentsBefore = this.paymentsNext();
    this.loadingMore.set(true);
    forkJoin({
      expenses: expensesBefore ? this.api.expenses(id, expensesBefore) : of(null),
      payments: paymentsBefore ? this.api.settlements(id, paymentsBefore) : of(null),
    }).subscribe({
      next: ({ expenses, payments }) => {
        if (expenses) {
          this.expenses.update((list) => [...list, ...expenses.items]);
          this.expensesNext.set(expenses.nextBefore);
        }
        if (payments) {
          this.payments.update((list) => [...list, ...payments.items]);
          this.paymentsNext.set(payments.nextBefore);
        }
        this.loadingMore.set(false);
      },
      error: (e) => {
        this.loadingMore.set(false);
        this.error.set(errorMessage(e));
      },
    });
  }

  selectTab(tab: Tab): void {
    this.tab.set(tab);
    if (tab === 'members') this.ensurePeople();
  }

  private ensurePeople(): void {
    if (this.people() !== null) return;
    this.api.people().subscribe({
      next: (p) => this.people.set(p),
      error: (e) => this.memberError.set(errorMessage(e)),
    });
  }

  onEdited(): void {
    this.editing.set(null);
    this.open.set(null);
    this.load();
  }

  /** Someone was added to the group from inside the expense form. */
  onGroupChanged(group: Group): void {
    this.group.set(group);
    this.people.set(null);
    if (this.tab() === 'members') this.ensurePeople();
  }

  /** The group was deleted: it is no longer there to look at. */
  onGone(): void {
    this.store.load();
    this.nav.toGroups();
  }

  removeMember(personId: string): void {
    this.api.removeMember(this.groupId(), personId).subscribe({
      next: () => {
        this.removing.set(null);
        this.load();
      },
      error: (e) => {
        this.removing.set(null);
        this.memberError.set(errorMessage(e));
      },
    });
  }

  onChanged(expenseAdded: boolean): void {
    this.adding.set(false);
    this.settling.set(null);
    if (expenseAdded) this.tab.set('expenses');
    this.load();
  }

  hue(key: string): number {
    return hueOf(key);
  }

  member(personId: string) {
    return personOf(this.group()?.members ?? [], personId);
  }

  who(personId: string): string {
    return who(this.member(personId), this.me());
  }

  emailOf(personId: string): string | undefined {
    return this.people()?.find((p) => p.id === personId)?.emailMasked;
  }

  date(iso: string): string {
    return shortDate(iso);
  }

  /** What this expense means for you: positive you lent, negative you owe, zero not involved. What you paid minus your own share. */
  position(e: Expense): number {
    const id = this.me()?.selfPersonId;
    if (!id) return 0;
    const myShare = e.splits.find((s) => s.personId === id)?.owedMinor ?? 0;
    return (e.paidByPersonId === id ? e.amountMinor : 0) - myShare;
  }

  splitLabel(e: Expense): string {
    return { EQUAL: 'equally', EXACT: 'by exact amounts', PERCENT: 'by percentage', SHARES: 'by shares' }[e.splitType];
  }

  toggle(id: string): void {
    this.open.update((cur) => (cur === id ? null : id));
    this.confirming.set(null);
  }

  remove(e: Expense): void {
    this.api.deleteExpense(this.groupId(), e.id).subscribe({
      next: () => {
        this.confirming.set(null);
        this.open.set(null);
        this.load();
      },
      error: (err) => this.error.set(errorMessage(err)),
    });
  }

  /** Someone you already know, put in this group. */
  addKnown(event: Event): void {
    event.preventDefault();
    const personId = this.pick();
    if (!personId) return;
    this.api.addMember(this.groupId(), personId).subscribe({
      next: (g) => {
        this.group.set(g);
        this.pick.set('');
        this.load();
      },
      error: (e) => this.memberError.set(errorMessage(e)),
    });
  }

  /** Someone new: added to your people with a name and, if you have it, an email, then put in this group. */
  addNew(event: Event): void {
    event.preventDefault();
    if (!this.newName().trim() && !this.newEmail().trim()) return;
    const parsed = personInput(this.newName(), this.newEmail());
    if ('error' in parsed) {
      this.memberError.set(parsed.error);
      return;
    }
    this.memberError.set(null);
    this.api
      .createPerson(parsed.value)
      .pipe(
        switchMap((person) => {
          this.people.update((list) => (list ? [person, ...list] : list));
          return this.api.addMember(this.groupId(), person.id);
        }),
      )
      .subscribe({
        next: (g) => {
          this.group.set(g);
          this.newName.set('');
          this.newEmail.set('');
          this.load();
        },
        error: (e) => this.memberError.set(errorMessage(e)),
      });
  }
}
