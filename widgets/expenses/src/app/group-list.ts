import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { GroupCreate } from './group-create';
import { GroupsStore } from './groups-store';
import { GroupDetail } from './models';
import { MoneyPipe } from './money.pipe';
import { Nav } from './nav';
import { hueOf } from './util';

type Filter = 'all' | 'owe' | 'owed' | 'settled';

/** The Groups tab's list: search, filter, and a button to start a new group. */
@Component({
  selector: 'sw-group-list',
  imports: [MoneyPipe, GroupCreate, FormsModule],
  template: `
    <div class="sw-bar">
      <h1 class="sw-title">Groups</h1>
      <button type="button" class="sw-btn sw-btn-primary" (click)="creating.set(true)">+ New group</button>
    </div>

    @if (store.error()) {
      <p class="sw-alert" role="alert">
        {{ store.error() }} <button type="button" class="sw-link" (click)="store.load()">Try again</button>
      </p>
    }

    @if (store.groups(); as all) {
      @if (all.length === 0) {
        <div class="sw-empty">
          <p class="sw-empty-title">No groups yet</p>
          <p class="sw-muted">Create a group, add the people you split with, and start tracking who paid for what.</p>
          <button type="button" class="sw-btn sw-btn-primary" (click)="creating.set(true)">Create your first group</button>
        </div>
      } @else {
        <input class="sw-input sw-search" type="search" placeholder="Search groups" aria-label="Search groups" [ngModel]="query()" (ngModelChange)="query.set($event)" />
        <div class="sw-seg sw-seg-wrap sw-filter" role="group" aria-label="Filter groups">
          @for (f of filters; track f.id) {
            <button type="button" class="sw-seg-btn" [class.sw-on]="filter() === f.id" [attr.aria-pressed]="filter() === f.id" (click)="filter.set(f.id)">{{ f.label }}</button>
          }
        </div>

        @if (visible().length === 0) {
          <div class="sw-empty sw-empty-tight"><p class="sw-muted">No groups match.</p></div>
        } @else {
          <ul class="sw-ledger">
            @for (g of visible(); track g.id) {
              <li [class.sw-selected]="nav.groupId() === g.id">
                <button type="button" class="sw-row" [attr.aria-current]="nav.groupId() === g.id ? 'true' : null" (click)="nav.toGroup(g.id)">
                  <span class="sw-tile sw-tile-sm" [style.--h]="hue(g.name)" aria-hidden="true">{{ g.name.charAt(0).toUpperCase() }}</span>
                  <span class="sw-row-main">
                    <span class="sw-row-title">{{ g.name }}</span>
                    <span class="sw-muted">{{ g.memberCount }} {{ g.memberCount === 1 ? 'person' : 'people' }}</span>
                  </span>
                  <span class="sw-row-side">
                    @if (g.myBalanceMinor > 0) {
                      <span class="sw-pill sw-pill-pos">you are owed {{ g.myBalanceMinor | money: g.currency }}</span>
                    } @else if (g.myBalanceMinor < 0) {
                      <span class="sw-pill sw-pill-neg">you owe {{ g.myBalanceMinor | money: g.currency }}</span>
                    } @else {
                      <span class="sw-muted">settled up</span>
                    }
                  </span>
                </button>
              </li>
            }
          </ul>
        }
      }
    } @else if (!store.error()) {
      <p class="sw-muted" role="status">Loading your groups…</p>
    }

    @if (creating()) {
      <sw-group-create (closed)="creating.set(false)" (created)="onCreated($event)" />
    }
  `,
})
export class GroupList {
  readonly store = inject(GroupsStore);
  readonly nav = inject(Nav);

  readonly creating = signal(false);
  readonly query = signal('');
  readonly filter = signal<Filter>('all');
  readonly filters: { id: Filter; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'owe', label: 'You owe' },
    { id: 'owed', label: 'Owed' },
    { id: 'settled', label: 'Settled' },
  ];

  readonly visible = computed(() => {
    const q = this.query().trim().toLowerCase();
    const f = this.filter();
    return (this.store.groups() ?? []).filter(
      (g) =>
        (!q || g.name.toLowerCase().includes(q)) &&
        (f === 'all' || (f === 'owe' && g.myBalanceMinor < 0) || (f === 'owed' && g.myBalanceMinor > 0) || (f === 'settled' && g.myBalanceMinor === 0)),
    );
  });

  constructor() {
    this.store.ensureLoaded();
  }

  hue(key: string): number {
    return hueOf(key);
  }

  onCreated(group: GroupDetail): void {
    this.creating.set(false);
    this.store.load();
    this.nav.toGroup(group.id);
  }
}
