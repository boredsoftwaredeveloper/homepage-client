import { Component, computed, inject, input, output, signal } from '@angular/core';
import { HostContext } from './host-context';
import { BalancesDto, Transfer } from './models';
import { MoneyPipe } from './money.pipe';
import { Person } from './person';

@Component({
  selector: 'sw-balances',
  imports: [MoneyPipe, Person],
  template: `
    <h2 class="sw-section sw-section-first">Where everyone stands</h2>
    <ul class="sw-diverge">
      @for (b of sorted(); track b.user.id) {
        <li class="sw-diverge-row">
          <span class="sw-person"><sw-person [user]="b.user" /></span>
          <span class="sw-track" aria-hidden="true">
            <span class="sw-zero"></span>
            <span class="sw-fill" [class.sw-fill-pos]="b.net > 0" [class.sw-fill-neg]="b.net < 0" [style.width.%]="half(b.net)"></span>
          </span>
          <span class="sw-diverge-amt">
            @if (b.net > 0) {
              <span class="sw-num sw-pos" title="Gets back">+{{ b.net | money: data().currency }}</span>
            } @else if (b.net < 0) {
              <span class="sw-num sw-neg" title="Owes">−{{ b.net | money: data().currency }}</span>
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
        @for (t of transfers(); track t.from.id + '-' + t.to.id) {
          <li class="sw-transfer">
            <span class="sw-transfer-who">
              <sw-person [user]="t.from" />
              <span class="sw-muted sw-arrow"><span class="sw-sr">{{ t.from.id === me()?.id ? 'pay' : 'pays' }}</span><span aria-hidden="true">→</span></span>
              <sw-person [user]="t.to" />
            </span>
            <span class="sw-num">{{ t.amount | money: data().currency }}</span>
            <button type="button" class="sw-btn" [class.sw-btn-primary]="t.from.id === me()?.id" (click)="settle.emit(t)">Record payment</button>
          </li>
        }
      </ul>
    }
  `,
})
export class Balances {
  private readonly ctx = inject(HostContext);
  readonly me = this.ctx.me;

  readonly data = input.required<BalancesDto>();
  readonly settle = output<Transfer>();

  readonly simplify = signal(true);

  readonly transfers = computed(() => (this.simplify() ? this.data().simplified : this.data().original));

  /** Biggest creditor first, biggest debtor last. */
  readonly sorted = computed(() => [...this.data().balances].sort((a, b) => b.net - a.net));

  private readonly maxAbs = computed(() => Math.max(0, ...this.data().balances.map((b) => Math.abs(b.net))));

  /** The bar grows from the centre line, so each side can use at most half the track. */
  half(net: number): number {
    const max = this.maxAbs();
    return max === 0 ? 0 : (Math.abs(net) / max) * 50;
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
