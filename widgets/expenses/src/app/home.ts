import { Component, computed, inject, signal } from '@angular/core';
import { GroupCreate } from './group-create';
import { GroupsStore } from './groups-store';
import { HostContext } from './host-context';
import { GroupDetail } from './models';
import { MoneyPipe } from './money.pipe';
import { Nav } from './nav';
import { displayName, hueOf } from './util';

/** Landing tab: overall balance per currency, groups that need attention, quick actions. */
@Component({
  selector: 'sw-home',
  imports: [MoneyPipe, GroupCreate],
  template: `
    <div class="sw-bar">
      <h1 class="sw-title">Hi, {{ firstName() }}</h1>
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
          <p class="sw-empty-title">Welcome</p>
          <p class="sw-muted">Create a group, add people by email, and start tracking who paid for what.</p>
          <button type="button" class="sw-btn sw-btn-primary" (click)="creating.set(true)">Create your first group</button>
        </div>
      } @else {
        @for (t of store.totals(); track t.currency) {
          <div class="sw-balance" [class.sw-balance-pos]="t.owed > t.owe" [class.sw-balance-neg]="t.owe > t.owed">
            <div>
              <span class="sw-balance-label">overall balance · {{ t.currency }}</span>
              <span class="sw-balance-value sw-num">{{ t.owed - t.owe | money: t.currency }}</span>
              <span class="sw-balance-note">
                {{ t.owed === t.owe ? 'you’re all settled up' : t.owed > t.owe ? 'you are owed overall' : 'you owe overall' }}
              </span>
            </div>
            <div class="sw-balance-split">
              <span class="sw-pill sw-pill-pos">owed {{ t.owed | money: t.currency }}</span>
              <span class="sw-pill sw-pill-neg">you owe {{ t.owe | money: t.currency }}</span>
            </div>
          </div>
        } @empty {
          <div class="sw-balance sw-balance-pos">
            <div>
              <span class="sw-balance-label">overall balance</span>
              <span class="sw-balance-value sw-num">0.00</span>
              <span class="sw-balance-note">you’re all settled up</span>
            </div>
          </div>
        }

        <div class="sw-bar sw-bar-spaced">
          <h2 class="sw-section">Needs attention</h2>
          <button type="button" class="sw-link" (click)="nav.toGroups()">See all groups</button>
        </div>
        @if (attention().length === 0) {
          <div class="sw-empty sw-empty-tight"><p class="sw-empty-title">Nothing to settle</p><p class="sw-muted">Every group is settled up.</p></div>
        } @else {
          <ul class="sw-ledger sw-ledger-grid">
            @for (g of attention(); track g.id) {
              <li>
                <button type="button" class="sw-row" (click)="nav.toGroup(g.id)">
                  <span class="sw-tile sw-tile-sm" [style.--h]="hue(g.name)" aria-hidden="true">{{ g.name.charAt(0).toUpperCase() }}</span>
                  <span class="sw-row-main">
                    <span class="sw-row-title">{{ g.name }}</span>
                    <span class="sw-muted">{{ g.memberCount }} {{ g.memberCount === 1 ? 'person' : 'people' }}</span>
                  </span>
                  <span class="sw-row-side">
                    @if (g.myBalance > 0) {
                      <span class="sw-pill sw-pill-pos">you are owed {{ g.myBalance | money: g.currency }}</span>
                    } @else {
                      <span class="sw-pill sw-pill-neg">you owe {{ g.myBalance | money: g.currency }}</span>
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
export class Home {
  readonly store = inject(GroupsStore);
  readonly nav = inject(Nav);
  private readonly me = inject(HostContext).me;

  readonly creating = signal(false);

  readonly firstName = computed(() => {
    const me = this.me();
    return me ? displayName(me).split(' ')[0].split('@')[0] : '';
  });

  /** Groups where money is owed either way, biggest first. */
  readonly attention = computed(() =>
    (this.store.groups() ?? []).filter((g) => g.myBalance !== 0).sort((a, b) => Math.abs(b.myBalance) - Math.abs(a.myBalance)),
  );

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
