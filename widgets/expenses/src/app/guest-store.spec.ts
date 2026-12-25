import { HttpErrorResponse } from '@angular/common/http';
import { Observable } from 'rxjs';
import { beforeEach, describe, expect, it } from 'vitest';
import { GUEST_STORAGE_KEY, GuestStore, computeSplit, pairwise, simplify } from './guest-store';
import { CreateExpenseRequest } from './models';

/** The store answers synchronously (every call is `of`/`throwError`), so a subscribe-and-return helper is enough. */
function val<T>(o: Observable<T>): T {
  let result: T | undefined;
  let error: unknown;
  o.subscribe({ next: (v) => (result = v), error: (e) => (error = e) });
  if (error) throw error;
  return result as T;
}

function failure(o: Observable<unknown>): HttpErrorResponse {
  try {
    val(o);
  } catch (e) {
    return e as HttpErrorResponse;
  }
  throw new Error('expected the call to fail');
}

const ME = 'you@guest.local';
const expense = (over: Partial<CreateExpenseRequest> = {}): CreateExpenseRequest => ({
  description: 'Dinner',
  amount: 90,
  paidByEmail: ME,
  splitType: 'EQUAL',
  date: '2026-12-24',
  splits: [{ email: ME, value: null }, { email: 'bob@example.com', value: null }, { email: 'carol@example.com', value: null }],
  ...over,
});

describe('GuestStore', () => {
  let store: GuestStore;
  let groupId: number;

  beforeEach(() => {
    sessionStorage.clear();
    store = new GuestStore();
    groupId = val(store.createGroup({ name: 'Trip', currency: 'USD', memberEmails: ['bob@example.com', 'carol@example.com'] })).id;
  });

  it('starts as a person called You, with no groups', () => {
    sessionStorage.clear();
    const fresh = new GuestStore();
    expect(val(fresh.me())).toMatchObject({ email: ME, displayName: 'You', registered: true });
    expect(val(fresh.groups())).toEqual([]);
  });

  it('creates a group with the guest and invited people, and lists it with a zero balance', () => {
    const detail = val(store.group(groupId));
    expect(detail.members.map((m) => m.email)).toEqual([ME, 'bob@example.com', 'carol@example.com']);
    expect(detail.createdBy.email).toBe(ME);
    expect(val(store.groups())).toEqual([{ id: groupId, name: 'Trip', currency: 'USD', memberCount: 3, myBalance: 0 }]);
  });

  it('splits an expense equally and works out who owes the payer', () => {
    const e = val(store.createExpense(groupId, expense()));
    expect(e.splits.map((s) => s.owed)).toEqual([30, 30, 30]);

    const b = val(store.balances(groupId));
    expect(b.balances.map((x) => [x.user.email, x.net])).toEqual([[ME, 60], ['bob@example.com', -30], ['carol@example.com', -30]]);
    expect(b.simplified.map((t) => [t.from.email, t.to.email, t.amount])).toEqual([
      ['bob@example.com', ME, 30],
      ['carol@example.com', ME, 30],
    ]);
    expect(val(store.groups())[0].myBalance).toBe(60);
  });

  it('never loses a cent when the total does not divide evenly', () => {
    const e = val(store.createExpense(groupId, expense({ amount: 100 })));
    const owed = e.splits.map((s) => s.owed);
    expect(owed.reduce((a, b) => a + b, 0)).toBeCloseTo(100, 10);
    expect([...owed].sort((a, b) => a - b)).toEqual([33.33, 33.33, 33.34]);
  });

  it('supports exact, percent and shares splits', () => {
    const exact = val(store.createExpense(groupId, expense({ amount: 100, splitType: 'EXACT', splits: [
      { email: ME, value: 50 }, { email: 'bob@example.com', value: 30 }, { email: 'carol@example.com', value: 20 }] })));
    expect(exact.splits.map((s) => s.owed)).toEqual([50, 30, 20]);

    const percent = val(store.createExpense(groupId, expense({ amount: 200, splitType: 'PERCENT', splits: [
      { email: ME, value: 50 }, { email: 'bob@example.com', value: 25 }, { email: 'carol@example.com', value: 25 }] })));
    expect(percent.splits.map((s) => s.owed)).toEqual([100, 50, 50]);

    const shares = val(store.createExpense(groupId, expense({ amount: 90, splitType: 'SHARES', splits: [
      { email: ME, value: 1 }, { email: 'bob@example.com', value: 2 }, { email: 'carol@example.com', value: 0 }] })));
    expect(shares.splits.map((s) => s.owed)).toEqual([30, 60, 0]);
  });

  it('explains what is wrong with a split', () => {
    expect(failure(store.createExpense(groupId, expense({ splitType: 'PERCENT', splits: [
      { email: ME, value: 60 }, { email: 'bob@example.com', value: 30 }] }))).error.message).toContain('total 100%');
    expect(failure(store.createExpense(groupId, expense({ amount: 100, splitType: 'EXACT', splits: [
      { email: ME, value: 50 }, { email: 'bob@example.com', value: 30 }] }))).error.message).toBe('20 USD is still unassigned.');
    expect(failure(store.createExpense(groupId, expense({ amount: 0 }))).error.message).toBe('The amount must be greater than zero.');
    expect(failure(store.createExpense(groupId, expense({ amount: 10.123 }))).error.message).toContain('at most 2 decimal places');
    expect(failure(store.createExpense(groupId, expense({ paidByEmail: 'nobody@example.com' }))).error.message)
      .toContain('isn’t in this group yet');
    expect(failure(store.createExpense(groupId, expense({ splits: [{ email: ME, value: null }, { email: ME, value: null }] }))).error.message)
      .toContain('appears more than once');
    expect(failure(store.createExpense(groupId, expense({ splits: [] }))).error.message).toBe('Choose at least one person to split with.');
  });

  it('answers errors the way the server does (an HTTP error carrying {message})', () => {
    const e = failure(store.group(999));
    expect(e).toBeInstanceOf(HttpErrorResponse);
    expect(e.status).toBe(404);
    expect(e.error).toEqual({ error: 'not_found', message: 'That group doesn’t exist.' });
  });

  it('edits an expense in place and the balances follow', () => {
    const e = val(store.createExpense(groupId, expense()));
    const edited = val(store.updateExpense(groupId, e.id, expense({ description: 'Dinner!', amount: 120 })));
    expect(edited.id).toBe(e.id);
    expect(edited.description).toBe('Dinner!');
    expect(val(store.expenses(groupId))).toHaveLength(1);
    expect(val(store.groups())[0].myBalance).toBe(80);
    expect(failure(store.updateExpense(groupId, 12345, expense())).status).toBe(404);
  });

  it('records a payment, which reduces the debt', () => {
    val(store.createExpense(groupId, expense()));
    val(store.createSettlement(groupId, { fromEmail: 'bob@example.com', toEmail: ME, amount: 30, date: '2026-12-25' }));

    const b = val(store.balances(groupId));
    expect(b.balances.find((x) => x.user.email === 'bob@example.com')!.net).toBe(0);
    expect(b.simplified.map((t) => t.from.email)).toEqual(['carol@example.com']);
    expect(val(store.settlements(groupId))[0]).toMatchObject({ amount: 30, date: '2026-12-25' });
    expect(failure(store.createSettlement(groupId, { fromEmail: ME, toEmail: ME, amount: 5, date: '' })).error.message)
      .toBe('Choose two different people.');
  });

  it('deletes an expense', () => {
    const e = val(store.createExpense(groupId, expense()));
    val(store.deleteExpense(groupId, e.id));
    expect(val(store.expenses(groupId))).toEqual([]);
    expect(val(store.groups())[0].myBalance).toBe(0);
  });

  it('shows friends with per-group and per-currency balances', () => {
    val(store.createExpense(groupId, expense()));
    const euro = val(store.createGroup({ name: 'Rome', currency: 'EUR', memberEmails: ['bob@example.com'] })).id;
    val(store.createExpense(euro, expense({ amount: 20, splits: [{ email: ME, value: null }, { email: 'bob@example.com', value: null }] })));

    const bob = val(store.friends()).find((f) => f.user.email === 'bob@example.com')!;
    expect(bob.balances).toEqual([{ currency: 'USD', net: 30 }, { currency: 'EUR', net: 10 }]);
    expect(bob.groups.map((g) => [g.groupName, g.net])).toEqual([['Trip', 30], ['Rome', 10]]);
  });

  it('lists activity newest first with the guest’s position', () => {
    val(store.createExpense(groupId, expense({ date: '2026-12-20' })));
    val(store.createExpense(groupId, expense({ description: 'Taxi', amount: 30, paidByEmail: 'bob@example.com', date: '2026-12-24' })));
    val(store.createSettlement(groupId, { fromEmail: 'bob@example.com', toEmail: ME, amount: 10, date: '2026-12-25' }));

    const a = val(store.activity());
    expect(a.map((x) => [x.type, x.description ?? 'payment'])).toEqual([['PAYMENT', 'payment'], ['EXPENSE', 'Taxi'], ['EXPENSE', 'Dinner']]);
    expect(a[1].myPosition).toBe(-10);
    expect(a[2].myPosition).toBe(60);
    expect(val(store.activity(1))).toHaveLength(1);
  });

  it('renames a group, and only lets the currency change while the group has no money in it', () => {
    expect(val(store.updateGroup(groupId, { name: 'Holiday' })).name).toBe('Holiday');
    expect(val(store.updateGroup(groupId, { currency: 'EUR' })).currency).toBe('EUR');
    val(store.createExpense(groupId, expense()));
    expect(failure(store.updateGroup(groupId, { currency: 'GBP' })).error.message).toContain('can’t change once');
    expect(failure(store.updateGroup(groupId, { name: '  ' })).error.message).toBe('Give the group a name.');
  });

  it('will not delete an unsettled group unless forced, and will not remove someone who is owed money', () => {
    val(store.createExpense(groupId, expense()));
    expect(failure(store.deleteGroup(groupId)).error.message).toContain('isn’t settled up');
    const bob = val(store.group(groupId)).members.find((m) => m.email === 'bob@example.com')!;
    expect(failure(store.removeMember(groupId, bob.id)).error.message).toContain('still owes or is owed');

    val(store.deleteGroup(groupId, true));
    expect(val(store.groups())).toEqual([]);
  });

  it('lets you remove a settled-up person and add one by email', () => {
    const carol = val(store.group(groupId)).members.find((m) => m.email === 'carol@example.com')!;
    val(store.removeMember(groupId, carol.id));
    expect(val(store.group(groupId)).members).toHaveLength(2);
    expect(val(store.addMember(groupId, 'Dave@Example.com')).members.map((m) => m.email)).toContain('dave@example.com');
    expect(failure(store.addMember(groupId, 'not an email')).error.message).toContain('isn’t a valid email');
  });

  it('keeps the profile name and currency', () => {
    expect(val(store.updateMe({ displayName: 'Alex', defaultCurrency: 'inr' }))).toMatchObject({ displayName: 'Alex', defaultCurrency: 'INR' });
    expect(failure(store.updateMe({ defaultCurrency: 'XX' })).error.message).toContain('Unknown currency');
  });

  it('keeps everything in sessionStorage (this tab only) and forgets it on reset', () => {
    val(store.createExpense(groupId, expense()));
    expect(sessionStorage.getItem(GUEST_STORAGE_KEY)).toContain('Dinner');
    expect(globalThis.localStorage?.getItem(GUEST_STORAGE_KEY) ?? null).toBeNull();

    const sameTab = new GuestStore(); // a page reload in the same tab
    expect(val(sameTab.expenses(groupId))).toHaveLength(1);

    store.reset();
    expect(val(store.groups())).toEqual([]);
  });
});

describe('split and settle-up logic', () => {
  it('computeSplit: allocates by weight and keeps the total exact', () => {
    expect(computeSplit('EQUAL', 100, [null, null, null], 'USD')).toEqual([34, 33, 33]);
    expect(computeSplit('SHARES', 1000, [1, 1, 2], 'USD')).toEqual([250, 250, 500]);
    expect(() => computeSplit('SHARES', 1000, [0, 0], 'USD')).toThrow();
  });

  it('simplify: finds the fewest payments (two separate pairs need two, not three)', () => {
    const net = new Map([[1, 10], [2, 20], [3, -10], [4, -20]]);
    const t = simplify(net);
    expect(t).toHaveLength(2);
    expect(t.reduce((s, x) => s + x.amountMinor, 0)).toBe(30);
  });

  it('simplify: a chain collapses (A owes B owes C becomes A pays C)', () => {
    expect(simplify(new Map([[1, -10], [2, 0], [3, 10]]))).toEqual([{ from: 1, to: 3, amountMinor: 10 }]);
  });

  it('simplify: refuses balances that do not add up', () => {
    expect(() => simplify(new Map([[1, 5], [2, -4]]))).toThrow();
  });

  it('pairwise: nets debts between the same two people and counts payments against them', () => {
    expect(pairwise([
      { debtor: 1, creditor: 2, amountMinor: 30 },
      { debtor: 2, creditor: 1, amountMinor: 10 },
      { debtor: 1, creditor: 3, amountMinor: 5 },
      { debtor: 1, creditor: 3, amountMinor: -5 },
    ])).toEqual([{ from: 1, to: 2, amountMinor: 20 }]);
  });
});
