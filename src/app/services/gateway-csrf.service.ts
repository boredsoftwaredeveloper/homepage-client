import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, shareReplay } from 'rxjs';
import { environment } from '../../environments/environment';
import { CsrfToken } from '../models/account.model';

/**
 * The gateway's CSRF token. Unsafe requests to the gateway need it in the header the server names (the matching
 * HttpOnly cookie is set by the browser). Kept in memory only; {@link refresh} fetches a new one after a rejection.
 */
@Injectable({ providedIn: 'root' })
export class GatewayCsrfService {
  private token$?: Observable<CsrfToken>;

  constructor(private readonly http: HttpClient) {}

  token(): Observable<CsrfToken> {
    if (!this.token$) {
      this.token$ = this.http
        .get<CsrfToken>(`${environment.apiGatewayUrl}/csrf`)
        .pipe(shareReplay(1));
    }
    return this.token$;
  }

  refresh(): Observable<CsrfToken> {
    this.token$ = undefined;
    return this.token();
  }
}
