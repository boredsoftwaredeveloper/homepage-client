import { Injectable, inject } from '@angular/core';
import { Observable, defer, map, of } from 'rxjs';
import {
  ActivityItem,
  Expense,
  ExpenseInput,
  ExpenseUpdate,
  GroupBalances,
  GroupCreate,
  GroupDetail,
  GroupSummary,
  GroupUpdate,
  GuestComputeResponse,
  GuestSplitRequest,
  GuestSplitResponse,
  GuestTransfer,
  Me,
  MeUpdate,
  Overview,
  Page,
  PeopleBalances,
  Person,
  PersonInput,
  PersonRef,
  Settlement,
  SettlementInput,
  Transfer,
} from './models';
import { GuestCalculator } from './guest-calculator';
import {
  GuestExpenseRecord,
  GuestGroupRecord,
  GuestLedger,
  GuestPerson,
  GuestSettlementRecord,
  GuestState,
  ledgerError,
} from './guest-ledger';
import { LedgerBackend, PAGE_SIZE } from './ledger-backend';

/** All balances are zero while there is no money in the ledger, so there is nothing to ask the calculator. */
const NO_NUMBERS: GuestComputeResponse = { groups: [], people: [], totals: [] };

/** "ben@example.com" is "b***@example.com", as the server shows an email. */
function maskEmail(email: string): string {
  const at = email.lastIndexOf('@');
  return `${email.slice(0, 1)}***${email.slice(at)}`;
}

const transferOf = (t: GuestTransfer): Transfer => ({ fromPersonId: t.fromRef, toPersonId: t.toRef, amountMinor: t.amountMinor });

/** One page of a newest-first list. The cursor is the date and order of the last item, so a change between pages shifts nothing. */
function pageOf<T extends { date: string; seq: number }, R>(sorted: T[], before: string | undefined, toItem: (item: T) => R): Page<R> {
  let rest = sorted;
  if (before !== undefined) {
    const match = /^(\d{4}-\d{2}-\d{2})\|(\d+)$/.exec(before);
    if (!match) throw ledgerError(400, 'That page marker isn’t valid.');
    rest = sorted.filter((x) => x.date < match[1] || (x.date === match[1] && x.seq < Number(match[2])));
  }
  const items = rest.slice(0, PAGE_SIZE);
  const last = items[items.length - 1];
  return { items: items.map(toItem), nextBefore: rest.length > PAGE_SIZE ? `${last.date}|${last.seq}` : null };
}

/**
 * The guest's side of the API: every operation answered from the browser's own ledger (GuestLedger), with every number
 * from the calculators, in the same shapes the server returns, so no screen knows which backend it talks to.
 * What needs a calculator says "Can’t calculate right now" when it is out of reach; the lists and edits that do not
 * keep working.
 */
@Injectable({ providedIn: 'root' })
export class GuestBackend implements LedgerBackend {
  private readonly ledger = inject(GuestLedger);
  private readonly calculator = inject(GuestCalculator);

  /** Runs when subscribed, so a failure is delivered as an error like a server's answer. */
  private run<T>(fn: () => T): Observable<T> {
    return defer(() => of(fn()));
  }

  /** The calculator's numbers for the ledger, or for one group's money. */
  private numbers(group?: GuestGroupRecord): Observable<GuestComputeResponse> {
    const hasMoney = group ? this.ledger.groupHasMoney(group.ref) : this.ledger.hasMoney();
    return hasMoney ? this.calculator.compute(this.ledger.data) : of(NO_NUMBERS);
  }

  // ---- me, overview -----------------------------------------------------------------------------------------------------

  me(): Observable<Me> {
    return this.run(() => this.ledger.me());
  }

  updateMe(body: MeUpdate): Observable<Me> {
    return this.run(() => this.ledger.updateMe(body.label, body.defaultCurrency));
  }

  overview(): Observable<Overview> {
    return defer(() =>
      this.numbers().pipe(
        map((n) => ({
          me: this.ledger.me(),
          groups: [...this.ledger.data.groups].sort((a, b) => b.seq - a.seq).map((g) => this.summary(g, n)),
          totals: n.totals,
        })),
      ),
    );
  }

  // ---- people -----------------------------------------------------------------------------------------------------------

  people(): Observable<Person[]> {
    return this.run(() => [...this.ledger.data.people].sort((a, b) => b.seq - a.seq).map((p) => this.person(p)));
  }

  createPerson(body: PersonInput): Observable<Person> {
    return this.run(() => this.person(this.ledger.addPerson(body.name, body.email)));
  }

  updatePerson(personId: string, body: PersonInput): Observable<Person> {
    return this.run(() => this.person(this.ledger.updatePerson(personId, body.name, body.email)));
  }

  deletePerson(personId: string): Observable<void> {
    return this.run(() => this.ledger.deletePerson(personId));
  }

  peopleBalances(): Observable<PeopleBalances> {
    return defer(() =>
      this.numbers().pipe(
        map((n) => ({
          people: this.ledger.data.people.map((p) => ({
            personId: p.ref,
            byCurrency: n.people.find((r) => r.ref === p.ref)?.byCurrency ?? [],
          })),
        })),
      ),
    );
  }

  // ---- groups -----------------------------------------------------------------------------------------------------------

  createGroup(body: GroupCreate): Observable<GroupDetail> {
    return this.detailOf(() => this.ledger.addGroup(body.name, body.currency, body.memberIds ?? []));
  }

  group(groupId: string): Observable<GroupDetail> {
    return this.detailOf(() => this.ledger.group(groupId));
  }

  updateGroup(groupId: string, body: GroupUpdate): Observable<GroupDetail> {
    return this.detailOf(() => this.ledger.updateGroup(groupId, body.name, body.currency, body.version));
  }

  /** Without `force` a group that is not settled up answers 409, as the server does. */
  deleteGroup(groupId: string, force = false): Observable<void> {
    return defer(() => {
      const group = this.ledger.group(groupId);
      if (force || !this.ledger.groupHasMoney(group.ref)) return of(this.ledger.deleteGroup(group.ref));
      return this.numbers(group).pipe(
        map((n) => {
          const settledUp = n.groups.find((r) => r.ref === group.ref)?.balances.every((b) => b.netMinor === 0) ?? true;
          if (!settledUp) throw ledgerError(409, 'This group isn’t settled up. Delete it anyway to erase who owes what.');
          return this.ledger.deleteGroup(group.ref);
        }),
      );
    });
  }

  addMember(groupId: string, personId: string): Observable<GroupDetail> {
    return this.detailOf(() => this.ledger.addMember(groupId, personId));
  }

  removeMember(groupId: string, personId: string): Observable<void> {
    return this.run(() => this.ledger.removeMember(groupId, personId));
  }

  balances(groupId: string): Observable<GroupBalances> {
    return defer(() => {
      const group = this.ledger.group(groupId);
      return this.numbers(group).pipe(
        map((n): GroupBalances => {
          const result = n.groups.find((r) => r.ref === group.ref);
          return {
            currency: group.currency,
            balances: result
              ? result.balances.map((b) => ({ personId: b.ref, netMinor: b.netMinor }))
              : group.memberRefs.map((ref) => ({ personId: ref, netMinor: 0 })),
            simplified: (result?.simplified ?? []).map(transferOf),
            original: (result?.original ?? []).map(transferOf),
          };
        }),
      );
    });
  }

  // ---- expenses ---------------------------------------------------------------------------------------------------------

  expenses(groupId: string, before?: string): Observable<Page<Expense>> {
    return this.run(() => pageOf(this.ledger.expenses(groupId), before, (e) => this.expense(e)));
  }

  createExpense(groupId: string, body: ExpenseInput): Observable<Expense> {
    return defer(() => {
      this.ledger.checkExpense(groupId, body);
      return this.owed(groupId, body).pipe(map((res) => this.expense(this.ledger.addExpense(groupId, body, res.owed))));
    });
  }

  updateExpense(groupId: string, expenseId: string, body: ExpenseUpdate): Observable<Expense> {
    return defer(() => {
      this.ledger.checkExpenseVersion(groupId, expenseId, body.version);
      this.ledger.checkExpense(groupId, body, expenseId);
      return this.owed(groupId, body).pipe(
        map((res) => this.expense(this.ledger.updateExpense(groupId, expenseId, body, res.owed, body.version))),
      );
    });
  }

  deleteExpense(groupId: string, expenseId: string): Observable<void> {
    return this.run(() => this.ledger.deleteExpense(groupId, expenseId));
  }

  /** The calculator's answer for this expense: the one the form's preview already asked for, when nothing changed since. */
  private owed(groupId: string, body: ExpenseInput): Observable<GuestSplitResponse> {
    return this.calculator.split({
      currency: this.ledger.group(groupId).currency,
      amountMinor: body.amountMinor,
      splitType: body.splitType,
      splits: body.splits.map((s) => ({ ref: s.personId, value: s.value ?? null })),
    });
  }

  // ---- payments ---------------------------------------------------------------------------------------------------------

  settlements(groupId: string, before?: string): Observable<Page<Settlement>> {
    return this.run(() => pageOf(this.ledger.settlements(groupId), before, (s) => this.settlement(s)));
  }

  createSettlement(groupId: string, body: SettlementInput): Observable<Settlement> {
    return this.run(() => this.settlement(this.ledger.addSettlement(groupId, body)));
  }

  // ---- activity ---------------------------------------------------------------------------------------------------------

  activity(before?: string): Observable<Page<ActivityItem>> {
    return this.run(() => {
      const state = this.ledger.data;
      const items = [
        ...state.expenses.map((e) => ({ date: e.date, seq: e.seq, item: this.expenseActivity(state, e) })),
        ...state.settlements.map((s) => ({ date: s.date, seq: s.seq, item: this.paymentActivity(state, s) })),
      ].sort((a, b) => b.date.localeCompare(a.date) || b.seq - a.seq);
      return pageOf(items, before, (x) => x.item);
    });
  }

  split(body: GuestSplitRequest): Observable<GuestSplitResponse> {
    return this.calculator.split(body);
  }

  /** Forgets everything in this browser tab. */
  clear(): void {
    this.ledger.reset();
  }

  // ---- the contract's shapes --------------------------------------------------------------------------------------------

  private ref(ref: string): PersonRef {
    const person = this.ledger.data.people.find((p) => p.ref === ref);
    return { personId: ref, name: person?.name ?? 'Someone' };
  }

  private person(p: GuestPerson): Person {
    const person: Person = { id: p.ref, name: p.name, isSelf: p.ref === this.ledger.data.selfRef };
    if (p.email) person.emailMasked = maskEmail(p.email);
    return person;
  }

  private summary(g: GuestGroupRecord, n: GuestComputeResponse): GroupSummary {
    const mine = n.groups.find((r) => r.ref === g.ref)?.balances.find((b) => b.ref === this.ledger.data.selfRef)?.netMinor ?? 0;
    return { id: g.ref, name: g.name, currency: g.currency, memberCount: g.memberRefs.length, myBalanceMinor: mine };
  }

  /** A group as the screens read it: what the ledger does (or changes) first, then the balance from the calculator. */
  private detailOf(read: () => GuestGroupRecord): Observable<GroupDetail> {
    return defer(() => {
      const group = read();
      return this.numbers(group).pipe(
        map((n) => ({ ...this.summary(group, n), version: group.version, members: group.memberRefs.map((ref) => this.ref(ref)) })),
      );
    });
  }

  private expense(e: GuestExpenseRecord): Expense {
    return {
      id: e.ref,
      version: e.version,
      description: e.description,
      amountMinor: e.amountMinor,
      paidByPersonId: e.paidByRef,
      splitType: e.splitType,
      date: e.date,
      splits: e.splits.map((s) => ({ personId: s.ref, value: s.value, owedMinor: s.owedMinor })),
    };
  }

  private settlement(s: GuestSettlementRecord): Settlement {
    return { id: s.ref, fromPersonId: s.fromRef, toPersonId: s.toRef, amountMinor: s.amountMinor, date: s.date };
  }

  private expenseActivity(state: Readonly<GuestState>, e: GuestExpenseRecord): ActivityItem {
    const group = state.groups.find((g) => g.ref === e.groupRef) as GuestGroupRecord;
    const mine = e.splits.find((s) => s.ref === state.selfRef)?.owedMinor;
    const paid = e.paidByRef === state.selfRef;
    const involved = paid || mine !== undefined;
    return {
      type: 'EXPENSE',
      id: e.ref,
      groupId: group.ref,
      groupName: group.name,
      currency: group.currency,
      description: e.description,
      amountMinor: e.amountMinor,
      paidBy: this.ref(e.paidByRef),
      to: null,
      date: e.date,
      createdAt: e.createdAt,
      // What it means for the guest: what they paid minus their own share, both as the ledger stores them.
      myPositionMinor: involved ? (paid ? e.amountMinor : 0) - (mine ?? 0) : null,
    };
  }

  private paymentActivity(state: Readonly<GuestState>, s: GuestSettlementRecord): ActivityItem {
    const group = state.groups.find((g) => g.ref === s.groupRef) as GuestGroupRecord;
    return {
      type: 'PAYMENT',
      id: s.ref,
      groupId: group.ref,
      groupName: group.name,
      currency: group.currency,
      description: null,
      amountMinor: s.amountMinor,
      paidBy: this.ref(s.fromRef),
      to: this.ref(s.toRef),
      date: s.date,
      createdAt: s.createdAt,
      myPositionMinor: null,
    };
  }
}
