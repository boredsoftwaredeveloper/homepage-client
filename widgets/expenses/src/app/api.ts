import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { GuestStore } from './guest-store';
import { HostContext } from './host-context';
import {
  Activity,
  BalancesDto,
  CreateExpenseRequest,
  CreateGroupRequest,
  CreateSettlementRequest,
  ExpenseDto,
  Friend,
  GroupDetail,
  GroupSummary,
  Me,
  SettlementDto,
  UpdateGroupRequest,
  UpdateMeRequest,
} from './models';

/** Strips trailing slashes without a backtracking regex. */
function trimTrailingSlashes(s: string): string {
  let end = s.length;
  while (end > 0 && s[end - 1] === '/') end--;
  return s.slice(0, end);
}

@Injectable({ providedIn: 'root' })
export class Api {
  private readonly http = inject(HttpClient);
  private readonly ctx = inject(HostContext);
  private readonly guest = inject(GuestStore);

  private url(path: string): string {
    return trimTrailingSlashes(this.ctx.apiBaseUrl()) + path;
  }

  me(): Observable<Me> {
    if (this.ctx.mode() === 'guest') return this.guest.me();
    return this.http.get<Me>(this.url('/me'));
  }

  updateMe(body: UpdateMeRequest): Observable<Me> {
    if (this.ctx.mode() === 'guest') return this.guest.updateMe(body);
    return this.http.patch<Me>(this.url('/me'), body);
  }

  friends(): Observable<Friend[]> {
    if (this.ctx.mode() === 'guest') return this.guest.friends();
    return this.http.get<Friend[]>(this.url('/friends'));
  }

  activity(limit = 100): Observable<Activity[]> {
    if (this.ctx.mode() === 'guest') return this.guest.activity(limit);
    return this.http.get<Activity[]>(this.url(`/activity?limit=${limit}`));
  }

  groups(): Observable<GroupSummary[]> {
    if (this.ctx.mode() === 'guest') return this.guest.groups();
    return this.http.get<GroupSummary[]>(this.url('/groups'));
  }

  createGroup(body: CreateGroupRequest): Observable<GroupDetail> {
    if (this.ctx.mode() === 'guest') return this.guest.createGroup(body);
    return this.http.post<GroupDetail>(this.url('/groups'), body);
  }

  group(id: number): Observable<GroupDetail> {
    if (this.ctx.mode() === 'guest') return this.guest.group(id);
    return this.http.get<GroupDetail>(this.url(`/groups/${id}`));
  }

  addMember(groupId: number, email: string): Observable<GroupDetail> {
    if (this.ctx.mode() === 'guest') return this.guest.addMember(groupId, email);
    return this.http.post<GroupDetail>(this.url(`/groups/${groupId}/members`), { email });
  }

  expenses(groupId: number): Observable<ExpenseDto[]> {
    if (this.ctx.mode() === 'guest') return this.guest.expenses(groupId);
    return this.http.get<ExpenseDto[]>(this.url(`/groups/${groupId}/expenses`));
  }

  createExpense(groupId: number, body: CreateExpenseRequest): Observable<ExpenseDto> {
    if (this.ctx.mode() === 'guest') return this.guest.createExpense(groupId, body);
    return this.http.post<ExpenseDto>(this.url(`/groups/${groupId}/expenses`), body);
  }

  updateExpense(groupId: number, expenseId: number, body: CreateExpenseRequest): Observable<ExpenseDto> {
    if (this.ctx.mode() === 'guest') return this.guest.updateExpense(groupId, expenseId, body);
    return this.http.put<ExpenseDto>(this.url(`/groups/${groupId}/expenses/${expenseId}`), body);
  }

  updateGroup(groupId: number, body: UpdateGroupRequest): Observable<GroupDetail> {
    if (this.ctx.mode() === 'guest') return this.guest.updateGroup(groupId, body);
    return this.http.patch<GroupDetail>(this.url(`/groups/${groupId}`), body);
  }

  deleteGroup(groupId: number, force = false): Observable<void> {
    if (this.ctx.mode() === 'guest') return this.guest.deleteGroup(groupId, force);
    return this.http.delete<void>(this.url(`/groups/${groupId}${force ? '?force=true' : ''}`));
  }

  removeMember(groupId: number, userId: number): Observable<void> {
    if (this.ctx.mode() === 'guest') return this.guest.removeMember(groupId, userId);
    return this.http.delete<void>(this.url(`/groups/${groupId}/members/${userId}`));
  }

  deleteExpense(groupId: number, expenseId: number): Observable<void> {
    if (this.ctx.mode() === 'guest') return this.guest.deleteExpense(groupId, expenseId);
    return this.http.delete<void>(this.url(`/groups/${groupId}/expenses/${expenseId}`));
  }

  settlements(groupId: number): Observable<SettlementDto[]> {
    if (this.ctx.mode() === 'guest') return this.guest.settlements(groupId);
    return this.http.get<SettlementDto[]>(this.url(`/groups/${groupId}/settlements`));
  }

  createSettlement(groupId: number, body: CreateSettlementRequest): Observable<SettlementDto> {
    if (this.ctx.mode() === 'guest') return this.guest.createSettlement(groupId, body);
    return this.http.post<SettlementDto>(this.url(`/groups/${groupId}/settlements`), body);
  }

  balances(groupId: number): Observable<BalancesDto> {
    if (this.ctx.mode() === 'guest') return this.guest.balances(groupId);
    return this.http.get<BalancesDto>(this.url(`/groups/${groupId}/balances`));
  }
}
