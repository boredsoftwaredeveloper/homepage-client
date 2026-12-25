import { Injectable, computed, inject, signal } from '@angular/core';
import { Api } from './api';
import { GroupSummary } from './models';
import { errorMessage } from './util';

/** The signed-in user's groups, shared by the Home and Groups tabs so both stay in step. */
@Injectable({ providedIn: 'root' })
export class GroupsStore {
  private readonly api = inject(Api);

  readonly groups = signal<GroupSummary[] | null>(null);
  readonly error = signal<string | null>(null);

  /** One summary per currency, so we never add dollars to rupees. */
  readonly totals = computed(() => {
    const byCurrency = new Map<string, { currency: string; owed: number; owe: number }>();
    for (const g of this.groups() ?? []) {
      const t = byCurrency.get(g.currency) ?? { currency: g.currency, owed: 0, owe: 0 };
      if (g.myBalance > 0) t.owed += g.myBalance;
      else t.owe += -g.myBalance;
      byCurrency.set(g.currency, t);
    }
    return [...byCurrency.values()].filter((t) => t.owed > 0 || t.owe > 0);
  });

  load(): void {
    this.error.set(null);
    this.api.groups().subscribe({
      next: (g) => this.groups.set(g),
      error: (e) => this.error.set(errorMessage(e)),
    });
  }

  /** Loads once; later calls are free. Use load() to force a refresh. */
  ensureLoaded(): void {
    if (this.groups() === null && !this.error()) this.load();
  }
}
