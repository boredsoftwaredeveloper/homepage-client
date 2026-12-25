import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, shareReplay, throwError } from 'rxjs';
import { GuestComputeRequest, GuestComputeResponse, GuestSplitRequest, GuestSplitResponse } from './contract';
import type { GuestState } from './guest-ledger';
import { HostContext } from './host-context';
import { apiUrl } from './ledger-backend';

export const CANT_CALCULATE = 'Can’t calculate right now. Try again.';
const TOO_MANY_REQUESTS = 'Too many requests. Wait a moment, then try again.';

/** How many answers to `/guest/split` are kept, so Save can reuse the preview's answer for the same expense. */
const SPLITS_KEPT = 10;

/** An empty ledger is valid. Sent when the widget opens, to wake the service before the first real call. */
const WARM_REQUEST: GuestComputeRequest = { selfRef: 'me', people: [], groups: [] };

/**
 * What the calculator is told about one expense: refs, a currency and integers. The fields are picked one by one, so
 * nothing else on the object it is built from (a name, a description) can ever reach the body.
 */
export function splitRequest(request: GuestSplitRequest): GuestSplitRequest {
  return {
    currency: request.currency,
    amountMinor: request.amountMinor,
    splitType: request.splitType,
    splits: request.splits.map((s) => ({ ref: s.ref, value: s.value ?? null })),
  };
}

/**
 * What the calculator is told about a whole ledger: refs, currencies and integers. Never a name, an email or a
 * description, and the fields are picked one by one so none can slip in.
 */
export function computeRequest(state: GuestState): GuestComputeRequest {
  return {
    selfRef: state.selfRef,
    people: state.people.map((p) => ({ ref: p.ref })),
    groups: state.groups.map((g) => ({
      ref: g.ref,
      currency: g.currency,
      memberRefs: [...g.memberRefs],
      expenses: state.expenses
        .filter((e) => e.groupRef === g.ref)
        .map((e) => ({
          paidByRef: e.paidByRef,
          amountMinor: e.amountMinor,
          splits: e.splits.map((s) => ({ ref: s.ref, owedMinor: s.owedMinor })),
        })),
      settlements: state.settlements
        .filter((s) => s.groupRef === g.ref)
        .map((s) => ({ fromRef: s.fromRef, toRef: s.toRef, amountMinor: s.amountMinor })),
    })),
  };
}

/**
 * A calculator failure in words a guest can act on, shaped like a server answer so the screens treat it as one. The
 * calculator's own message is kept when it refused the request itself (400, 413); being unreachable (reported as 503),
 * busy or failing is not something the guest did.
 */
function calculatorError(e: unknown): HttpErrorResponse {
  if (e instanceof HttpErrorResponse) {
    if (e.status === 429) return new HttpErrorResponse({ status: 429, error: { message: TOO_MANY_REQUESTS } });
    if (e.status >= 400 && e.status < 500 && e.status !== 408 && typeof e.error?.message === 'string') return e;
  }
  return new HttpErrorResponse({ status: (e instanceof HttpErrorResponse && e.status) || 503, error: { message: CANT_CALCULATE } });
}

/**
 * The two anonymous calculators that do every sum for a guest, and for the expense form's preview in any mode. They
 * store nothing and see no names. `compute` answers for the whole ledger, once per ledger version, however many
 * screens ask.
 */
@Injectable({ providedIn: 'root' })
export class GuestCalculator {
  private readonly http = inject(HttpClient);
  private readonly ctx = inject(HostContext);

  private computed: { version: number; result: Observable<GuestComputeResponse> } | null = null;
  private readonly splits = new Map<string, Observable<GuestSplitResponse>>();
  private warmed = false;

  /** The owed amount of every participant. The same expense asked twice is answered once. */
  split(request: GuestSplitRequest): Observable<GuestSplitResponse> {
    const body = splitRequest(request);
    const key = JSON.stringify(body);
    let result = this.splits.get(key);
    if (!result) {
      result = this.post<GuestSplitResponse>('/guest/split', body);
      this.splits.set(key, result);
      if (this.splits.size > SPLITS_KEPT) this.splits.delete(this.splits.keys().next().value as string);
    }
    return result;
  }

  /** Balances, simplified debts and totals for the whole ledger. Asked again for the same version, it is not sent again. */
  compute(state: GuestState): Observable<GuestComputeResponse> {
    if (this.computed?.version !== state.version) {
      this.computed = { version: state.version, result: this.post<GuestComputeResponse>('/guest/compute', computeRequest(state)) };
    }
    return this.computed.result;
  }

  /** Wakes the service (a cold start can take seconds). Once; a failure is not worth reporting. */
  warm(): void {
    if (this.warmed) return;
    this.warmed = true;
    this.http.post(this.url('/guest/compute'), WARM_REQUEST).subscribe({ error: () => undefined });
  }

  private url(path: string): string {
    return apiUrl(this.ctx.apiBaseUrl(), path);
  }

  /** Shared by everyone who asks while it is in flight and kept once answered. A failure is not kept: the next ask tries again. */
  private post<T>(path: string, body: unknown): Observable<T> {
    return this.http.post<T>(this.url(path), body).pipe(
      catchError((e: unknown) => throwError(() => calculatorError(e))),
      shareReplay({ bufferSize: 1, refCount: false }),
    );
  }
}
