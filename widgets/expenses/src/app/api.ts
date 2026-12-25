import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { GuestBackend } from './guest-backend';
import { HostContext } from './host-context';
import { HttpBackend } from './http-backend';
import { LedgerBackend } from './ledger-backend';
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

/**
 * What the screens talk to. It does nothing but hand each call to the backend of the current mode: the signed-in one
 * (the API, with the host page's credentials) or the guest one (the browser's own ledger and the calculators). Both
 * answer in the same shapes, so no screen knows which it is using.
 */
@Injectable({ providedIn: 'root' })
export class Api implements LedgerBackend {
  private readonly ctx = inject(HostContext);
  private readonly signedIn = inject(HttpBackend);
  private readonly guest = inject(GuestBackend);

  /** Picked on every call: the host page sets the mode after the widget exists, and it can change while the widget lives. */
  private backend(): LedgerBackend {
    return this.ctx.mode() === 'guest' ? this.guest : this.signedIn;
  }

  me(): Observable<Me> {
    return this.backend().me();
  }

  updateMe(body: MeUpdate): Observable<Me> {
    return this.backend().updateMe(body);
  }

  overview(): Observable<Overview> {
    return this.backend().overview();
  }

  people(): Observable<Person[]> {
    return this.backend().people();
  }

  createPerson(body: PersonInput): Observable<Person> {
    return this.backend().createPerson(body);
  }

  updatePerson(personId: string, body: PersonInput): Observable<Person> {
    return this.backend().updatePerson(personId, body);
  }

  deletePerson(personId: string): Observable<void> {
    return this.backend().deletePerson(personId);
  }

  peopleBalances(): Observable<PeopleBalances> {
    return this.backend().peopleBalances();
  }

  createGroup(body: GroupCreate): Observable<GroupDetail> {
    return this.backend().createGroup(body);
  }

  group(groupId: string): Observable<GroupDetail> {
    return this.backend().group(groupId);
  }

  updateGroup(groupId: string, body: GroupUpdate): Observable<GroupDetail> {
    return this.backend().updateGroup(groupId, body);
  }

  deleteGroup(groupId: string, force = false): Observable<void> {
    return this.backend().deleteGroup(groupId, force);
  }

  addMember(groupId: string, personId: string): Observable<GroupDetail> {
    return this.backend().addMember(groupId, personId);
  }

  removeMember(groupId: string, personId: string): Observable<void> {
    return this.backend().removeMember(groupId, personId);
  }

  balances(groupId: string): Observable<GroupBalances> {
    return this.backend().balances(groupId);
  }

  expenses(groupId: string, before?: string): Observable<Page<Expense>> {
    return this.backend().expenses(groupId, before);
  }

  createExpense(groupId: string, body: ExpenseInput): Observable<Expense> {
    return this.backend().createExpense(groupId, body);
  }

  updateExpense(groupId: string, expenseId: string, body: ExpenseUpdate): Observable<Expense> {
    return this.backend().updateExpense(groupId, expenseId, body);
  }

  deleteExpense(groupId: string, expenseId: string): Observable<void> {
    return this.backend().deleteExpense(groupId, expenseId);
  }

  settlements(groupId: string, before?: string): Observable<Page<Settlement>> {
    return this.backend().settlements(groupId, before);
  }

  createSettlement(groupId: string, body: SettlementInput): Observable<Settlement> {
    return this.backend().createSettlement(groupId, body);
  }

  activity(before?: string): Observable<Page<ActivityItem>> {
    return this.backend().activity(before);
  }

  split(body: GuestSplitRequest): Observable<GuestSplitResponse> {
    return this.backend().split(body);
  }

  /** Guest mode only: forgets the people, groups and expenses kept in this browser tab. */
  clearGuestData(): void {
    this.guest.clear();
  }
}
