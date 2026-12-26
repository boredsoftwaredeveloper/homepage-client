import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api } from './api';
import { Modal } from './modal';
import { PersonRef, Transfer } from './models';
import { amountProblem, formatMinor, parseMinor } from './money';
import { Person } from './person';
import { DATE_WINDOW, errorMessage, personOf, todayIso } from './util';

@Component({
  selector: 'sw-settle-dialog',
  imports: [FormsModule, Modal, Person],
  template: `
    <sw-modal title="Record a payment" (closed)="closed.emit()">
      <form ngNoForm class="sw-form" (submit)="save($event)">
        <p class="sw-settle-line">
          <sw-person [user]="from()" />
          <span class="sw-muted">paid</span>
          <sw-person [user]="to()" />
        </p>
        <label class="sw-field">
          <span>Amount ({{ currency() }})</span>
          <input class="sw-input" type="text" inputmode="decimal" autocomplete="off" [ngModel]="amount()" (ngModelChange)="amount.set($event)" />
        </label>
        <label class="sw-field">
          <span>Date</span>
          <input class="sw-input" type="date" [attr.min]="dates.min" [attr.max]="dates.max" [ngModel]="date()" (ngModelChange)="date.set($event)" />
        </label>
        <p class="sw-hint">This only records a payment that already happened. No money moves through the app.</p>
        @if (error()) {
          <p class="sw-alert" role="alert">{{ error() }}</p>
        }
        <div class="sw-actions">
          <button type="button" class="sw-btn" (click)="closed.emit()">Cancel</button>
          <button type="submit" class="sw-btn sw-btn-primary" [disabled]="saving()">{{ saving() ? 'Saving…' : 'Record payment' }}</button>
        </div>
      </form>
    </sw-modal>
  `,
})
export class SettleDialog implements OnInit {
  private readonly api = inject(Api);

  readonly groupId = input.required<string>();
  readonly currency = input.required<string>();
  readonly transfer = input.required<Transfer>();
  /** The group's members, to put a name to each id. */
  readonly members = input.required<PersonRef[]>();
  readonly closed = output<void>();
  readonly saved = output<void>();

  readonly from = computed(() => personOf(this.members(), this.transfer().fromPersonId));
  readonly to = computed(() => personOf(this.members(), this.transfer().toPersonId));

  readonly amount = signal('');
  readonly date = signal(todayIso());
  readonly dates = DATE_WINDOW;
  readonly error = signal<string | null>(null);
  readonly saving = signal(false);

  ngOnInit(): void {
    // Pre-fill with the suggested amount.
    this.amount.set(formatMinor(this.transfer().amountMinor, this.currency()));
  }

  save(event: Event): void {
    event.preventDefault();
    const text = this.amount();
    const amountMinor = parseMinor(text, this.currency());
    if (amountMinor === null || amountMinor <= 0) {
      this.error.set(amountMinor === null && text.trim() ? amountProblem(text, this.currency()) : 'Enter an amount greater than zero.');
      return;
    }
    if (!this.date()) {
      this.error.set('Pick a date.');
      return;
    }
    this.error.set(null);
    this.saving.set(true);
    const t = this.transfer();
    this.api
      .createSettlement(this.groupId(), { fromPersonId: t.fromPersonId, toPersonId: t.toPersonId, amountMinor, date: this.date() })
      .subscribe({
        next: () => this.saved.emit(),
        error: (e) => {
          this.error.set(errorMessage(e));
          this.saving.set(false);
        },
      });
  }
}
