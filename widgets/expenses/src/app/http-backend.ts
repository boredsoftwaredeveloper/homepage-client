import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import {
  ActivityItem,
  Expense,
  ExpenseInput,
  ExpenseUpdate,
  GroupBalances,
  GroupCreate,
  GroupDetail,
  GroupUpdate,
  GuestSplitRequest,
  GuestSplitResponse,
  ImportResult,
  LedgerExport,
  Me,
  MeUpdate,
  Overview,
  Page,
  PeopleBalances,
  Person,
  PersonInput,
  Settlement,
  SettlementInput,
} from './models';
import { splitRequest } from './guest-calculator';
import { HostContext } from './host-context';
import { LedgerBackend, MAX_PAGE_SIZE, PAGE_SIZE, apiUrl, loadAll } from './ledger-backend';

/** An id goes into a path as one segment, whatever it contains. */
const seg = encodeURIComponent;

function paged(path: string, limit: number, before?: string): string {
  return `${path}?limit=${limit}${before ? `&before=${encodeURIComponent(before)}` : ''}`;
}

/**
 * The signed-in ledger: the owner's own people, groups, expenses and payments, kept by the API. Credentials and the
 * CSRF header are added by auth.interceptor. Edits are PUT; the contract has no PATCH.
 */
@Injectable({ providedIn: 'root' })
export class HttpBackend implements LedgerBackend {
  private readonly http = inject(HttpClient);
  private readonly ctx = inject(HostContext);

  private url(path: string): string {
    return apiUrl(this.ctx.apiBaseUrl(), path);
  }

  me(): Observable<Me> {
    return this.http.get<Me>(this.url('/me'));
  }

  updateMe(body: MeUpdate): Observable<Me> {
    return this.http.put<Me>(this.url('/me'), body);
  }

  overview(): Observable<Overview> {
    return this.http.get<Overview>(this.url('/overview'));
  }

  people(): Observable<Person[]> {
    return loadAll((before) => this.http.get<Page<Person>>(this.url(paged('/people', MAX_PAGE_SIZE, before))));
  }

  createPerson(body: PersonInput): Observable<Person> {
    return this.http.post<Person>(this.url('/people'), body);
  }

  updatePerson(personId: string, body: PersonInput): Observable<Person> {
    return this.http.put<Person>(this.url(`/people/${seg(personId)}`), body);
  }

  deletePerson(personId: string): Observable<void> {
    return this.http.delete<void>(this.url(`/people/${seg(personId)}`));
  }

  peopleBalances(): Observable<PeopleBalances> {
    return this.http.get<PeopleBalances>(this.url('/people/balances'));
  }

  createGroup(body: GroupCreate): Observable<GroupDetail> {
    return this.http.post<GroupDetail>(this.url('/groups'), body);
  }

  group(groupId: string): Observable<GroupDetail> {
    return this.http.get<GroupDetail>(this.url(`/groups/${seg(groupId)}`));
  }

  updateGroup(groupId: string, body: GroupUpdate): Observable<GroupDetail> {
    return this.http.put<GroupDetail>(this.url(`/groups/${seg(groupId)}`), body);
  }

  deleteGroup(groupId: string, force = false): Observable<void> {
    return this.http.delete<void>(this.url(`/groups/${seg(groupId)}${force ? '?force=true' : ''}`));
  }

  addMember(groupId: string, personId: string): Observable<GroupDetail> {
    return this.http.put<GroupDetail>(this.url(`/groups/${seg(groupId)}/members/${seg(personId)}`), null);
  }

  removeMember(groupId: string, personId: string): Observable<void> {
    return this.http.delete<void>(this.url(`/groups/${seg(groupId)}/members/${seg(personId)}`));
  }

  balances(groupId: string): Observable<GroupBalances> {
    return this.http.get<GroupBalances>(this.url(`/groups/${seg(groupId)}/balances`));
  }

  expenses(groupId: string, before?: string): Observable<Page<Expense>> {
    return this.http.get<Page<Expense>>(this.url(paged(`/groups/${seg(groupId)}/expenses`, PAGE_SIZE, before)));
  }

  createExpense(groupId: string, body: ExpenseInput): Observable<Expense> {
    return this.http.post<Expense>(this.url(`/groups/${seg(groupId)}/expenses`), body);
  }

  updateExpense(groupId: string, expenseId: string, body: ExpenseUpdate): Observable<Expense> {
    return this.http.put<Expense>(this.url(`/groups/${seg(groupId)}/expenses/${seg(expenseId)}`), body);
  }

  deleteExpense(groupId: string, expenseId: string): Observable<void> {
    return this.http.delete<void>(this.url(`/groups/${seg(groupId)}/expenses/${seg(expenseId)}`));
  }

  settlements(groupId: string, before?: string): Observable<Page<Settlement>> {
    return this.http.get<Page<Settlement>>(this.url(paged(`/groups/${seg(groupId)}/settlements`, PAGE_SIZE, before)));
  }

  createSettlement(groupId: string, body: SettlementInput): Observable<Settlement> {
    return this.http.post<Settlement>(this.url(`/groups/${seg(groupId)}/settlements`), body);
  }

  activity(before?: string): Observable<Page<ActivityItem>> {
    return this.http.get<Page<ActivityItem>>(this.url(paged('/activity', PAGE_SIZE, before)));
  }

  /** Adds a whole ledger (a guest's, after signing in) to the account. It only adds: nothing that exists is changed. */
  importLedger(ledger: LedgerExport): Observable<ImportResult> {
    return this.http.post<ImportResult>(this.url('/import'), ledger);
  }

  /** The preview uses the anonymous calculator in both modes: one engine, and it stores nothing. */
  split(body: GuestSplitRequest): Observable<GuestSplitResponse> {
    return this.http.post<GuestSplitResponse>(this.url('/guest/split'), splitRequest(body));
  }
}
