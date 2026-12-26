import { Injectable, inject, signal } from '@angular/core';
import { Api } from './api';
import { CurrencyTotal, GroupSummary } from './models';
import { errorMessage } from './util';

/** The signed-in user's groups and totals, shared by the Home, Groups and People tabs so they stay in step. */
@Injectable({ providedIn: 'root' })
export class GroupsStore {
  private readonly api = inject(Api);

  readonly groups = signal<GroupSummary[] | null>(null);
  /** What you are owed and what you owe, per currency, as the server worked them out: never added up here. */
  readonly totals = signal<CurrencyTotal[]>([]);
  readonly error = signal<string | null>(null);

  load(): void {
    this.error.set(null);
    this.api.overview().subscribe({
      next: (overview) => {
        this.groups.set(overview.groups);
        this.totals.set(overview.totals.filter((t) => t.owedToMeMinor > 0 || t.iOweMinor > 0));
      },
      error: (e) => this.error.set(errorMessage(e)),
    });
  }

  /** Loads once; later calls are free. Use load() to force a refresh. */
  ensureLoaded(): void {
    if (this.groups() === null && !this.error()) this.load();
  }

  /** Forgets what was read, for when the mode changes and the next ledger is a different one. */
  reset(): void {
    this.groups.set(null);
    this.totals.set([]);
    this.error.set(null);
  }
}
