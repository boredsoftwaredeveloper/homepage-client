import { ExpenseInput, LedgerExport, LedgerGroup, LedgerPerson, SettlementInput } from './models';
import type { GuestExpenseRecord, GuestGroupRecord, GuestPerson, GuestSettlementRecord, GuestState } from './guest-ledger';

/** What a guest's tab holds that is worth keeping. `people` leaves out the guest themselves. */
export interface GuestSummary {
  people: number;
  groups: number;
  expenses: number;
  payments: number;
}

const byCreation = (a: { seq: number }, b: { seq: number }): number => a.seq - b.seq;

function ledgerPerson(person: GuestPerson, selfRef: string): LedgerPerson {
  const entry: LedgerPerson = { id: person.ref, name: person.name, isSelf: person.ref === selfRef };
  if (person.email) entry.email = person.email;
  return entry;
}

/** The fields are picked one by one, so the amounts the calculator answered (`owedMinor`) and the bookkeeping never go along. */
const ledgerExpense = (expense: GuestExpenseRecord): ExpenseInput => ({
  description: expense.description,
  amountMinor: expense.amountMinor,
  paidByPersonId: expense.paidByRef,
  splitType: expense.splitType,
  date: expense.date,
  splits: expense.splits.map((s) => ({ personId: s.ref, value: s.value })),
});

const ledgerPayment = (payment: GuestSettlementRecord): SettlementInput => ({
  fromPersonId: payment.fromRef,
  toPersonId: payment.toRef,
  amountMinor: payment.amountMinor,
  date: payment.date,
});

function ledgerGroup(state: Readonly<GuestState>, group: GuestGroupRecord): LedgerGroup {
  return {
    name: group.name,
    currency: group.currency,
    memberIds: [...group.memberRefs],
    expenses: state.expenses.filter((e) => e.groupRef === group.ref).sort(byCreation).map(ledgerExpense),
    settlements: state.settlements.filter((s) => s.groupRef === group.ref).sort(byCreation).map(ledgerPayment),
  };
}

/**
 * A guest's ledger as the document POST /import takes. The order is the guest's own, because the server creates things in
 * the order it is sent and settles rounding ties by the order of an expense's splits: people as stored, members as
 * listed, expenses and payments in the order they were made (the guest's lists show them newest first), splits as typed.
 */
export function toLedgerExport(state: Readonly<GuestState>): LedgerExport {
  return {
    format: 'LedgerExport',
    formatVersion: 1,
    people: state.people.map((p) => ledgerPerson(p, state.selfRef)),
    groups: state.groups.map((g) => ledgerGroup(state, g)),
  };
}

/** What the tab holds, or null when there is nothing but the guest (a name or a currency alone is not worth a question). */
export function summarize(state: Readonly<GuestState>): GuestSummary | null {
  const summary: GuestSummary = {
    people: state.people.filter((p) => p.ref !== state.selfRef).length,
    groups: state.groups.length,
    expenses: state.expenses.length,
    payments: state.settlements.length,
  };
  return Object.values(summary).some((count) => count > 0) ? summary : null;
}

const NOUNS: [keyof GuestSummary, string, string][] = [
  ['people', 'person', 'people'],
  ['groups', 'group', 'groups'],
  ['expenses', 'expense', 'expenses'],
  ['payments', 'payment', 'payments'],
];

/** "2 groups, 7 expenses": the counts that are not zero, in words. Numbers only, so no name, email or description can be in it. */
export function countsText(summary: GuestSummary): string {
  return NOUNS.filter(([key]) => summary[key] > 0)
    .map(([key, one, many]) => `${summary[key]} ${summary[key] === 1 ? one : many}`)
    .join(', ');
}
