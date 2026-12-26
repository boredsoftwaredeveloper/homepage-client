import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { environment } from '../../environments/environment';

/** An empty ledger is a valid request to the anonymous calculator: there is nothing to work out, but answering it wakes labs-service. */
const EMPTY_LEDGER = { selfRef: 'me', people: [], groups: [] };

/**
 * Wakes labs-service before Hisab Barabar is opened, so the app does not wait for a cold start (about 20 seconds). Once per
 * page view. It goes through the portal's HttpClient, so the call carries the session cookie and the CSRF token that the
 * gateway wants even on this anonymous route. It never blocks, retries or shows anything: a failure only means a cold start.
 */
@Injectable({ providedIn: 'root' })
export class LabsWarmupService {
  private readonly http = inject(HttpClient);
  private warmed = false;

  warm(): void {
    if (this.warmed) return;
    this.warmed = true;
    this.http.post(`${environment.expenses.apiBase}/guest/compute`, EMPTY_LEDGER).subscribe({ error: () => undefined });
  }
}
