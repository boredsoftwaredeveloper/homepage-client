import { beforeEach, describe, expect, it } from 'vitest';
import { ASHA, BEN, CHEN, GOA, GOA_EXPENSES, GOA_SETTLEMENT, IMPORT_ASHA, IMPORT_BEN, IMPORT_GUEST } from './contract-examples';
import { countsText, summarize, toLedgerExport } from './guest-export';
import { GuestLedger, GuestState } from './guest-ledger';

const NOW = '2026-12-25T10:00:00.000Z';

/** The contract's LedgerImportGuest ledger as a guest's tab holds it: Ben has an email, and every amount an owed share. */
function importGuestState(): GuestState {
  return {
    version: 4,
    selfRef: IMPORT_ASHA,
    defaultCurrency: null,
    people: [
      { ref: IMPORT_ASHA, name: 'Asha', seq: 0 },
      { ref: IMPORT_BEN, name: 'Ben', email: 'ben@example.com', seq: 1 },
    ],
    groups: [{ ref: 'trip', name: 'Goa trip', currency: 'INR', memberRefs: [IMPORT_ASHA, IMPORT_BEN], version: 0, seq: 2 }],
    expenses: [
      {
        ref: 'dinner',
        groupRef: 'trip',
        description: 'Dinner at the beach shack',
        amountMinor: 10001,
        paidByRef: IMPORT_ASHA,
        splitType: 'EQUAL',
        date: '2026-12-22',
        version: 0,
        seq: 3,
        createdAt: NOW,
        splits: [
          { ref: IMPORT_ASHA, value: null, owedMinor: 5001 },
          { ref: IMPORT_BEN, value: null, owedMinor: 5000 },
        ],
      },
    ],
    settlements: [],
  };
}

/** The contract's Goa trip as a guest's tab holds it: four expenses, one of each way to split, and a payment. */
function goaState(): GuestState {
  return {
    version: 9,
    selfRef: ASHA,
    defaultCurrency: null,
    people: [ASHA, BEN, CHEN].map((ref, i) => ({ ref, name: ref.toUpperCase(), seq: i })),
    groups: [{ ref: GOA, name: 'Goa trip', currency: 'INR', memberRefs: [ASHA, BEN, CHEN], version: 0, seq: 3 }],
    expenses: GOA_EXPENSES.map((e, i) => ({
      ref: `expense-${i}`,
      groupRef: GOA,
      description: e.input.description,
      amountMinor: e.input.amountMinor,
      paidByRef: e.input.paidByPersonId,
      splitType: e.input.splitType,
      date: e.input.date,
      version: 0,
      seq: 4 + i,
      createdAt: NOW,
      splits: e.input.splits.map((s, j) => ({ ref: s.personId, value: s.value, owedMinor: e.splitResponse.owed[j].owedMinor })),
    })),
    settlements: [
      {
        ref: 'payment',
        groupRef: GOA,
        fromRef: GOA_SETTLEMENT.fromPersonId,
        toRef: GOA_SETTLEMENT.toPersonId,
        amountMinor: GOA_SETTLEMENT.amountMinor,
        date: GOA_SETTLEMENT.date,
        seq: 8,
        createdAt: NOW,
      },
    ],
  };
}

describe('toLedgerExport', () => {
  it('is the contract’s LedgerImportGuest example for the same ledger, as it goes over the wire', () => {
    const document = toLedgerExport(importGuestState());

    expect(JSON.parse(JSON.stringify(document))).toStrictEqual(IMPORT_GUEST);
  });

  it('marks the guest as the owner, and adds an email only where one was typed', () => {
    const [asha, ben] = toLedgerExport(importGuestState()).people;

    expect(asha).toStrictEqual({ id: IMPORT_ASHA, name: 'Asha', isSelf: true });
    expect(ben).toStrictEqual({ id: IMPORT_BEN, name: 'Ben', email: 'ben@example.com', isSelf: false });
  });

  it('sends each expense and payment as typed, one of each way to split, and never what the calculator answered', () => {
    const [group] = toLedgerExport(goaState()).groups;

    expect(group.expenses).toStrictEqual(GOA_EXPENSES.map((e) => e.input));
    expect(group.settlements).toStrictEqual([GOA_SETTLEMENT]);
    expect(JSON.stringify(group)).not.toContain('owedMinor');
  });

  it('keeps the order the server works in: people as stored, members as listed, expenses and payments as made, splits as typed', () => {
    const state = goaState();
    state.groups[0].memberRefs = [ASHA, CHEN, BEN];
    state.expenses.reverse(); // the guest's lists show the newest first: whatever order they are held in, they go oldest first
    state.expenses[0].splits.reverse(); // the newest expense, with its people in another order
    state.settlements.push({ ...state.settlements[0], ref: 'earlier', amountMinor: 100, seq: 5 });
    const typedOrder = state.expenses[0].splits.map((s) => s.ref);

    const document = toLedgerExport(state);
    const [group] = document.groups;

    expect(document.people.map((p) => p.id)).toEqual([ASHA, BEN, CHEN]);
    expect(group.memberIds).toEqual([ASHA, CHEN, BEN]);
    expect(group.expenses.map((e) => e.description)).toEqual(GOA_EXPENSES.map((e) => e.input.description));
    expect(group.expenses[3].splits.map((s) => s.personId)).toEqual(typedOrder);
    expect(group.settlements.map((s) => s.amountMinor)).toEqual([100, GOA_SETTLEMENT.amountMinor]);
  });
});

describe('what a tab holds', () => {
  beforeEach(() => sessionStorage.clear());

  it('counts the people besides the guest, the groups, the expenses and the payments, in words that name no one', () => {
    const summary = summarize(goaState());

    expect(summary).toEqual({ people: 2, groups: 1, expenses: 4, payments: 1 });
    expect(countsText(summary!)).toBe('2 people, 1 group, 4 expenses, 1 payment');
  });

  it('counts a friend added before any group, so they are not lost', () => {
    const ledger = new GuestLedger();
    ledger.addPerson('Ben');

    expect(summarize(ledger.data)).toEqual({ people: 1, groups: 0, expenses: 0, payments: 0 });
    expect(countsText(summarize(ledger.data)!)).toBe('1 person');
  });

  it('is nothing for a guest who only chose a name and a currency', () => {
    const ledger = new GuestLedger();
    expect(summarize(ledger.data)).toBeNull();

    ledger.updateMe('Asha', 'INR');

    expect(summarize(ledger.data)).toBeNull();
  });
});
