import { Component, computed, inject, signal } from '@angular/core';
import { Api } from './api';
import { HostContext } from './host-context';
import { ActivityItem } from './models';
import { MoneyPipe } from './money.pipe';
import { Nav } from './nav';
import { errorMessage, hueOf, shortDate, who } from './util';

type Filter = 'all' | 'EXPENSE' | 'PAYMENT';

/** The currency's own symbol ("₹", "$", "€"), or its code when the browser has none. */
export function currencySymbol(code: string): string {
  try {
    const parts = new Intl.NumberFormat('en', { style: 'currency', currency: code, currencyDisplay: 'narrowSymbol' }).formatToParts(0);
    return parts.find((part) => part.type === 'currency')?.value ?? code;
  } catch {
    return code;
  }
}

/** Every expense and recorded payment across all your groups, newest first. */
@Component({
  selector: 'sw-activity',
  imports: [MoneyPipe],
  template: `
    <div class="sw-bar"><h1 class="sw-title">Activity</h1></div>

    @if (error()) {
      <p class="sw-alert" role="alert">{{ error() }} <button type="button" class="sw-link" (click)="load()">Try again</button></p>
    }

    @if (items(); as all) {
      @if (all.length === 0) {
        <div class="sw-empty">
          <p class="sw-empty-title">Nothing yet</p>
          <p class="sw-muted">Expenses and payments from all your groups show up here.</p>
          <button type="button" class="sw-btn sw-btn-primary" (click)="nav.toGroups()">Go to groups</button>
        </div>
      } @else {
        <div class="sw-seg sw-filter sw-filter-activity" role="group" aria-label="Filter activity">
          @for (f of filters; track f.id) {
            <button type="button" class="sw-seg-btn" [class.sw-on]="filter() === f.id" [attr.aria-pressed]="filter() === f.id" (click)="filter.set(f.id)">{{ f.label }}</button>
          }
        </div>

        @for (day of days(); track day.date) {
          <h2 class="sw-section sw-day">{{ date(day.date) }}</h2>
          <ul class="sw-ledger">
            @for (a of day.items; track a.type + a.id) {
              <li>
                <button type="button" class="sw-row" (click)="nav.toGroup(a.groupId)">
                  <span class="sw-tile sw-tile-sm" [style.--h]="hue(a.groupName)" aria-hidden="true">{{ a.type === 'PAYMENT' ? symbol(a.currency) : a.groupName.charAt(0).toUpperCase() }}</span>
                  <span class="sw-row-main">
                    @if (a.type === 'EXPENSE') {
                      <span class="sw-row-title">{{ a.description }}</span>
                      <span class="sw-muted">{{ name(a.paidBy) }} paid {{ a.amountMinor | money: a.currency }} · {{ a.groupName }}</span>
                    } @else {
                      <span class="sw-row-title">{{ name(a.paidBy) }} paid {{ name(a.to!) }}</span>
                      <span class="sw-muted">Payment · {{ a.groupName }}</span>
                    }
                  </span>
                  <span class="sw-row-side">
                    @if (a.type === 'PAYMENT') {
                      <span class="sw-num">{{ a.amountMinor | money: a.currency }}</span>
                    } @else if (a.myPositionMinor === null) {
                      <span class="sw-muted">not involved</span>
                    } @else if (a.myPositionMinor > 0) {
                      <span class="sw-pill sw-pill-pos">you lent {{ a.myPositionMinor | money: a.currency }}</span>
                    } @else if (a.myPositionMinor < 0) {
                      <span class="sw-pill sw-pill-neg">you owe {{ a.myPositionMinor | money: a.currency }}</span>
                    } @else {
                      <span class="sw-muted">even</span>
                    }
                  </span>
                </button>
              </li>
            }
          </ul>
        }
        @if (days().length === 0) {
          <div class="sw-empty sw-empty-tight"><p class="sw-muted">Nothing matches this filter.</p></div>
        }
        @if (next()) {
          <button type="button" class="sw-btn" [disabled]="loadingMore()" (click)="showMore()">{{ loadingMore() ? 'Loading…' : 'Show more' }}</button>
        }
      }
    } @else if (!error()) {
      <p class="sw-muted" role="status">Loading activity…</p>
    }
  `,
})
export class Activity {
  private readonly api = inject(Api);
  private readonly me = inject(HostContext).me;
  readonly nav = inject(Nav);
  readonly symbol = currencySymbol;

  readonly items = signal<ActivityItem[] | null>(null);
  /** Where the next page starts, or null when everything is shown. */
  readonly next = signal<string | null>(null);
  readonly loadingMore = signal(false);
  readonly error = signal<string | null>(null);
  readonly filter = signal<Filter>('all');
  readonly filters: { id: Filter; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'EXPENSE', label: 'Expenses' },
    { id: 'PAYMENT', label: 'Payments' },
  ];

  /** Items grouped by their date, in the order the server sent them. */
  readonly days = computed(() => {
    const f = this.filter();
    const days: { date: string; items: ActivityItem[] }[] = [];
    for (const a of this.items() ?? []) {
      if (f !== 'all' && a.type !== f) continue;
      const last = days[days.length - 1];
      if (last && last.date === a.date) last.items.push(a);
      else days.push({ date: a.date, items: [a] });
    }
    return days;
  });

  constructor() {
    this.load();
  }

  load(): void {
    this.error.set(null);
    this.api.activity().subscribe({
      next: (page) => {
        this.items.set(page.items);
        this.next.set(page.nextBefore);
      },
      error: (e) => this.error.set(errorMessage(e)),
    });
  }

  showMore(): void {
    const before = this.next();
    if (!before) return;
    this.loadingMore.set(true);
    this.api.activity(before).subscribe({
      next: (page) => {
        this.items.update((list) => [...(list ?? []), ...page.items]);
        this.next.set(page.nextBefore);
        this.loadingMore.set(false);
      },
      error: (e) => {
        this.error.set(errorMessage(e));
        this.loadingMore.set(false);
      },
    });
  }

  name(u: ActivityItem['paidBy']): string {
    return who(u, this.me());
  }

  date(iso: string): string {
    return shortDate(iso);
  }

  hue(key: string): number {
    return hueOf(key);
  }
}
