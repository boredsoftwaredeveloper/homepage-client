import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api } from './api';
import { Friend } from './models';
import { MoneyPipe } from './money.pipe';
import { Nav } from './nav';
import { Person } from './person';
import { displayName, errorMessage } from './util';

type Filter = 'all' | 'owe-you' | 'you-owe' | 'settled';

/** Everyone you share a group with, and where you stand with each of them. */
@Component({
  selector: 'sw-friends',
  imports: [MoneyPipe, Person, FormsModule],
  template: `
    <div class="sw-bar"><h1 class="sw-title">Friends</h1></div>

    @if (error()) {
      <p class="sw-alert" role="alert">{{ error() }} <button type="button" class="sw-link" (click)="load()">Try again</button></p>
    }

    @if (friends(); as all) {
      @if (all.length === 0) {
        <div class="sw-empty">
          <p class="sw-empty-title">No friends yet</p>
          <p class="sw-muted">People you share a group with appear here, with what you owe each other.</p>
          <button type="button" class="sw-btn sw-btn-primary" (click)="nav.toGroups()">Go to groups</button>
        </div>
      } @else {
        <div class="sw-cards">
          @for (t of totals(); track t.currency) {
            <div class="sw-card sw-card-pos"><span class="sw-card-label">You are owed · {{ t.currency }}</span><span class="sw-card-value sw-num">{{ t.owed | money: t.currency }}</span></div>
            <div class="sw-card" [class.sw-card-neg]="t.owe > 0"><span class="sw-card-label">You owe · {{ t.currency }}</span><span class="sw-card-value sw-num">{{ t.owe | money: t.currency }}</span></div>
          }
        </div>

        <input class="sw-input sw-search" type="search" placeholder="Search friends" aria-label="Search friends" [ngModel]="query()" (ngModelChange)="query.set($event)" />
        <div class="sw-seg sw-filter" role="group" aria-label="Filter friends">
          @for (f of filters; track f.id) {
            <button type="button" class="sw-seg-btn" [class.sw-on]="filter() === f.id" [attr.aria-pressed]="filter() === f.id" (click)="filter.set(f.id)">{{ f.label }}</button>
          }
        </div>

        @if (visible().length === 0) {
          <div class="sw-empty sw-empty-tight"><p class="sw-muted">No one matches.</p></div>
        } @else {
          <ul class="sw-ledger">
            @for (f of visible(); track f.user.id) {
              <li>
                <button type="button" class="sw-row" [attr.aria-expanded]="open() === f.user.id" (click)="toggle(f.user.id)">
                  <sw-person [user]="f.user" />
                  <span class="sw-row-main"></span>
                  <span class="sw-row-side">
                    @for (b of nonZero(f); track b.currency) {
                      @if (b.net > 0) {
                        <span class="sw-pill sw-pill-pos">owes you {{ b.net | money: b.currency }}</span>
                      } @else {
                        <span class="sw-pill sw-pill-neg">you owe {{ b.net | money: b.currency }}</span>
                      }
                    } @empty {
                      <span class="sw-muted">settled up</span>
                    }
                  </span>
                </button>
                @if (open() === f.user.id) {
                  <div class="sw-detail sw-detail-friend">
                    <p class="sw-hint sw-hint-first">{{ f.user.email }} · {{ f.groups.length }} shared {{ f.groups.length === 1 ? 'group' : 'groups' }}</p>
                    <ul class="sw-detail-list">
                      @for (g of f.groups; track g.groupId) {
                        <li>
                          <button type="button" class="sw-link" (click)="nav.toGroup(g.groupId)">{{ g.groupName }}</button>
                          <span class="sw-num" [class.sw-pos]="g.net > 0" [class.sw-neg]="g.net < 0">
                            @if (g.net > 0) { owes you {{ g.net | money: g.currency }} }
                            @else if (g.net < 0) { you owe {{ g.net | money: g.currency }} }
                            @else { settled }
                          </span>
                        </li>
                      }
                    </ul>
                  </div>
                }
              </li>
            }
          </ul>
        }
      }
    } @else if (!error()) {
      <p class="sw-muted" role="status">Loading friends…</p>
    }
  `,
})
export class Friends {
  private readonly api = inject(Api);
  readonly nav = inject(Nav);

  readonly friends = signal<Friend[] | null>(null);
  readonly error = signal<string | null>(null);
  readonly query = signal('');
  readonly filter = signal<Filter>('all');
  readonly open = signal<number | null>(null);
  readonly filters: { id: Filter; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'owe-you', label: 'Owe you' },
    { id: 'you-owe', label: 'You owe' },
    { id: 'settled', label: 'Settled' },
  ];

  /** Overall figures per currency, so we never add dollars to rupees. */
  readonly totals = computed(() => {
    const by = new Map<string, { currency: string; owed: number; owe: number }>();
    for (const f of this.friends() ?? []) {
      for (const b of f.balances) {
        const t = by.get(b.currency) ?? { currency: b.currency, owed: 0, owe: 0 };
        if (b.net > 0) t.owed += b.net;
        else t.owe += -b.net;
        by.set(b.currency, t);
      }
    }
    return [...by.values()].filter((t) => t.owed > 0 || t.owe > 0);
  });

  readonly visible = computed(() => {
    const q = this.query().trim().toLowerCase();
    const flt = this.filter();
    return (this.friends() ?? []).filter((f) => {
      const nets = f.balances.map((b) => b.net);
      const match =
        flt === 'all' ||
        (flt === 'owe-you' && nets.some((n) => n > 0)) ||
        (flt === 'you-owe' && nets.some((n) => n < 0)) ||
        (flt === 'settled' && nets.every((n) => n === 0));
      return match && (!q || displayName(f.user).toLowerCase().includes(q) || f.user.email.toLowerCase().includes(q));
    });
  });

  constructor() {
    this.load();
  }

  load(): void {
    this.error.set(null);
    this.api.friends().subscribe({
      next: (r) => this.friends.set(r),
      error: (e) => this.error.set(errorMessage(e)),
    });
  }

  nonZero(f: Friend) {
    return f.balances.filter((b) => b.net !== 0);
  }

  toggle(id: number): void {
    this.open.update((cur) => (cur === id ? null : id));
  }
}
