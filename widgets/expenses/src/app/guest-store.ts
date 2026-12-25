import { HttpErrorResponse } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, defer, of, throwError } from 'rxjs';
import { allocate } from './split-math';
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
  SplitType,
  Transfer,
  UpdateGroupRequest,
  UpdateMeRequest,
  UserDto,
} from './models';
import { EMAIL_RE, todayIso } from './util';

/**
 * The expense splitter for someone who is not signed in. It is the same ledger as the server's (same split rules, same
 * largest-remainder rounding, same debt simplification) kept in this browser tab only: sessionStorage, so it is gone
 * when the tab/session ends. Nothing is sent anywhere.
 */

interface GuestGroup {
  id: number;
  name: string;
  currency: string;
  memberIds: number[];
  createdById: number;
}

interface GuestExpense {
  id: number;
  groupId: number;
  description: string;
  amountMinor: number;
  paidById: number;
  createdById: number;
  splitType: SplitType;
  date: string;
  createdAt: string;
  splits: { userId: number; owedMinor: number }[];
}

interface GuestSettlement {
  id: number;
  groupId: number;
  fromId: number;
  toId: number;
  amountMinor: number;
  date: string;
  createdById: number;
  createdAt: string;
}

interface GuestState {
  nextId: number;
  me: Me;
  others: UserDto[];
  groups: GuestGroup[];
  expenses: GuestExpense[];
  settlements: GuestSettlement[];
}

interface Edge {
  debtor: number;
  creditor: number;
  amountMinor: number;
}

export const GUEST_STORAGE_KEY = 'sw-guest-v1';
const ME_ID = 1;
const EXACT_LIMIT = 18;
const MAX_MINOR = 9_000_000_000_000_000; // safe-integer headroom, like the server's cap

function fail(status: number, error: string, message: string): never {
  throw new HttpErrorResponse({ status, error: { error, message } });
}
const bad = (message: string): never => fail(400, 'invalid_request', message);
const notFound = (message: string): never => fail(404, 'not_found', message);
const forbidden = (message: string): never => fail(403, 'forbidden', message);
const GROUP_MISSING = 'That group doesn’t exist.';

function freshState(): GuestState {
  return {
    nextId: ME_ID + 1,
    me: { id: ME_ID, email: 'you@guest.local', displayName: 'You', registered: true, defaultCurrency: null },
    others: [],
    groups: [],
    expenses: [],
    settlements: [],
  };
}

function digitsOf(currency: string): number {
  try {
    return new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2;
  } catch {
    return bad(`Unknown currency: ${currency}`);
  }
}

/** Decimal amount to minor units, rejecting more precision than the currency has. */
function toMinor(amount: number, currency: string): number {
  const digits = digitsOf(currency);
  const scaled = amount * 10 ** digits;
  if (!Number.isFinite(scaled)) bad('That amount is too large.');
  if (Math.abs(scaled - Math.round(scaled)) > 1e-6) {
    bad(`Amounts in ${currency} can have at most ${digits} decimal places.`);
  }
  const minor = Math.round(scaled);
  if (Math.abs(minor) > MAX_MINOR) bad('That amount is too large.');
  return minor;
}

const fromMinor = (minor: number, currency: string): number => minor / 10 ** digitsOf(currency);

/** Turns "this expense, split this way" into an exact amount owed per participant (sums to totalMinor). */
export function computeSplit(type: SplitType, totalMinor: number, values: (number | null)[], currency: string): number[] {
  const n = values.length;
  if (n === 0) bad('Choose at least one person to split with.');
  const nonNegative = (what: string): number[] => {
    if (values.some((v) => v === null || v === undefined || !(v >= 0))) {
      bad(`${what} must be provided and can't be negative.`);
    }
    return values as number[];
  };
  const allocatePositive = (weights: number[]): number[] => {
    if (weights.reduce((a, b) => a + b, 0) <= 0) bad('Give at least one person a share greater than zero.');
    return allocate(totalMinor, weights);
  };
  switch (type) {
    case 'EQUAL':
      return allocate(totalMinor, values.map(() => 1));
    case 'SHARES':
      return allocatePositive(nonNegative('Shares'));
    case 'PERCENT': {
      const weights = nonNegative('Percentages');
      const sum = weights.reduce((a, b) => a + b, 0);
      if (Math.abs(sum - 100) > 1e-9) bad(`Percentages add up to ${+sum.toFixed(6)}%. They need to total 100%.`);
      return allocatePositive(weights);
    }
    case 'EXACT': {
      const parts = nonNegative('Amounts').map((v) => toMinor(v, currency));
      const sum = parts.reduce((a, b) => a + b, 0);
      if (sum !== totalMinor) {
        const diff = fromMinor(Math.abs(totalMinor - sum), currency);
        bad(sum < totalMinor ? `${diff} ${currency} is still unassigned.` : `The amounts are ${diff} ${currency} over the total.`);
      }
      return parts;
    }
    default:
      return bad(`Unhandled split type ${type}`);
  }
}

/** Debt simplification: the fewest payments that settle everyone (exact up to 18 people, greedy beyond). */
export function simplify(net: Map<number, number>): { from: number; to: number; amountMinor: number }[] {
  let total = 0;
  const people: [number, number][] = [];
  for (const [id, balance] of [...net.entries()].sort((a, b) => a[0] - b[0])) {
    total += balance;
    if (balance !== 0) people.push([id, balance]);
  }
  if (total !== 0) throw new Error(`Balances don't sum to zero (off by ${total})`);
  if (people.length === 0) return [];
  const groups = people.length <= EXACT_LIMIT ? partitionIntoZeroSumGroups(people) : [people];
  return groups.flatMap(greedy);
}

function partitionIntoZeroSumGroups(people: [number, number][]): [number, number][][] {
  const n = people.length;
  const full = (1 << n) - 1;
  const sum = new Float64Array(full + 1);
  for (let mask = 1; mask <= full; mask++) {
    const low = 31 - Math.clz32(mask & -mask);
    sum[mask] = sum[mask & (mask - 1)] + people[low][1];
  }
  const dp = new Int32Array(full + 1);
  const last = new Int32Array(full + 1);
  for (let mask = 1; mask <= full; mask++) {
    let best = -1;
    let bestPerson = -1;
    for (let i = 0; i < n; i++) {
      if ((mask & (1 << i)) === 0) continue;
      const candidate = dp[mask ^ (1 << i)];
      if (candidate > best) {
        best = candidate;
        bestPerson = i;
      }
    }
    dp[mask] = best + (sum[mask] === 0 ? 1 : 0);
    last[mask] = bestPerson;
  }
  const order = Array.from<number>({ length: n });
  let mask = full;
  for (let pos = n - 1; pos >= 0; pos--) {
    order[pos] = last[mask];
    mask ^= 1 << last[mask];
  }
  const groups: [number, number][][] = [];
  let current: [number, number][] = [];
  let running = 0;
  for (const idx of order) {
    current.push(people[idx]);
    running += people[idx][1];
    if (running === 0) {
      groups.push(current);
      current = [];
    }
  }
  return groups;
}

function greedy(group: [number, number][]): { from: number; to: number; amountMinor: number }[] {
  const biggestFirst = (a: [number, number], b: [number, number]): number => b[1] - a[1] || a[0] - b[0];
  const creditors = group.filter((p) => p[1] > 0).map((p): [number, number] => [p[0], p[1]]).sort(biggestFirst);
  const debtors = group.filter((p) => p[1] < 0).map((p): [number, number] => [p[0], -p[1]]).sort(biggestFirst);
  const out: { from: number; to: number; amountMinor: number }[] = [];
  while (creditors.length && debtors.length) {
    const c = creditors.shift()!;
    const d = debtors.shift()!;
    const amountMinor = Math.min(c[1], d[1]);
    out.push({ from: d[0], to: c[0], amountMinor });
    c[1] -= amountMinor;
    d[1] -= amountMinor;
    if (c[1] > 0) {
      creditors.push(c);
      creditors.sort(biggestFirst);
    }
    if (d[1] > 0) {
      debtors.push(d);
      debtors.sort(biggestFirst);
    }
  }
  return out;
}

/** Who owes whom if nothing is simplified: debts between the same two people are netted against each other. */
export function pairwise(edges: Edge[]): { from: number; to: number; amountMinor: number }[] {
  const byPair = new Map<string, number>();
  for (const e of edges) {
    if (e.debtor === e.creditor) continue;
    const lowOwes = e.debtor < e.creditor;
    const key = `${Math.min(e.debtor, e.creditor)}:${Math.max(e.debtor, e.creditor)}`;
    byPair.set(key, (byPair.get(key) ?? 0) + (lowOwes ? e.amountMinor : -e.amountMinor));
  }
  const out: { from: number; to: number; amountMinor: number }[] = [];
  for (const [key, lowOwesHigh] of byPair) {
    const [low, high] = key.split(':').map(Number);
    if (lowOwesHigh > 0) out.push({ from: low, to: high, amountMinor: lowOwesHigh });
    else if (lowOwesHigh < 0) out.push({ from: high, to: low, amountMinor: -lowOwesHigh });
  }
  return out.sort((a, b) => b.amountMinor - a.amountMinor || a.from - b.from || a.to - b.to);
}

@Injectable({ providedIn: 'root' })
export class GuestStore {
  private state: GuestState = this.load();

  /** Forgets everything (the tab's data is gone, as it would be when the session ends). */
  reset(): void {
    this.state = freshState();
    this.save();
  }

  // ---- me -----------------------------------------------------------------------------------------------------

  me(): Observable<Me> {
    return this.run(() => ({ ...this.state.me }));
  }

  updateMe(body: UpdateMeRequest): Observable<Me> {
    return this.run(() => {
      if (body.displayName !== undefined) this.state.me.displayName = body.displayName.trim() || 'You';
      if (body.defaultCurrency !== undefined) {
        const code = body.defaultCurrency.trim().toUpperCase();
        digitsOf(code);
        this.state.me.defaultCurrency = code;
      }
      return { ...this.state.me };
    });
  }

  // ---- groups -------------------------------------------------------------------------------------------------

  groups(): Observable<GroupSummary[]> {
    return this.run(() =>
      this.state.groups
        .filter((g) => g.memberIds.includes(ME_ID))
        .map((g) => ({
          id: g.id,
          name: g.name,
          currency: g.currency,
          memberCount: g.memberIds.length,
          myBalance: fromMinor(this.net(g).get(ME_ID) ?? 0, g.currency),
        }))
        .reverse(),
    );
  }

  createGroup(body: CreateGroupRequest): Observable<GroupDetail> {
    return this.run(() => {
      const currency = body.currency.trim().toUpperCase();
      digitsOf(currency);
      const name = body.name.trim();
      if (!name) bad('Give the group a name.');
      const memberIds = [ME_ID];
      for (const email of body.memberEmails ?? []) {
        const id = this.findOrCreate(email).id;
        if (!memberIds.includes(id)) memberIds.push(id);
      }
      const group: GuestGroup = { id: this.nextId(), name, currency, memberIds, createdById: ME_ID };
      this.state.groups.push(group);
      return this.detail(group);
    });
  }

  group(id: number): Observable<GroupDetail> {
    return this.run(() => this.detail(this.requireGroup(id)));
  }

  addMember(groupId: number, email: string): Observable<GroupDetail> {
    return this.run(() => {
      const group = this.requireGroup(groupId);
      const id = this.findOrCreate(email).id;
      if (!group.memberIds.includes(id)) group.memberIds.push(id);
      return this.detail(group);
    });
  }

  updateGroup(groupId: number, body: UpdateGroupRequest): Observable<GroupDetail> {
    return this.run(() => {
      const group = this.requireGroup(groupId);
      if (body.name !== undefined) {
        const name = body.name.trim();
        if (!name) bad('Give the group a name.');
        group.name = name;
      }
      if (body.currency !== undefined) {
        const currency = body.currency.trim().toUpperCase();
        digitsOf(currency);
        if (currency !== group.currency) {
          const hasMoney =
            this.state.expenses.some((e) => e.groupId === groupId) || this.state.settlements.some((s) => s.groupId === groupId);
          if (hasMoney) {
            bad('The currency can’t change once the group has expenses or payments. Create a new group instead.');
          }
          group.currency = currency;
        }
      }
      return this.detail(group);
    });
  }

  deleteGroup(groupId: number, force = false): Observable<void> {
    return this.run(() => {
      const group = this.requireGroup(groupId);
      if (group.createdById !== ME_ID) forbidden('Only the person who created the group can delete it.');
      if (!force && [...this.net(group).values()].some((v) => v !== 0)) {
        bad('This group isn’t settled up. Record the payments first, or delete it anyway to erase its history.');
      }
      this.state.settlements = this.state.settlements.filter((s) => s.groupId !== groupId);
      this.state.expenses = this.state.expenses.filter((e) => e.groupId !== groupId);
      this.state.groups = this.state.groups.filter((g) => g.id !== groupId);
    });
  }

  removeMember(groupId: number, userId: number): Observable<void> {
    return this.run(() => {
      const group = this.requireGroup(groupId);
      if (!group.memberIds.includes(userId)) notFound('That person isn’t in this group.');
      const self = userId === ME_ID;
      if (!self && group.createdById !== ME_ID) {
        forbidden('Only the person who created the group can remove others. You can leave the group yourself.');
      }
      if (group.memberIds.length <= 1) bad('You’re the only person in this group. Delete the group instead.');
      const tiedUp = pairwise(this.edges(group)).some((t) => t.from === userId || t.to === userId);
      if (tiedUp) {
        const target = this.user(userId);
        const name = target.displayName?.trim() || target.email;
        bad(
          `${self ? 'You still owe or are owed' : `${name} still owes or is owed`} money in this group. Record the payments first, then ${self ? 'leave' : 'remove them'}.`,
        );
      }
      group.memberIds = group.memberIds.filter((id) => id !== userId);
    });
  }

  // ---- expenses -----------------------------------------------------------------------------------------------

  expenses(groupId: number): Observable<ExpenseDto[]> {
    return this.run(() => {
      const group = this.requireGroup(groupId);
      return this.state.expenses
        .filter((e) => e.groupId === groupId)
        .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt) || b.id - a.id)
        .map((e) => this.expenseDto(e, group.currency));
    });
  }

  createExpense(groupId: number, body: CreateExpenseRequest): Observable<ExpenseDto> {
    return this.run(() => {
      const group = this.requireGroup(groupId);
      const parsed = this.parseExpense(group, body);
      const expense: GuestExpense = {
        id: this.nextId(),
        groupId,
        description: body.description.trim(),
        amountMinor: parsed.total,
        paidById: parsed.payerId,
        createdById: ME_ID,
        splitType: body.splitType,
        date: body.date || todayIso(),
        createdAt: new Date().toISOString(),
        splits: parsed.splits,
      };
      this.state.expenses.push(expense);
      return this.expenseDto(expense, group.currency);
    });
  }

  updateExpense(groupId: number, expenseId: number, body: CreateExpenseRequest): Observable<ExpenseDto> {
    return this.run(() => {
      const group = this.requireGroup(groupId);
      const expense = this.requireExpense(groupId, expenseId);
      const parsed = this.parseExpense(group, body);
      expense.description = body.description.trim();
      expense.amountMinor = parsed.total;
      expense.paidById = parsed.payerId;
      expense.splitType = body.splitType;
      expense.date = body.date || expense.date;
      expense.splits = parsed.splits;
      return this.expenseDto(expense, group.currency);
    });
  }

  deleteExpense(groupId: number, expenseId: number): Observable<void> {
    return this.run(() => {
      this.requireGroup(groupId);
      const expense = this.requireExpense(groupId, expenseId);
      this.state.expenses = this.state.expenses.filter((e) => e !== expense);
    });
  }

  // ---- payments, balances ----------------------------------------------------------------------------------------

  settlements(groupId: number): Observable<SettlementDto[]> {
    return this.run(() => {
      const group = this.requireGroup(groupId);
      return this.state.settlements
        .filter((s) => s.groupId === groupId)
        .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt) || b.id - a.id)
        .map((s) => this.settlementDto(s, group.currency));
    });
  }

  createSettlement(groupId: number, body: CreateSettlementRequest): Observable<SettlementDto> {
    return this.run(() => {
      const group = this.requireGroup(groupId);
      const from = this.memberByEmail(group, body.fromEmail);
      const to = this.memberByEmail(group, body.toEmail);
      if (from.id === to.id) bad('Choose two different people.');
      const amountMinor = toMinor(body.amount, group.currency);
      if (amountMinor <= 0) bad('The amount must be greater than zero.');
      const settlement: GuestSettlement = {
        id: this.nextId(),
        groupId,
        fromId: from.id,
        toId: to.id,
        amountMinor,
        date: body.date || todayIso(),
        createdById: ME_ID,
        createdAt: new Date().toISOString(),
      };
      this.state.settlements.push(settlement);
      return this.settlementDto(settlement, group.currency);
    });
  }

  balances(groupId: number): Observable<BalancesDto> {
    return this.run(() => {
      const group = this.requireGroup(groupId);
      const net = this.net(group);
      const transfer = (t: { from: number; to: number; amountMinor: number }): Transfer => ({
        from: this.user(t.from),
        to: this.user(t.to),
        amount: fromMinor(t.amountMinor, group.currency),
      });
      return {
        currency: group.currency,
        balances: [...net.entries()].map(([id, value]) => ({ user: this.user(id), net: fromMinor(value, group.currency) })),
        simplified: simplify(net).map(transfer),
        original: pairwise(this.edges(group)).map(transfer),
      };
    });
  }

  // ---- friends, activity -----------------------------------------------------------------------------------------

  friends(): Observable<Friend[]> {
    return this.run(() => {
      const people = new Map<number, { friend: Friend; minorByCurrency: Map<string, number> }>();
      for (const group of this.state.groups.filter((g) => g.memberIds.includes(ME_ID))) {
        const transfers = pairwise(this.edges(group));
        for (const otherId of group.memberIds.filter((id) => id !== ME_ID)) {
          const net = this.netWith(transfers, otherId);
          const entry = people.get(otherId) ?? {
            friend: { user: this.user(otherId), balances: [], groups: [] } as Friend,
            minorByCurrency: new Map<string, number>(),
          };
          entry.friend.groups.push({
            groupId: group.id,
            groupName: group.name,
            currency: group.currency,
            net: fromMinor(net, group.currency),
          });
          entry.minorByCurrency.set(group.currency, (entry.minorByCurrency.get(group.currency) ?? 0) + net);
          people.set(otherId, entry);
        }
      }
      return [...people.values()].map(({ friend, minorByCurrency }) => ({
        ...friend,
        balances: [...minorByCurrency].map(([currency, minor]) => ({ currency, net: fromMinor(minor, currency) })),
      }));
    });
  }

  /** What `otherId` owes the guest, in minor units, from a group's netted debts. Negative: the guest owes them. */
  private netWith(transfers: { from: number; to: number; amountMinor: number }[], otherId: number): number {
    let net = 0;
    for (const t of transfers) {
      if (t.from === otherId && t.to === ME_ID) net += t.amountMinor;
      else if (t.from === ME_ID && t.to === otherId) net -= t.amountMinor;
    }
    return net;
  }

  activity(limit = 100): Observable<Activity[]> {
    return this.run(() => {
      const mine = new Map(this.state.groups.filter((g) => g.memberIds.includes(ME_ID)).map((g) => [g.id, g]));
      const items: Activity[] = [
        ...this.state.expenses.filter((e) => mine.has(e.groupId)).map((e) => this.expenseActivity(e, mine.get(e.groupId)!)),
        ...this.state.settlements.filter((s) => mine.has(s.groupId)).map((s) => this.paymentActivity(s, mine.get(s.groupId)!)),
      ];
      return items
        .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt) || b.id - a.id)
        .slice(0, limit);
    });
  }

  private expenseActivity(e: GuestExpense, group: GuestGroup): Activity {
    const mySplit = e.splits.find((s) => s.userId === ME_ID)?.owedMinor;
    const involved = e.paidById === ME_ID || mySplit !== undefined;
    return {
      type: 'EXPENSE',
      id: e.id,
      groupId: group.id,
      groupName: group.name,
      currency: group.currency,
      description: e.description,
      amount: fromMinor(e.amountMinor, group.currency),
      actor: this.user(e.createdById),
      paidBy: this.user(e.paidById),
      to: null,
      date: e.date,
      createdAt: e.createdAt,
      myPosition: involved ? fromMinor((e.paidById === ME_ID ? e.amountMinor : 0) - (mySplit ?? 0), group.currency) : null,
    };
  }

  private paymentActivity(s: GuestSettlement, group: GuestGroup): Activity {
    return {
      type: 'PAYMENT',
      id: s.id,
      groupId: group.id,
      groupName: group.name,
      currency: group.currency,
      description: null,
      amount: fromMinor(s.amountMinor, group.currency),
      actor: this.user(s.createdById),
      paidBy: this.user(s.fromId),
      to: this.user(s.toId),
      date: s.date,
      createdAt: s.createdAt,
      myPosition: null,
    };
  }

  // ---- internals ---------------------------------------------------------------------------------------------------

  /** Runs one call: a failure becomes an HTTP-shaped error (so the UI treats it like a server answer); a success is saved. */
  private run<T>(fn: () => T): Observable<T> {
    return defer(() => {
      try {
        const result = fn();
        this.save();
        return of(result);
      } catch (e) {
        return throwError(() => e);
      }
    });
  }

  private nextId(): number {
    return this.state.nextId++;
  }

  private user(id: number): UserDto {
    if (id === ME_ID) return { ...this.state.me };
    const found = this.state.others.find((u) => u.id === id);
    if (!found) throw new Error(`Unknown guest user ${id}`);
    return { ...found };
  }

  private findOrCreate(email: string): UserDto {
    const trimmed = (email ?? '').trim();
    if (!trimmed) bad('An email address is required.');
    if (!EMAIL_RE.test(trimmed)) bad(`“${trimmed}” isn’t a valid email address.`);
    const normalized = trimmed.toLowerCase();
    if (normalized === this.state.me.email) return this.state.me;
    const existing = this.state.others.find((u) => u.email === normalized);
    if (existing) return existing;
    const created: UserDto = { id: this.nextId(), email: normalized, displayName: null, registered: false };
    this.state.others.push(created);
    return created;
  }

  private requireGroup(id: number): GuestGroup {
    const group = this.state.groups.find((g) => g.id === id && g.memberIds.includes(ME_ID));
    return group ?? notFound(GROUP_MISSING);
  }

  private requireExpense(groupId: number, expenseId: number): GuestExpense {
    const expense = this.state.expenses.find((e) => e.id === expenseId && e.groupId === groupId);
    return expense ?? notFound('That expense doesn’t exist.');
  }

  private memberByEmail(group: GuestGroup, email: string): UserDto {
    const normalized = (email ?? '').trim().toLowerCase();
    const member = group.memberIds.map((id) => this.user(id)).find((u) => u.email === normalized);
    return member ?? bad(`${normalized} isn’t in this group yet. Add them to the group first.`);
  }

  private parseExpense(group: GuestGroup, req: CreateExpenseRequest): { total: number; payerId: number; splits: { userId: number; owedMinor: number }[] } {
    const payer = this.memberByEmail(group, req.paidByEmail);
    const total = toMinor(req.amount, group.currency);
    if (total <= 0) bad('The amount must be greater than zero.');
    const seen = new Set<number>();
    const people: UserDto[] = [];
    for (const input of req.splits) {
      const person = this.memberByEmail(group, input.email);
      if (seen.has(person.id)) bad(`${person.email} appears more than once in the split.`);
      seen.add(person.id);
      people.push(person);
    }
    const owed = computeSplit(req.splitType, total, req.splits.map((s) => s.value), group.currency);
    return { total, payerId: payer.id, splits: people.map((p, i) => ({ userId: p.id, owedMinor: owed[i] })) };
  }

  /** What each person has paid minus what they owe, as edges "debtor owes creditor", payments counting against debts. */
  private edges(group: GuestGroup): Edge[] {
    const edges: Edge[] = [];
    for (const e of this.state.expenses.filter((x) => x.groupId === group.id)) {
      for (const s of e.splits) {
        if (s.userId !== e.paidById && s.owedMinor !== 0) edges.push({ debtor: s.userId, creditor: e.paidById, amountMinor: s.owedMinor });
      }
    }
    for (const s of this.state.settlements.filter((x) => x.groupId === group.id)) {
      edges.push({ debtor: s.fromId, creditor: s.toId, amountMinor: -s.amountMinor });
    }
    return edges;
  }

  /** Net per member in minor units. Positive: is owed. Negative: owes. Members with no activity appear at zero. */
  private net(group: GuestGroup): Map<number, number> {
    const net = new Map<number, number>(group.memberIds.map((id) => [id, 0]));
    for (const e of this.edges(group)) {
      net.set(e.creditor, (net.get(e.creditor) ?? 0) + e.amountMinor);
      net.set(e.debtor, (net.get(e.debtor) ?? 0) - e.amountMinor);
    }
    return net;
  }

  private detail(group: GuestGroup): GroupDetail {
    return {
      id: group.id,
      name: group.name,
      currency: group.currency,
      members: group.memberIds.map((id) => this.user(id)),
      createdBy: this.user(group.createdById),
    };
  }

  private expenseDto(e: GuestExpense, currency: string): ExpenseDto {
    return {
      id: e.id,
      description: e.description,
      amount: fromMinor(e.amountMinor, currency),
      paidBy: this.user(e.paidById),
      createdBy: this.user(e.createdById),
      splitType: e.splitType,
      date: e.date,
      splits: e.splits.map((s) => ({ user: this.user(s.userId), owed: fromMinor(s.owedMinor, currency) })),
    };
  }

  private settlementDto(s: GuestSettlement, currency: string): SettlementDto {
    return { id: s.id, from: this.user(s.fromId), to: this.user(s.toId), amount: fromMinor(s.amountMinor, currency), date: s.date };
  }

  private load(): GuestState {
    try {
      const raw = sessionStorage.getItem(GUEST_STORAGE_KEY);
      if (raw) return JSON.parse(raw) as GuestState;
    } catch {
      /* storage blocked or unreadable: start empty; the data then lives only for this page view */
    }
    return freshState();
  }

  private save(): void {
    try {
      sessionStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      /* storage blocked or full: the data stays in memory for this page view */
    }
  }
}
