import { Component, computed, inject, input, output, signal } from '@angular/core';
import { HostContext } from './host-context';
import { GroupBalances, PersonRef, Transfer } from './models';
import { MoneyPipe } from './money.pipe';
import { Person } from './person';
import { personOf } from './util';

@Component({
  selector: 'sw-balances',
  imports: [MoneyPipe, Person],
  template: `
    <h2 class="sw-section sw-section-first">Where everyone stands</h2>
    <ul class="sw-diverge">
      @for (b of sorted(); track b.person.personId) {
        <li class="sw-diverge-row">
          <span class="sw-person"><sw-person [user]="b.person" /></span>
          <span class="sw-track" aria-hidden="true">
            <span class="sw-zero"></span>
            <span class="sw-fill" [class.sw-fill-pos]="b.netMinor > 0" [class.sw-fill-neg]="b.netMinor < 0" [style.width.%]="half(b.netMinor)"></span>
          </span>
          <span class="sw-diverge-amt">
            @if (b.netMinor > 0) {
              <span class="sw-num sw-pos" title="Gets back">+{{ b.netMinor | money: data().currency }}</span>
            } @else if (b.netMinor < 0) {
              <span class="sw-num sw-neg" title="Owes">−{{ b.netMinor | money: data().currency }}</span>
            } @else {
              <span class="sw-muted">settled</span>
            }
          </span>
        </li>
      }
    </ul>

    <div class="sw-bar sw-bar-spaced">
      <h2 class="sw-section">Settle up</h2>
      <div class="sw-seg" role="group" aria-label="How to show payments">
        <button type="button" class="sw-seg-btn" [class.sw-on]="simplify()" [attr.aria-pressed]="simplify()" (click)="simplify.set(true)">
          Simplified <span class="sw-seg-count">{{ data().simplified.length }}</span>
        </button>
        <button type="button" class="sw-seg-btn" [class.sw-on]="!simplify()" [attr.aria-pressed]="!simplify()" (click)="simplify.set(false)">
          Original <span class="sw-seg-count">{{ data().original.length }}</span>
        </button>
      </div>
    </div>
    <p class="sw-muted sw-summary" role="status">{{ summary() }}</p>

    @if (transfers().length === 0) {
      <div class="sw-empty sw-empty-tight"><p class="sw-empty-title">Everyone is settled up</p></div>
    } @else {
      <ul class="sw-ledger">
        @for (t of transfers(); track t.transfer.fromPersonId + '-' + t.transfer.toPersonId) {
          <li class="sw-transfer">
            <span class="sw-transfer-who">
              <sw-person [user]="t.from" />
              <span class="sw-muted sw-arrow"><span class="sw-sr">{{ t.from.personId === me()?.selfPersonId ? 'pay' : 'pays' }}</span><span aria-hidden="true">→</span></span>
              <sw-person [user]="t.to" />
            </span>
            <span class="sw-num">{{ t.transfer.amountMinor | money: data().currency }}</span>
            <button type="button" class="sw-btn" [class.sw-btn-primary]="t.from.personId === me()?.selfPersonId" (click)="settle.emit(t.transfer)">Record payment</button>
          </li>
        }
      </ul>
    }
  `,
})
export class Balances {
  private readonly ctx = inject(HostContext);
  readonly me = this.ctx.me;

  readonly data = input.required<GroupBalances>();
  /** The group's members, to put a name to each id. */
  readonly members = input.required<PersonRef[]>();
  readonly settle = output<Transfer>();

  readonly simplify = signal(true);

  /** The payments to show, as the server worked them out, each with the people it is between. */
  readonly transfers = computed(() =>
    (this.simplify() ? this.data().simplified : this.data().original).map((transfer) => ({
      transfer,
      from: personOf(this.members(), transfer.fromPersonId),
      to: personOf(this.members(), transfer.toPersonId),
    })),
  );

  /** Biggest creditor first, biggest debtor last. */
  readonly sorted = computed(() =>
    [...this.data().balances]
      .sort((a, b) => b.netMinor - a.netMinor)
      .map((b) => ({ netMinor: b.netMinor, person: personOf(this.members(), b.personId) })),
  );

  private readonly maxAbs = computed(() => Math.max(0, ...this.data().balances.map((b) => Math.abs(b.netMinor))));

  /** The bar grows from the centre line, so each side can use at most half the track. */
  half(netMinor: number): number {
    const max = this.maxAbs();
    return max === 0 ? 0 : (Math.abs(netMinor) / max) * 50;
  }

  readonly summary = computed(() => {
    const { simplified, original } = this.data();
    const plural = (n: number) => `${n} ${n === 1 ? 'payment' : 'payments'}`;
    if (original.length === 0) return 'No one owes anything right now.';
    if (this.simplify()) {
      return simplified.length < original.length
        ? `${plural(simplified.length)} settle${simplified.length === 1 ? 's' : ''} the whole group. Without simplifying it would take ${original.length}.`
        : `These ${plural(simplified.length)} are already the fewest needed.`;
    }
    return simplified.length < original.length
      ? `${plural(original.length)} based on who paid for whom. Switch to Simplified to bring it down to ${simplified.length}.`
      : `${plural(original.length)} based on who paid for whom. Simplifying wouldn’t reduce this.`;
  });
}
