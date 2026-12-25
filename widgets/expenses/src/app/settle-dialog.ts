import { Component, OnInit, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api } from './api';
import { Modal } from './modal';
import { Person } from './person';
import { Transfer } from './models';
import { currencyDigits, errorMessage, todayIso } from './util';

@Component({
  selector: 'sw-settle-dialog',
  imports: [FormsModule, Modal, Person],
  template: `
    <sw-modal title="Record a payment" (closed)="closed.emit()">
      <form ngNoForm class="sw-form" (submit)="save($event)">
        <p class="sw-settle-line">
          <sw-person [user]="transfer().from" />
          <span class="sw-muted">paid</span>
          <sw-person [user]="transfer().to" />
        </p>
        <label class="sw-field">
          <span>Amount ({{ currency() }})</span>
          <input class="sw-input" type="number" inputmode="decimal" min="0" [step]="step" [ngModel]="amount()" (ngModelChange)="amount.set($event)" />
        </label>
        <label class="sw-field">
          <span>Date</span>
          <input class="sw-input" type="date" [ngModel]="date()" (ngModelChange)="date.set($event)" />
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

  readonly groupId = input.required<number>();
  readonly currency = input.required<string>();
  readonly transfer = input.required<Transfer>();
  readonly closed = output<void>();
  readonly saved = output<void>();

  readonly amount = signal<number | null>(null);
  readonly date = signal(todayIso());
  readonly error = signal<string | null>(null);
  readonly saving = signal(false);

  ngOnInit(): void {
    // Pre-fill with the suggested amount.
    this.amount.set(this.transfer().amount);
  }

  get step(): string {
    return String(1 / 10 ** currencyDigits(this.currency()));
  }

  save(event: Event): void {
    event.preventDefault();
    const amount = Number(this.amount());
    if (!(amount > 0)) {
      this.error.set('Enter an amount greater than zero.');
      return;
    }
    this.error.set(null);
    this.saving.set(true);
    const t = this.transfer();
    this.api
      .createSettlement(this.groupId(), { fromEmail: t.from.email, toEmail: t.to.email, amount, date: this.date() })
      .subscribe({
        next: () => this.saved.emit(),
        error: (e) => {
          this.error.set(errorMessage(e));
          this.saving.set(false);
        },
      });
  }
}
