import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Observable } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ASHA,
  BEN,
  CHEN,
  GOA,
  GOA_COMPUTE_REQUEST,
  GOA_COMPUTE_RESPONSE,
  GOA_EXPENSES,
  GOA_SETTLEMENT,
} from './contract-examples';
import { ExpenseInput, GuestComputeResponse } from './contract';
import { CANT_CALCULATE } from './guest-calculator';
import { GuestBackend } from './guest-backend';
import { GuestLedger } from './guest-ledger';
import { HostContext } from './host-context';
import { errorMessage } from './util';

const API = 'https://api.example.com/api/v1/expenses';
const SPLIT = `${API}/guest/split`;
const COMPUTE = `${API}/guest/compute`;

/** Makes the ledger's refs the contract examples' labels, in the order they are asked for; after that, real UUIDs. */
function refs(...labels: string[]): void {
  const real = crypto.randomUUID.bind(crypto);
  const queue = [...labels];
  vi.spyOn(crypto, 'randomUUID').mockImplementation(() => (queue.shift() ?? real()) as ReturnType<typeof crypto.randomUUID>);
}

interface Outcome<T> {
  value?: T;
  error?: { status: number };
  done: boolean;
}

function watch<T>(source: Observable<T>): Outcome<T> {
  const outcome: Outcome<T> = { done: false };
  source.subscribe({ next: (v) => (outcome.value = v), error: (e) => (outcome.error = e), complete: () => (outcome.done = true) });
  return outcome;
}

const message = (o: Outcome<unknown>): string => errorMessage(o.error);

describe('GuestBackend', () => {
  let backend: GuestBackend;
  let ledger: GuestLedger;
  let http: HttpTestingController;

  beforeEach(() => {
    sessionStorage.clear();
    refs(ASHA, BEN, CHEN, GOA);
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection(), provideHttpClient(), provideHttpClientTesting()] });
    TestBed.inject(HostContext).apiBaseUrl.set(API);
    ledger = TestBed.inject(GuestLedger);
    backend = TestBed.inject(GuestBackend);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    vi.restoreAllMocks();
  });

  /** Asha, Ben and Chen in the group goa, no money yet. */
  function trip(): void {
    backend.updateMe({ label: 'Asha', defaultCurrency: 'INR' }).subscribe();
    backend.createPerson({ name: 'Ben', email: 'ben@example.com' }).subscribe();
    backend.createPerson({ name: 'Chen' }).subscribe();
    backend.createGroup({ name: 'Goa trip', currency: 'INR', memberIds: [BEN, CHEN] }).subscribe();
  }

  /** The whole Goa trip of the contract's examples: four expenses, answered as the contract's examples answer, and a payment. */
  function goaTrip(): void {
    trip();
    for (const { input, splitRequest, splitResponse } of GOA_EXPENSES) {
      backend.createExpense(GOA, input).subscribe();
      const req = http.expectOne(SPLIT);
      expect(req.request.body).toEqual(splitRequest);
      req.flush(splitResponse);
    }
    backend.createSettlement(GOA, GOA_SETTLEMENT).subscribe();
  }

  /** Answers the whole-ledger call with `response`, after checking it is the contract's example request. */
  function answerCompute(response: GuestComputeResponse = GOA_COMPUTE_RESPONSE): void {
    const req = http.expectOne(COMPUTE);
    expect(req.request.body).toEqual(GOA_COMPUTE_REQUEST);
    req.flush(response);
  }

  describe('the contract’s Goa trip', () => {
    it('keeps each expense as the contract shows it: what was typed next to what each person owes', () => {
      goaTrip();

      const page = watch(backend.expenses(GOA));

      expect(page.value?.nextBefore).toBeNull();
      const shown = page.value?.items.map((e) => [e.description, e.version, e.amountMinor, e.paidByPersonId, e.splitType, e.date, e.splits]);
      expect(shown).toEqual([
        ['Scooter rental', 0, 10000, ASHA, 'SHARES', '2026-12-24', [{ personId: ASHA, value: 1, owedMinor: 1429 }, { personId: BEN, value: 2, owedMinor: 2857 }, { personId: CHEN, value: 4, owedMinor: 5714 }]],
        ['Hotel', 0, 9999, CHEN, 'PERCENT', '2026-12-23', [{ personId: ASHA, value: 3334, owedMinor: 3333 }, { personId: BEN, value: 3333, owedMinor: 3333 }, { personId: CHEN, value: 3333, owedMinor: 3333 }]],
        ['Taxi to the airport', 0, 12000, BEN, 'EXACT', '2026-12-23', [{ personId: ASHA, value: 7000, owedMinor: 7000 }, { personId: BEN, value: 3000, owedMinor: 3000 }, { personId: CHEN, value: 2000, owedMinor: 2000 }]],
        ['Dinner at the beach shack', 0, 10001, ASHA, 'EQUAL', '2026-12-22', [{ personId: ASHA, value: null, owedMinor: 3334 }, { personId: BEN, value: null, owedMinor: 3334 }, { personId: CHEN, value: null, owedMinor: 3333 }]],
      ]);
      expect(watch(backend.settlements(GOA)).value?.items.map((s) => [s.fromPersonId, s.toPersonId, s.amountMinor, s.date])).toEqual([[CHEN, ASHA, 4381, '2026-12-25']]);
    });

    it('asks the calculator once for the whole ledger and shows its numbers in the shapes of the contract', () => {
      goaTrip();

      const overview = watch(backend.overview());
      answerCompute();
      // The group, its balances and every person's balance are read from the same answer: no second call.
      const group = watch(backend.group(GOA));
      const balances = watch(backend.balances(GOA));
      const people = watch(backend.peopleBalances());
      http.expectNone(COMPUTE);

      expect(overview.value).toEqual({
        me: { selfPersonId: ASHA, label: 'Asha', defaultCurrency: 'INR' },
        groups: [{ id: GOA, name: 'Goa trip', currency: 'INR', memberCount: 3, myBalanceMinor: 524 }],
        totals: [{ currency: 'INR', owedToMeMinor: 524, iOweMinor: 0 }],
      });
      expect(group.value).toEqual({
        id: GOA,
        name: 'Goa trip',
        currency: 'INR',
        memberCount: 3,
        myBalanceMinor: 524,
        version: 0,
        members: [{ personId: ASHA, name: 'Asha' }, { personId: BEN, name: 'Ben' }, { personId: CHEN, name: 'Chen' }],
      });
      expect(balances.value).toEqual({
        currency: 'INR',
        balances: [{ personId: ASHA, netMinor: 524 }, { personId: BEN, netMinor: -524 }, { personId: CHEN, netMinor: 0 }],
        simplified: [{ fromPersonId: BEN, toPersonId: ASHA, amountMinor: 524 }],
        original: [
          { fromPersonId: BEN, toPersonId: CHEN, amountMinor: 1333 },
          { fromPersonId: CHEN, toPersonId: ASHA, amountMinor: 1333 },
          { fromPersonId: ASHA, toPersonId: BEN, amountMinor: 809 },
        ],
      });
      expect(people.value).toEqual({
        people: [
          { personId: ASHA, byCurrency: [{ currency: 'INR', netMinor: 524 }] },
          { personId: BEN, byCurrency: [{ currency: 'INR', netMinor: -524 }] },
          { personId: CHEN, byCurrency: [{ currency: 'INR', netMinor: 0 }] },
        ],
      });
    });

    it('asks again after a change, and not before', () => {
      goaTrip();
      watch(backend.overview());
      answerCompute();

      backend.updateMe({ label: 'Asha V', defaultCurrency: 'INR' }).subscribe();
      watch(backend.overview());

      http.expectOne(COMPUTE).flush(GOA_COMPUTE_RESPONSE);
    });

    it('lists activity newest first, with what each expense means for the guest worked out from what is stored', () => {
      goaTrip();

      const activity = watch(backend.activity());

      expect(activity.value?.nextBefore).toBeNull();
      const items = activity.value?.items ?? [];
      expect(items.map((a) => [a.type, a.description, a.amountMinor, a.myPositionMinor])).toEqual([
        ['PAYMENT', null, 4381, null],
        ['EXPENSE', 'Scooter rental', 10000, 8571], // paid 10000, own share 1429: the contract's example
        ['EXPENSE', 'Hotel', 9999, -3333],
        ['EXPENSE', 'Taxi to the airport', 12000, -7000],
        ['EXPENSE', 'Dinner at the beach shack', 10001, 6667],
      ]);
      expect(items[0]).toMatchObject({
        type: 'PAYMENT',
        groupId: GOA,
        groupName: 'Goa trip',
        currency: 'INR',
        paidBy: { personId: CHEN, name: 'Chen' },
        to: { personId: ASHA, name: 'Asha' },
        date: '2026-12-25',
      });
      expect(items[1]).toMatchObject({ paidBy: { personId: ASHA, name: 'Asha' }, to: null, date: '2026-12-24' });
      expect(items[1].createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/);
    });

    it('gives an expense the guest is not part of no position', () => {
      trip();
      backend.createExpense(GOA, { ...GOA_EXPENSES[0].input, paidByPersonId: BEN, splits: [{ personId: BEN, value: null }, { personId: CHEN, value: null }] }).subscribe();
      http.expectOne(SPLIT).flush({ owed: [{ ref: BEN, owedMinor: 5001 }, { ref: CHEN, owedMinor: 5000 }] });

      expect(watch(backend.activity()).value?.items[0].myPositionMinor).toBeNull();
    });
  });

  describe('with nothing to calculate', () => {
    it('needs no call while there is no money in the ledger', () => {
      trip();

      const overview = watch(backend.overview());
      const balances = watch(backend.balances(GOA));
      const group = watch(backend.group(GOA));
      const people = watch(backend.peopleBalances());

      expect(overview.value?.groups).toEqual([{ id: GOA, name: 'Goa trip', currency: 'INR', memberCount: 3, myBalanceMinor: 0 }]);
      expect(overview.value?.totals).toEqual([]);
      expect(balances.value).toEqual({
        currency: 'INR',
        balances: [{ personId: ASHA, netMinor: 0 }, { personId: BEN, netMinor: 0 }, { personId: CHEN, netMinor: 0 }],
        simplified: [],
        original: [],
      });
      expect(group.value?.myBalanceMinor).toBe(0);
      expect(people.value?.people.map((p) => p.byCurrency)).toEqual([[], [], []]);
      http.expectNone(COMPUTE);
    });

    it('is an empty home screen for a guest with nothing yet', () => {
      const overview = watch(backend.overview());

      expect(overview.value).toEqual({ me: { selfPersonId: ASHA, label: 'You', defaultCurrency: null }, groups: [], totals: [] });
      http.expectNone(COMPUTE);
    });
  });

  describe('when the calculator is out of reach', () => {
    it('fails what needs a number, says so in words, and tries again when asked', () => {
      goaTrip();

      const overview = watch(backend.overview());
      http.expectOne(COMPUTE).flush({}, { status: 503, statusText: 'Service Unavailable' });
      const balances = watch(backend.balances(GOA));

      expect(message(overview)).toBe(CANT_CALCULATE);
      http.expectOne(COMPUTE).flush(GOA_COMPUTE_RESPONSE);
      expect(balances.value?.balances).toHaveLength(3);
    });

    it('keeps the lists and the edits that need no number working', () => {
      goaTrip();
      watch(backend.overview());
      http.expectOne(COMPUTE).error(new ProgressEvent('error'));

      expect(watch(backend.people()).value?.map((p) => p.name)).toEqual(['Chen', 'Ben', 'Asha']);
      expect(watch(backend.expenses(GOA)).value?.items).toHaveLength(4);
      expect(watch(backend.settlements(GOA)).value?.items).toHaveLength(1);
      expect(watch(backend.activity()).value?.items).toHaveLength(5);
      expect(watch(backend.createPerson({ name: 'Dev' })).value?.name).toBe('Dev');
      expect(watch(backend.createGroup({ name: 'Another', currency: 'INR' })).value?.name).toBe('Another');
      http.expectNone(COMPUTE);
    });
  });

  describe('saving an expense', () => {
    const dinner = GOA_EXPENSES[0];

    it('uses the answer the preview already got when nothing has changed since', () => {
      trip();
      backend.split(dinner.splitRequest).subscribe(); // the form's preview
      http.expectOne(SPLIT).flush(dinner.splitResponse);

      const saved = watch(backend.createExpense(GOA, dinner.input));

      http.expectNone(SPLIT);
      expect(saved.value?.splits.map((s) => s.owedMinor)).toEqual([3334, 3334, 3333]);
    });

    it('asks again for a preview that has gone stale, and stores the new answer', () => {
      trip();
      backend.split(dinner.splitRequest).subscribe();
      http.expectOne(SPLIT).flush(dinner.splitResponse);

      const saved = watch(backend.createExpense(GOA, { ...dinner.input, amountMinor: 10002 }));

      const req = http.expectOne(SPLIT);
      expect(req.request.body).toEqual({ ...dinner.splitRequest, amountMinor: 10002 });
      req.flush({ owed: [{ ref: ASHA, owedMinor: 3334 }, { ref: BEN, owedMinor: 3334 }, { ref: CHEN, owedMinor: 3334 }] });
      expect(saved.value?.amountMinor).toBe(10002);
      expect(saved.value?.splits.map((s) => s.owedMinor)).toEqual([3334, 3334, 3334]);
      expect(ledger.data.expenses).toHaveLength(1);
    });

    it('refuses what the ledger refuses without spending a calculator call', () => {
      trip();
      const refused = (body: ExpenseInput, status: number): void => {
        const outcome = watch(backend.createExpense(GOA, body));
        expect(outcome.error?.status).toBe(status);
      };

      refused({ ...dinner.input, amountMinor: 0 }, 400);
      refused({ ...dinner.input, paidByPersonId: 'stranger' }, 404);
      refused({ ...dinner.input, description: '' }, 400);
      expect(watch(backend.createExpense('nowhere', dinner.input)).error?.status).toBe(404);

      http.expectNone(SPLIT);
      expect(ledger.data.expenses).toEqual([]);
    });

    it('stores nothing when the calculator refuses or is busy, and asks again next time', () => {
      trip();

      const busy = watch(backend.createExpense(GOA, dinner.input));
      http.expectOne(SPLIT).flush({}, { status: 429, statusText: 'Too Many Requests', headers: { 'Retry-After': '3' } });
      const refused = watch(backend.createExpense(GOA, { ...dinner.input, amountMinor: 10003 }));
      http.expectOne(SPLIT).flush({ status: 400, error: 'Bad Request', message: 'The amounts add up to 11000 but the expense is 12000.' }, { status: 400, statusText: 'Bad Request' });

      expect(message(busy)).toBe('Too many requests. Wait a moment, then try again.');
      expect(message(refused)).toBe('The amounts add up to 11000 but the expense is 12000.');
      expect(ledger.data.expenses).toEqual([]);
      const again = watch(backend.createExpense(GOA, dinner.input));
      http.expectOne(SPLIT).flush(dinner.splitResponse);
      expect(again.value?.description).toBe('Dinner at the beach shack');
    });

    it('stops at the cap with a message, before spending a calculator call', () => {
      trip();
      for (let i = 0; i < 150; i++) ledger.addExpense(GOA, { ...dinner.input, splits: [{ personId: ASHA, value: null }] }, [{ ref: ASHA, owedMinor: 10001 }]);

      const outcome = watch(backend.createExpense(GOA, dinner.input));

      http.expectNone(SPLIT);
      expect(outcome.error?.status).toBe(409);
      expect(message(outcome)).toBe('A guest can add up to 150 expenses.');
    });
  });

  describe('editing an expense', () => {
    it('reopens as typed: the percentages and shares are kept, not only what each person owes', () => {
      trip();
      backend.createExpense(GOA, GOA_EXPENSES[2].input).subscribe();
      http.expectOne(SPLIT).flush(GOA_EXPENSES[2].splitResponse);
      const stored = watch(backend.expenses(GOA)).value?.items[0];

      const edited = watch(
        backend.updateExpense(GOA, stored?.id as string, { ...GOA_EXPENSES[2].input, amountMinor: 9998, description: 'Hotel (late checkout)', version: stored?.version as number }),
      );
      const req = http.expectOne(SPLIT);
      expect(req.request.body).toMatchObject({ amountMinor: 9998, splitType: 'PERCENT' });
      req.flush({ owed: [{ ref: ASHA, owedMinor: 3333 }, { ref: BEN, owedMinor: 3333 }, { ref: CHEN, owedMinor: 3332 }] });

      expect(stored?.splits.map((s) => s.value)).toEqual([3334, 3333, 3333]);
      expect(edited.value).toMatchObject({ id: stored?.id, version: 1, description: 'Hotel (late checkout)', amountMinor: 9998 });
      expect(edited.value?.splits.map((s) => [s.value, s.owedMinor])).toEqual([[3334, 3333], [3333, 3333], [3333, 3332]]);
      expect(watch(backend.expenses(GOA)).value?.items).toHaveLength(1);
    });

    it('answers 409 for a version that is not the one read, without asking the calculator', () => {
      trip();
      backend.createExpense(GOA, GOA_EXPENSES[0].input).subscribe();
      http.expectOne(SPLIT).flush(GOA_EXPENSES[0].splitResponse);
      const stored = watch(backend.expenses(GOA)).value?.items[0];

      const outcome = watch(backend.updateExpense(GOA, stored?.id as string, { ...GOA_EXPENSES[0].input, version: 5 }));

      expect(outcome.error?.status).toBe(409);
      expect(message(outcome)).toBe('This was changed after you read it. Reload and try again.');
      http.expectNone(SPLIT);
    });
  });

  describe('groups and people', () => {
    it('keeps the guest in every group, answers 409 for a stale version and fixes the currency once there is money', () => {
      trip();
      const group = watch(backend.group(GOA)).value;
      expect(group?.members.map((m) => m.name)).toEqual(['Asha', 'Ben', 'Chen']);
      expect(group?.version).toBe(0);

      const renamed = watch(backend.updateGroup(GOA, { name: 'Goa 2026', currency: 'INR', version: 0 }));
      expect(renamed.value).toMatchObject({ name: 'Goa 2026', version: 1 });
      expect(watch(backend.updateGroup(GOA, { name: 'Again', currency: 'INR', version: 0 })).error?.status).toBe(409);

      backend.createExpense(GOA, GOA_EXPENSES[0].input).subscribe();
      http.expectOne(SPLIT).flush(GOA_EXPENSES[0].splitResponse);
      expect(message(watch(backend.updateGroup(GOA, { name: 'Goa 2026', currency: 'USD', version: 1 })))).toContain('can’t change once');
      http.expectNone(COMPUTE);
    });

    it('does not delete a group that is not settled up, unless it is forced', () => {
      goaTrip();

      const refused = watch(backend.deleteGroup(GOA));
      answerCompute();
      expect(refused.error?.status).toBe(409);
      expect(message(refused)).toContain('isn’t settled up');
      expect(ledger.data.groups).toHaveLength(1);

      const forced = watch(backend.deleteGroup(GOA, true));
      expect(forced.done).toBe(true);
      expect(ledger.data.groups).toEqual([]);
      expect(ledger.data.expenses).toEqual([]);
      http.expectNone(COMPUTE);
    });

    it('deletes a group that is settled up without being forced', () => {
      goaTrip();
      const settled: GuestComputeResponse = {
        ...GOA_COMPUTE_RESPONSE,
        groups: [{ ref: GOA, balances: [{ ref: ASHA, netMinor: 0 }, { ref: BEN, netMinor: 0 }, { ref: CHEN, netMinor: 0 }], simplified: [], original: [] }],
      };

      const outcome = watch(backend.deleteGroup(GOA));
      answerCompute(settled);

      expect(outcome.done).toBe(true);
      expect(ledger.data.groups).toEqual([]);
    });

    it('deletes a group that has no money without asking anyone', () => {
      trip();

      expect(watch(backend.deleteGroup(GOA)).done).toBe(true);

      http.expectNone(COMPUTE);
    });

    it('adds and removes members, and does not remove or delete a person who is in use', () => {
      goaTrip();
      const dev = watch(backend.createPerson({ name: 'Dev' })).value?.id as string;

      const added = watch(backend.addMember(GOA, dev));
      http.expectOne(COMPUTE).flush({ ...GOA_COMPUTE_RESPONSE }); // the detail carries the guest's balance
      expect(added.value?.members.map((m) => m.name)).toEqual(['Asha', 'Ben', 'Chen', 'Dev']);
      expect(added.value?.memberCount).toBe(4);

      expect(watch(backend.removeMember(GOA, BEN)).error?.status).toBe(409);
      expect(watch(backend.deletePerson(BEN)).error?.status).toBe(409);
      expect(watch(backend.removeMember(GOA, dev)).done).toBe(true);
      expect(watch(backend.deletePerson(dev)).done).toBe(true);
    });

    it('shows an email only masked, and keeps the stored one when an edit leaves it out', () => {
      trip();

      const people = watch(backend.people()).value ?? [];

      expect(people).toEqual([
        { id: CHEN, name: 'Chen', isSelf: false },
        { id: BEN, name: 'Ben', emailMasked: 'b***@example.com', isSelf: false },
        { id: ASHA, name: 'Asha', isSelf: true },
      ]);
      expect(JSON.stringify(people)).not.toContain('ben@example.com');
      expect(watch(backend.updatePerson(BEN, { name: 'Ben K' })).value).toEqual({ id: BEN, name: 'Ben K', emailMasked: 'b***@example.com', isSelf: false });
      expect(watch(backend.updatePerson(BEN, { name: 'Ben K', email: null })).value).toEqual({ id: BEN, name: 'Ben K', isSelf: false });
      expect(watch(backend.updatePerson(ASHA, { name: 'Someone' })).error?.status).toBe(409);
    });
  });

  describe('long lists', () => {
    /** 60 single-person expenses on 60 different days, put in straight through the ledger. */
    function sixty(): void {
      trip();
      for (let i = 0; i < 60; i++) {
        const date = new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
        ledger.addExpense(GOA, { ...GOA_EXPENSES[0].input, description: `Expense ${i}`, date, splits: [{ personId: ASHA, value: null }] }, [{ ref: ASHA, owedMinor: 10001 }]);
      }
    }

    it('gives 50 at a time, and a change between two pages moves nothing', () => {
      sixty();

      const first = watch(backend.expenses(GOA)).value;
      ledger.addExpense(GOA, { ...GOA_EXPENSES[0].input, description: 'Added in between', date: '2027-06-01', splits: [{ personId: ASHA, value: null }] }, [{ ref: ASHA, owedMinor: 10001 }]);
      const second = watch(backend.expenses(GOA, first?.nextBefore as string)).value;

      expect(first?.items).toHaveLength(50);
      expect(first?.items[0].description).toBe('Expense 59');
      expect(first?.nextBefore).not.toBeNull();
      expect(second?.items.map((e) => e.description)).toEqual(Array.from({ length: 10 }, (_, i) => `Expense ${9 - i}`));
      expect(second?.nextBefore).toBeNull();
    });

    it('pages the activity the same way, across expenses and payments', () => {
      sixty();
      for (let i = 0; i < 5; i++) ledger.addSettlement(GOA, { fromPersonId: BEN, toPersonId: ASHA, amountMinor: 100, date: '2027-01-0' + (i + 1) });

      const first = watch(backend.activity()).value;
      const second = watch(backend.activity(first?.nextBefore as string)).value;

      expect(first?.items).toHaveLength(50);
      expect(first?.items.slice(0, 5).every((a) => a.type === 'PAYMENT')).toBe(true);
      expect(second?.items).toHaveLength(15);
      expect(second?.nextBefore).toBeNull();
      const ids = [...(first?.items ?? []), ...(second?.items ?? [])].map((a) => a.id);
      expect(new Set(ids).size).toBe(65);
    });

    it('refuses a page marker it did not give out', () => {
      trip();

      expect(watch(backend.expenses(GOA, 'garbage')).error?.status).toBe(400);
      expect(watch(backend.activity('2026-12-25')).error?.status).toBe(400);
    });
  });

  describe('the guest', () => {
    it('is told apart from every other person by the id the contract calls selfPersonId', () => {
      const me = watch(backend.me()).value;
      const updated = watch(backend.updateMe({ label: 'Asha', defaultCurrency: 'INR' })).value;

      expect(me).toEqual({ selfPersonId: ASHA, label: 'You', defaultCurrency: null });
      expect(updated).toEqual({ selfPersonId: ASHA, label: 'Asha', defaultCurrency: 'INR' });
    });
  });
});
