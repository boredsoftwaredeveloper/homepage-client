import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { GroupsStore } from './groups-store';
import { GuestSummary, countsText, summarize, toLedgerExport } from './guest-export';
import { GuestLedger } from './guest-ledger';
import { HostContext } from './host-context';
import { HttpBackend } from './http-backend';
import { ImportResult, Me, MeUpdate } from './models';
import { Nav } from './nav';

/** What a guest is called until they choose a name: the ledger's own start value. */
const UNTOUCHED_LABEL = 'You';

const STAYS = 'Your guest data is still in this tab.';

/**
 * What a person is told when the import does not go through, by the server's status. The sentences are fixed: the server's
 * own message is never shown, so nothing that was typed (a name, an email, a description) can come back in one.
 */
const REFUSALS: Record<number, string> = {
  400: `The server didn’t accept this guest data. ${STAYS} You can discard it.`,
  401: `Your session has expired. Sign in again to keep this. ${STAYS}`,
  409: `Your account has no room for all of this. ${STAYS} Delete something from your account and try again, or discard it.`,
  413: `This guest data is too big to move in one go. ${STAYS} Sign out and delete some of it, or discard it.`,
  429: `Too many requests right now. ${STAYS} Wait a moment, then try again.`,
};
// A server error or a dropped connection can come after the server took the import (there is no idempotency key), so this one does not say it failed.
const NOT_DONE = `We couldn’t confirm that this went through. ${STAYS} If your groups already show it, discard it here; otherwise try again.`;
const PROFILE_NOT_KEPT = 'Your name and default currency weren’t carried over: set them in Profile.';

const refusal = (e: unknown): string => REFUSALS[e instanceof HttpErrorResponse ? e.status : 0] ?? NOT_DONE;

/**
 * What the guest chose for themselves, as the body of PUT /me, or null when they chose nothing. The contract wants both
 * fields, so the one the guest left alone is the account's own (`fallbackCurrency`: its default currency, or the host's).
 */
function chosenProfile(guest: Me, account: Me, fallbackCurrency: string): MeUpdate | null {
  const named = guest.label !== UNTOUCHED_LABEL;
  if (!named && guest.defaultCurrency === null) return null;
  return { label: named ? guest.label : account.label, defaultCurrency: guest.defaultCurrency ?? fallbackCurrency };
}

/**
 * Moves a guest's ledger into the account after they sign in. Nothing is automatic: the widget says what the tab holds and the
 * person chooses. Keeping it sends the whole ledger as one import, and only once the server has taken it is the tab cleared,
 * so it cannot be imported twice. One instance per widget element: a popup opened again starts from the tab as it is.
 */
@Injectable()
export class GuestHandoff {
  private readonly ledger = inject(GuestLedger);
  private readonly backend = inject(HttpBackend);
  private readonly ctx = inject(HostContext);
  private readonly store = inject(GroupsStore);
  private readonly nav = inject(Nav);

  /** What the tab holds that is worth keeping. Null when there is nothing, or once it was kept or discarded. */
  readonly pending = signal<GuestSummary | null>(summarize(this.ledger.data));
  readonly working = signal(false);
  /** Why the last attempt to keep it failed. */
  readonly failure = signal<string | null>(null);
  /** What was kept, in words. */
  readonly kept = signal<string | null>(null);

  keep(): void {
    const account = this.ctx.me();
    if (!this.pending() || !account || this.working()) return;
    this.working.set(true);
    this.failure.set(null);
    const profile = chosenProfile(this.ledger.me(), account, this.ctx.newGroupCurrency());
    this.backend.importLedger(toLedgerExport(this.ledger.data)).subscribe({
      next: (result) => this.imported(result, profile),
      error: (e: unknown) => {
        this.failure.set(refusal(e));
        this.working.set(false);
      },
    });
  }

  /** Forgets this tab's guest data without sending it anywhere. */
  discard(): void {
    if (this.working()) return;
    this.clear();
    this.failure.set(null);
  }

  private clear(): void {
    this.ledger.reset();
    this.pending.set(null);
  }

  private imported(result: ImportResult, profile: MeUpdate | null): void {
    this.clear();
    const counts = countsText({
      people: result.peopleCreated,
      groups: result.groupsCreated,
      expenses: result.expensesCreated,
      payments: result.settlementsCreated,
    });
    const kept = `Kept in your account: ${counts}.`;
    if (!profile) {
      this.done(kept);
      return;
    }
    this.backend.updateMe(profile).subscribe({
      next: (me) => {
        this.ctx.me.set(me);
        this.done(kept);
      },
      error: () => this.done(`${kept} ${PROFILE_NOT_KEPT}`),
    });
  }

  /** The data is in the account: show it, starting from Home. */
  private done(sentence: string): void {
    this.kept.set(sentence);
    this.working.set(false);
    this.store.load();
    this.nav.toTab('home');
  }
}
