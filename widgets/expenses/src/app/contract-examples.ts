/**
 * The worked examples of the contract (labs-service docs/api/hisab-barabar-v1.openapi.yaml), as a guest sees them: the Goa
 * trip of asha, ben and chen in group goa, in INR. The specs use them as fixtures, so the widget is held to the same numbers
 * as the server's own examples. Nothing here is part of the widget.
 */
import { ExpenseInput, GuestComputeRequest, GuestComputeResponse, GuestSplitRequest, GuestSplitResponse, LedgerExport, SettlementInput } from './models';

export const ASHA = 'asha';
export const BEN = 'ben';
export const CHEN = 'chen';
export const GOA = 'goa';

export interface GoaExpense {
  /** What the form sends. */
  input: ExpenseInput;
  /** What the calculator is asked: the contract's GuestSplit...Request example. */
  splitRequest: GuestSplitRequest;
  /** What it answers: the contract's GuestSplit...Response example. */
  splitResponse: GuestSplitResponse;
}

const three = (values: (number | null)[]) => [ASHA, BEN, CHEN].map((ref, i) => ({ ref, value: values[i] }));
const owed = (amounts: number[]): GuestSplitResponse => ({ owed: [ASHA, BEN, CHEN].map((ref, i) => ({ ref, owedMinor: amounts[i] })) });
const expense = (description: string, amountMinor: number, paidBy: string, splitType: ExpenseInput['splitType'], date: string, values: (number | null)[]): ExpenseInput => ({
  description,
  amountMinor,
  paidByPersonId: paidBy,
  splitType,
  date,
  splits: three(values).map((s) => ({ personId: s.ref, value: s.value })),
});

export const GOA_EXPENSES: GoaExpense[] = [
  {
    input: expense('Dinner at the beach shack', 10001, ASHA, 'EQUAL', '2026-12-22', [null, null, null]),
    splitRequest: { currency: 'INR', amountMinor: 10001, splitType: 'EQUAL', splits: three([null, null, null]) },
    splitResponse: owed([3334, 3334, 3333]),
  },
  {
    input: expense('Taxi to the airport', 12000, BEN, 'EXACT', '2026-12-23', [7000, 3000, 2000]),
    splitRequest: { currency: 'INR', amountMinor: 12000, splitType: 'EXACT', splits: three([7000, 3000, 2000]) },
    splitResponse: owed([7000, 3000, 2000]),
  },
  {
    input: expense('Hotel', 9999, CHEN, 'PERCENT', '2026-12-23', [3334, 3333, 3333]),
    splitRequest: { currency: 'INR', amountMinor: 9999, splitType: 'PERCENT', splits: three([3334, 3333, 3333]) },
    splitResponse: owed([3333, 3333, 3333]),
  },
  {
    input: expense('Scooter rental', 10000, ASHA, 'SHARES', '2026-12-24', [1, 2, 4]),
    splitRequest: { currency: 'INR', amountMinor: 10000, splitType: 'SHARES', splits: three([1, 2, 4]) },
    splitResponse: owed([1429, 2857, 5714]),
  },
];

/** Chen paid Asha 4381. */
export const GOA_SETTLEMENT: SettlementInput = { fromPersonId: CHEN, toPersonId: ASHA, amountMinor: 4381, date: '2026-12-25' };

/** GuestComputeGoaRequest. */
export const GOA_COMPUTE_REQUEST: GuestComputeRequest = {
  selfRef: ASHA,
  people: [{ ref: ASHA }, { ref: BEN }, { ref: CHEN }],
  groups: [
    {
      ref: GOA,
      currency: 'INR',
      memberRefs: [ASHA, BEN, CHEN],
      expenses: [
        { paidByRef: ASHA, amountMinor: 10001, splits: [{ ref: ASHA, owedMinor: 3334 }, { ref: BEN, owedMinor: 3334 }, { ref: CHEN, owedMinor: 3333 }] },
        { paidByRef: BEN, amountMinor: 12000, splits: [{ ref: ASHA, owedMinor: 7000 }, { ref: BEN, owedMinor: 3000 }, { ref: CHEN, owedMinor: 2000 }] },
        { paidByRef: CHEN, amountMinor: 9999, splits: [{ ref: ASHA, owedMinor: 3333 }, { ref: BEN, owedMinor: 3333 }, { ref: CHEN, owedMinor: 3333 }] },
        { paidByRef: ASHA, amountMinor: 10000, splits: [{ ref: ASHA, owedMinor: 1429 }, { ref: BEN, owedMinor: 2857 }, { ref: CHEN, owedMinor: 5714 }] },
      ],
      settlements: [{ fromRef: CHEN, toRef: ASHA, amountMinor: 4381 }],
    },
  ],
};

/** GuestComputeGoaResponse: Asha +524, Ben -524, Chen 0. */
export const GOA_COMPUTE_RESPONSE: GuestComputeResponse = {
  groups: [
    {
      ref: GOA,
      balances: [{ ref: ASHA, netMinor: 524 }, { ref: BEN, netMinor: -524 }, { ref: CHEN, netMinor: 0 }],
      simplified: [{ fromRef: BEN, toRef: ASHA, amountMinor: 524 }],
      original: [
        { fromRef: BEN, toRef: CHEN, amountMinor: 1333 },
        { fromRef: CHEN, toRef: ASHA, amountMinor: 1333 },
        { fromRef: ASHA, toRef: BEN, amountMinor: 809 },
      ],
    },
  ],
  people: [
    { ref: ASHA, byCurrency: [{ currency: 'INR', netMinor: 524 }] },
    { ref: BEN, byCurrency: [{ currency: 'INR', netMinor: -524 }] },
    { ref: CHEN, byCurrency: [{ currency: 'INR', netMinor: 0 }] },
  ],
  totals: [{ currency: 'INR', owedToMeMinor: 524, iOweMinor: 0 }],
};

/** GuestComputeEmptyRequest and GuestComputeEmptyResponse: how the widget warms the service. */
export const EMPTY_COMPUTE_REQUEST: GuestComputeRequest = { selfRef: 'me', people: [], groups: [] };
export const EMPTY_COMPUTE_RESPONSE: GuestComputeResponse = { groups: [], people: [], totals: [] };

/** The two people of LedgerImportGuest. A guest's refs are UUIDs, and in the document they are only keys. */
export const IMPORT_ASHA = '7c9e2d41-3b58-4f6a-a1d0-5e8b94c2f307';
export const IMPORT_BEN = 'b2f4a8d6-19c3-4e75-8a02-d6c1e97f3b54';

/** LedgerImportGuest: a guest's ledger after signing in, as POST /import takes it. Asha is the owner; Ben carries an email. */
export const IMPORT_GUEST: LedgerExport = {
  format: 'LedgerExport',
  formatVersion: 1,
  people: [
    { id: IMPORT_ASHA, name: 'Asha', isSelf: true },
    { id: IMPORT_BEN, name: 'Ben', email: 'ben@example.com', isSelf: false },
  ],
  groups: [
    {
      name: 'Goa trip',
      currency: 'INR',
      memberIds: [IMPORT_ASHA, IMPORT_BEN],
      expenses: [
        {
          description: 'Dinner at the beach shack',
          amountMinor: 10001,
          paidByPersonId: IMPORT_ASHA,
          splitType: 'EQUAL',
          date: '2026-12-22',
          splits: [
            { personId: IMPORT_ASHA, value: null },
            { personId: IMPORT_BEN, value: null },
          ],
        },
      ],
      settlements: [],
    },
  ],
};
