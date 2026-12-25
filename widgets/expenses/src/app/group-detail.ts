import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { forkJoin } from 'rxjs';
import { Api } from './api';
import { GroupsStore } from './groups-store';
import { Balances } from './balances';
import { ExpenseForm } from './expense-form';
import { GroupSettings } from './group-settings';
import { HostContext } from './host-context';
import { BalancesDto, ExpenseDto, GroupDetail as Group, SettlementDto, Transfer, UserDto } from './models';
import { MoneyPipe } from './money.pipe';
import { Nav } from './nav';
import { Person } from './person';
import { SettleDialog } from './settle-dialog';
import { EMAIL_RE, errorMessage, hueOf, shortDate, who } from './util';

type Tab = 'expenses' | 'balances' | 'members' | 'settings';
type TimelineItem =
  | { kind: 'expense'; date: string; key: string; expense: ExpenseDto }
  | { kind: 'payment'; date: string; key: string; payment: SettlementDto };

@Component({
  selector: 'sw-group-detail',
  imports: [FormsModule, Balances, ExpenseForm, GroupSettings, MoneyPipe, Person, SettleDialog],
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
          <span class="sw-card-label">Group spend</span>
          <span class="sw-card-value sw-num">{{ spend() | money: g.currency }}</span>
        </div>
        <div class="sw-card">
          <span class="sw-card-label">Payments to settle</span>
          <span class="sw-card-value sw-num">{{ balances()?.simplified?.length ?? 0 }}</span>
        </div>
      </div>

      <div class="sw-tabs" role="tablist">
        @for (t of tabs; track t.id) {
          <button type="button" role="tab" class="sw-tab" [class.sw-on]="tab() === t.id" [attr.aria-selected]="tab() === t.id" (click)="tab.set(t.id)">{{ t.label }}@if (t.id === 'expenses' && expenses().length) { <span class="sw-seg-count">{{ expenses().length }}</span> }</button>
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
                        <span class="sw-muted">{{ who(e.paidBy) }} paid {{ e.amount | money: g.currency }}</span>
                      </span>
                      <span class="sw-row-side">
                        @let p = position(e);
                        <span class="sw-num">{{ e.amount | money: g.currency }}</span>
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
                          @for (s of e.splits; track s.user.id) {
                            <li>
                              <sw-person [user]="s.user" />
                              <span class="sw-muted">{{ s.user.id === me()?.id ? 'owe' : 'owes' }}</span>
                              <span class="sw-num">{{ s.owed | money: g.currency }}</span>
                            </li>
                          }
                        </ul>
                        <p class="sw-hint">Added by {{ who(e.createdBy) }}. Split {{ splitLabel(e) }}.</p>
                        @if (canDelete(e)) {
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
                        }
                      </div>
                    }
                  </li>
                } @else {
                  @let pay = item.payment;
                  <li class="sw-payment">
                    <span class="sw-date">{{ date(pay.date) }}</span>
                    <span class="sw-row-main">
                      <span class="sw-row-title">{{ who(pay.from) }} paid {{ who(pay.to) }}</span>
                      <span class="sw-muted">Payment</span>
                    </span>
                    <span class="sw-num sw-pos">{{ pay.amount | money: g.currency }}</span>
                  </li>
                }
              }
            </ul>
          }
        }
        @case ('balances') {
          @if (balances(); as b) {
            <sw-balances [data]="b" (settle)="settling.set($event)" />
          } @else {
            <p class="sw-muted" role="status">Working out balances…</p>
          }
        }
        @case ('members') {
          <ul class="sw-ledger">
            @for (m of g.members; track m.id) {
              <li class="sw-member">
                <sw-person [user]="m" />
                <span class="sw-muted sw-member-email">{{ m.email }}</span>
                @if (isCreator() && m.id !== me()?.id) {
                  @if (removing() === m.id) {
                    <span class="sw-confirm" role="alert">
                      Remove {{ m.displayName || m.email }}?
                      <button type="button" class="sw-btn sw-btn-danger" (click)="removeMember(m.id)">Remove</button>
                      <button type="button" class="sw-btn" (click)="removing.set(null)">Keep</button>
                    </span>
                  } @else {
                    <button type="button" class="sw-link sw-link-danger" (click)="removing.set(m.id); memberError.set(null)">Remove</button>
                  }
                }
              </li>
            }
          </ul>
          <form ngNoForm class="sw-field sw-add-member" (submit)="addMember($event)">
            <label for="sw-add-email">Add someone by email</label>
            <div class="sw-inline">
              <input id="sw-add-email" class="sw-input" type="email" [ngModel]="newEmail()" (ngModelChange)="newEmail.set($event); memberError.set(null)" placeholder="name@company.com" />
              <button type="submit" class="sw-btn">Add person</button>
            </div>
            @if (memberError()) {
              <p class="sw-field-error" role="alert">{{ memberError() }}</p>
            }
            <p class="sw-hint">They don’t need to have used the app yet. The group shows up for them the first time they open it.</p>
          </form>
        }
        @case ('settings') {
          <sw-group-settings [group]="g" [hasMoney]="expenses().length > 0 || payments().length > 0" [isCreator]="isCreator()" (changed)="group.set($event)" (gone)="onGone()" />
        }
      }

      @if (adding()) {
        <sw-expense-form [group]="g" (closed)="adding.set(false)" (groupChanged)="group.set($event)" (saved)="onChanged(true)" />
      }
      @if (editing(); as x) {
        <sw-expense-form [group]="g" [expense]="x" (closed)="editing.set(null)" (groupChanged)="group.set($event)" (saved)="onEdited()" />
      }
      @if (settling(); as t) {
        <sw-settle-dialog [groupId]="g.id" [currency]="g.currency" [transfer]="t" (closed)="settling.set(null)" (saved)="onChanged(false)" />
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

  readonly groupId = input.required<number>();

  readonly tabs: { id: Tab; label: string }[] = [
    { id: 'balances', label: 'Balances' },
    { id: 'expenses', label: 'Expenses' },
    { id: 'members', label: 'People' },
    { id: 'settings', label: 'Settings' },
  ];
  readonly tab = signal<Tab>('balances');

  readonly group = signal<Group | null>(null);
  readonly expenses = signal<ExpenseDto[]>([]);
  readonly payments = signal<SettlementDto[]>([]);
  readonly balances = signal<BalancesDto | null>(null);
  readonly error = signal<string | null>(null);

  readonly adding = signal(false);
  readonly editing = signal<ExpenseDto | null>(null);
  readonly removing = signal<number | null>(null);
  readonly settling = signal<Transfer | null>(null);
  readonly open = signal<number | null>(null);
  readonly confirming = signal<number | null>(null);

  readonly newEmail = signal('');
  readonly memberError = signal<string | null>(null);

  readonly myNet = computed(() => {
    const id = this.me()?.id;
    return this.balances()?.balances.find((b) => b.user.id === id)?.net ?? 0;
  });

  readonly isCreator = computed(() => {
    const g = this.group();
    const id = this.me()?.id;
    return !!g && id !== undefined && g.createdBy.id === id;
  });

  readonly spend = computed(() => this.expenses().reduce((sum, e) => sum + e.amount, 0));

  /** Expenses and recorded payments in one newest-first list, like a ledger. */
  readonly timeline = computed<TimelineItem[]>(() => {
    const items: TimelineItem[] = [
      ...this.expenses().map((expense): TimelineItem => ({ kind: 'expense', date: expense.date, key: `e${expense.id}`, expense })),
      ...this.payments().map((payment): TimelineItem => ({ kind: 'payment', date: payment.date, key: `p${payment.id}`, payment })),
    ];
    return items.sort((a, b) => b.date.localeCompare(a.date) || b.key.localeCompare(a.key));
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
        this.expenses.set(r.expenses);
        this.payments.set(r.payments);
        this.balances.set(r.balances);
        this.store.load();
      },
      error: (e) => this.error.set(errorMessage(e)),
    });
  }

  onEdited(): void {
    this.editing.set(null);
    this.open.set(null);
    this.load();
  }

  /** The group was deleted, or you left it: it is no longer yours to look at. */
  onGone(): void {
    this.store.load();
    this.nav.toGroups();
  }

  removeMember(userId: number): void {
    this.api.removeMember(this.groupId(), userId).subscribe({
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

  who(u: UserDto): string {
    return who(u, this.me());
  }

  date(iso: string): string {
    return shortDate(iso);
  }

  /** What this expense means for you: positive you lent, negative you owe, zero not involved. */
  position(e: ExpenseDto): number {
    const me = this.me();
    if (!me) return 0;
    const myShare = e.splits.find((s) => s.user.id === me.id)?.owed ?? 0;
    const paid = e.paidBy.id === me.id ? e.amount : 0;
    return Math.round((paid - myShare) * 100) / 100;
  }

  splitLabel(e: ExpenseDto): string {
    return { EQUAL: 'equally', EXACT: 'by exact amounts', PERCENT: 'by percentage', SHARES: 'by shares' }[e.splitType];
  }

  canDelete(e: ExpenseDto): boolean {
    const id = this.me()?.id;
    return id === e.createdBy.id || id === e.paidBy.id;
  }

  toggle(id: number): void {
    this.open.update((cur) => (cur === id ? null : id));
    this.confirming.set(null);
  }

  remove(e: ExpenseDto): void {
    this.api.deleteExpense(this.groupId(), e.id).subscribe({
      next: () => {
        this.confirming.set(null);
        this.open.set(null);
        this.load();
      },
      error: (err) => this.error.set(errorMessage(err)),
    });
  }

  addMember(event: Event): void {
    event.preventDefault();
    const email = this.newEmail().trim().toLowerCase();
    if (!email) return;
    if (!EMAIL_RE.test(email)) {
      this.memberError.set(`“${email}” isn’t a valid email address.`);
      return;
    }
    this.api.addMember(this.groupId(), email).subscribe({
      next: (g) => {
        this.group.set(g);
        this.newEmail.set('');
        this.load();
      },
      error: (e) => this.memberError.set(errorMessage(e)),
    });
  }
}
