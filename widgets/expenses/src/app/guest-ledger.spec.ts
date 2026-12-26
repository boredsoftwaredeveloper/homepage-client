import { HttpErrorResponse } from '@angular/common/http';
import { beforeEach, describe, expect, it } from 'vitest';
import { ExpenseInput, GuestOwed } from './models';
import { GUEST_LIMITS, GUEST_STORAGE_KEY, GuestLedger } from './guest-ledger';

function failure(fn: () => unknown): HttpErrorResponse {
  try {
    fn();
  } catch (e) {
    return e as HttpErrorResponse;
  }
  throw new Error('expected the call to fail');
}

const message = (e: HttpErrorResponse): string => e.error.message;

const input = (paidBy: string, people: string[], over: Partial<ExpenseInput> = {}): ExpenseInput => ({
  description: 'Dinner',
  amountMinor: 3000,
  paidByPersonId: paidBy,
  splitType: 'EQUAL',
  date: '2026-12-24',
  splits: people.map((personId) => ({ personId, value: null })),
  ...over,
});
/** What a calculator would have answered. The ledger only stores it. */
const owed = (people: string[], amountMinor = 1000): GuestOwed[] => people.map((ref) => ({ ref, owedMinor: amountMinor }));

describe('GuestLedger', () => {
  let ledger: GuestLedger;

  beforeEach(() => {
    sessionStorage.clear();
    ledger = new GuestLedger();
  });

  /** The guest, Ben and Chen in a group "Goa trip". */
  function goa(): { asha: string; ben: string; chen: string; group: string } {
    const asha = ledger.me().selfPersonId;
    const ben = ledger.addPerson('Ben').ref;
    const chen = ledger.addPerson('Chen', 'chen@example.com').ref;
    const group = ledger.addGroup('Goa trip', 'INR', [ben, chen]).ref;
    return { asha, ben, chen, group };
  }

  describe('the guest', () => {
    it('starts as a person called You, with no preference and nothing else', () => {
      expect(ledger.me()).toEqual({ selfPersonId: ledger.data.selfRef, label: 'You', defaultCurrency: null });
      expect(ledger.data.people).toHaveLength(1);
      expect(ledger.data.groups).toEqual([]);
      expect(ledger.hasMoney()).toBe(false);
    });

    it('keeps a new label and default currency', () => {
      expect(ledger.updateMe('  Asha ', 'inr')).toEqual({ selfPersonId: ledger.data.selfRef, label: 'Asha', defaultCurrency: 'INR' });
      expect(failure(() => ledger.updateMe('', 'INR')).status).toBe(400);
      expect(message(failure(() => ledger.updateMe('Asha', 'RUPEES')))).toContain('three-letter currency code');
    });

    it('gives every record a ref the calculators accept', () => {
      const { asha, ben, group } = goa();
      ledger.addExpense(group, input(asha, [asha, ben]), owed([asha, ben]));
      ledger.addSettlement(group, { fromPersonId: ben, toPersonId: asha, amountMinor: 500, date: '2026-12-25' });

      const all = [
        ...ledger.data.people.map((p) => p.ref),
        ...ledger.data.groups.map((g) => g.ref),
        ...ledger.data.expenses.map((e) => e.ref),
        ...ledger.data.settlements.map((s) => s.ref),
      ];
      expect(all).toHaveLength(6); // three people, a group, an expense and a payment
      expect(new Set(all).size).toBe(all.length);
      expect(all).toContain(ledger.data.selfRef);
      for (const ref of all) {
        expect(ref).toMatch(/^[A-Za-z0-9_-]{1,40}$/);
        expect(ref).toHaveLength(36);
      }
    });
  });

  describe('storage', () => {
    it('lives in this tab’s sessionStorage under sw-guest-v2, and a reload sees it', () => {
      ledger.addPerson('Ben', 'ben@example.com');

      expect(GUEST_STORAGE_KEY).toBe('sw-guest-v2');
      expect(sessionStorage.getItem(GUEST_STORAGE_KEY)).toContain('Ben');
      expect(localStorage.getItem(GUEST_STORAGE_KEY)).toBeNull();
      const reloaded = new GuestLedger();
      expect(reloaded.data.people.map((p) => p.name)).toEqual(['You', 'Ben']);
      expect(reloaded.data.people[1].email).toBe('ben@example.com');
      expect(reloaded.data.version).toBe(ledger.data.version);
    });

    it('ignores the old engine’s sw-guest-v1 and leaves it alone', () => {
      const old = JSON.stringify({ nextId: 9, me: { id: 1, email: 'you@guest.local' }, others: [], groups: [{ id: 2 }], expenses: [], settlements: [] });
      sessionStorage.setItem('sw-guest-v1', old);

      const fresh = new GuestLedger();

      expect(fresh.data.groups).toEqual([]);
      expect(sessionStorage.getItem('sw-guest-v1')).toBe(old);
    });

    it('starts empty when what is stored is unreadable or not a ledger', () => {
      for (const stored of ['{not json', '{"version":3}', '[]', 'null', '{"version":1,"selfRef":"x","people":[],"groups":[],"expenses":[],"settlements":[]}']) {
        sessionStorage.setItem(GUEST_STORAGE_KEY, stored);
        expect(new GuestLedger().data.people, stored).toHaveLength(1);
      }
    });

    it('counts a version up with every change, and a change that fails changes nothing', () => {
      const before = ledger.data.version;
      ledger.addPerson('Ben');
      expect(ledger.data.version).toBe(before + 1);
      const stored = sessionStorage.getItem(GUEST_STORAGE_KEY);

      expect(failure(() => ledger.addGroup('Trip', 'USD', ['nobody'])).status).toBe(404);

      expect(ledger.data.version).toBe(before + 1);
      expect(ledger.data.groups).toEqual([]);
      expect(sessionStorage.getItem(GUEST_STORAGE_KEY)).toBe(stored);
    });

    it('forgets everything on reset, as a new person, while the version keeps counting', () => {
      const { group } = goa();
      const before = ledger.data;

      ledger.reset();

      expect(ledger.data.people).toHaveLength(1);
      expect(ledger.data.selfRef).not.toBe(before.selfRef);
      expect(ledger.data.groups.find((g) => g.ref === group)).toBeUndefined();
      expect(ledger.data.version).toBeGreaterThan(before.version);
      expect(new GuestLedger().data.people).toHaveLength(1);
    });
  });

  describe('the caps', () => {
    it('holds 15 people, the guest included', () => {
      for (let i = 1; i < GUEST_LIMITS.people; i++) ledger.addPerson(`Person ${i}`);

      const e = failure(() => ledger.addPerson('One too many'));

      expect(e.status).toBe(409);
      expect(message(e)).toBe('A guest can have up to 15 people, you included.');
    });

    it('holds 5 groups', () => {
      for (let i = 0; i < GUEST_LIMITS.groups; i++) ledger.addGroup(`Group ${i}`, 'USD', []);

      const e = failure(() => ledger.addGroup('One too many', 'USD', []));

      expect(e.status).toBe(409);
      expect(message(e)).toBe('A guest can have up to 5 groups.');
    });

    it('holds 15 people in a group, when it is made and when someone is added', () => {
      const people = Array.from({ length: GUEST_LIMITS.people - 1 }, (_, i) => ledger.addPerson(`Person ${i}`).ref);
      // The people cap keeps a guest at 15 people, so a 16th is put in by hand to reach the group cap.
      const stored = JSON.parse(sessionStorage.getItem(GUEST_STORAGE_KEY) as string);
      stored.people.push({ ref: 'sixteenth', name: 'Sixteenth', seq: 99 });
      sessionStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(stored));
      ledger = new GuestLedger();

      const made = failure(() => ledger.addGroup('Too big', 'USD', [...people, 'sixteenth']));
      const group = ledger.addGroup('Full', 'USD', people).ref;
      const added = failure(() => ledger.addMember(group, 'sixteenth'));

      expect(made.status).toBe(409);
      expect(message(made)).toBe('A group holds up to 15 people for a guest.');
      expect(ledger.group(group).memberRefs).toHaveLength(15);
      expect(added.status).toBe(409);
    });

    it('holds 150 expenses and 75 payments across the whole ledger', () => {
      const { asha, ben, group } = goa();
      for (let i = 0; i < GUEST_LIMITS.expenses; i++) ledger.addExpense(group, input(asha, [asha]), owed([asha]));
      for (let i = 0; i < GUEST_LIMITS.settlements; i++) {
        ledger.addSettlement(group, { fromPersonId: ben, toPersonId: asha, amountMinor: 100, date: '2026-12-25' });
      }

      const tooManyExpenses = failure(() => ledger.addExpense(group, input(asha, [asha]), owed([asha])));
      const tooManyPayments = failure(() => ledger.addSettlement(group, { fromPersonId: ben, toPersonId: asha, amountMinor: 100, date: '2026-12-25' }));

      expect(message(tooManyExpenses)).toBe('A guest can add up to 150 expenses.');
      expect(message(tooManyPayments)).toBe('A guest can record up to 75 payments.');
      expect(tooManyExpenses.status).toBe(409);
    });

    it('stops short of what the calculator would refuse for size (128 KB) and still lets the guest delete', () => {
      const people = Array.from({ length: GUEST_LIMITS.membersPerGroup - 1 }, (_, i) => ledger.addPerson(`Person ${i}`).ref);
      const everyone = [ledger.me().selfPersonId, ...people];
      const group = ledger.addGroup('Everyone', 'USD', people).ref;

      let added = 0;
      let refused: HttpErrorResponse | undefined;
      while (!refused && added < GUEST_LIMITS.expenses) {
        try {
          ledger.addExpense(group, input(everyone[0], everyone), owed(everyone));
          added++;
        } catch (e) {
          refused = e as HttpErrorResponse;
        }
      }

      expect(refused?.status).toBe(409);
      expect(message(refused as HttpErrorResponse)).toBe('This guest ledger has grown too large. Delete something to add more.');
      expect(added).toBeGreaterThan(100);
      expect(added).toBeLessThan(GUEST_LIMITS.expenses);
      ledger.deleteExpense(group, ledger.data.expenses[0].ref);
      ledger.addExpense(group, input(everyone[0], everyone), owed(everyone));
    });
  });

  describe('people', () => {
    it('checks a name and an email the way the contract does', () => {
      expect(message(failure(() => ledger.addPerson('   ')))).toBe('Give the person a name.');
      expect(message(failure(() => ledger.addPerson('x'.repeat(61))))).toBe('A name can have up to 60 characters.');
      expect(ledger.addPerson('x'.repeat(60)).name).toHaveLength(60);
      expect(message(failure(() => ledger.addPerson('Bad\u0007name')))).toContain('can’t be used');
      expect(message(failure(() => ledger.addPerson('Ben', 'not an email')))).toBe('“not an email” isn’t a valid email address.');
      expect(message(failure(() => ledger.addPerson('Ben', `${'a'.repeat(250)}@x.com`)))).toContain('isn’t a valid email');
      expect(ledger.addPerson('Ben', '').email).toBeUndefined();
      expect(ledger.addPerson('Chen', null).email).toBeUndefined();
      expect(ledger.addPerson('Dev', ' dev@example.com ').email).toBe('dev@example.com');
    });

    it('keeps the stored email when it is left out, removes it with null and replaces it with an address', () => {
      const ben = ledger.addPerson('Ben', 'ben@example.com').ref;

      expect(ledger.updatePerson(ben, 'Ben K').email).toBe('ben@example.com');
      expect(ledger.updatePerson(ben, 'Ben K', 'new@example.com').email).toBe('new@example.com');
      expect(ledger.updatePerson(ben, 'Ben K', null).email).toBeUndefined();
      expect(ledger.data.people.find((p) => p.ref === ben)?.name).toBe('Ben K');
    });

    it('does not change or delete the guest through the people calls, or a person who is in a group', () => {
      const { asha, ben, group } = goa();

      expect(failure(() => ledger.updatePerson(asha, 'Someone')).status).toBe(409);
      expect(failure(() => ledger.deletePerson(asha)).status).toBe(409);
      expect(message(failure(() => ledger.deletePerson(ben)))).toBe('Remove them from their groups first.');
      expect(failure(() => ledger.deletePerson('nobody')).status).toBe(404);

      ledger.removeMember(group, ben);
      ledger.deletePerson(ben);
      expect(ledger.data.people.map((p) => p.name)).toEqual(['You', 'Chen']);
    });
  });

  describe('groups', () => {
    it('always has the guest as its first member, once, and keeps the others in order', () => {
      const { asha, ben, chen, group } = goa();

      expect(ledger.group(group).memberRefs).toEqual([asha, ben, chen]);
      expect(ledger.addGroup('Again', 'USD', [asha, chen, chen]).memberRefs).toEqual([asha, chen]);
    });

    it('checks the name and the currency', () => {
      expect(message(failure(() => ledger.addGroup('', 'USD', [])))).toBe('Give the group a name.');
      expect(message(failure(() => ledger.addGroup('x'.repeat(61), 'USD', [])))).toBe('A group name can have up to 60 characters.');
      expect(ledger.addGroup('Trip', 'eur', []).currency).toBe('EUR');
    });

    it('edits with the version that was read, and a stale one is a 409', () => {
      const { group } = goa();

      const renamed = ledger.updateGroup(group, 'Goa trip 2026', 'INR', 0);

      expect(renamed).toMatchObject({ name: 'Goa trip 2026', version: 1 });
      const stale = failure(() => ledger.updateGroup(group, 'Again', 'INR', 0));
      expect(stale.status).toBe(409);
      expect(message(stale)).toBe('This was changed after you read it. Reload and try again.');
    });

    it('changes currency only while the group has no expenses and no payments', () => {
      const { asha, group } = goa();
      expect(ledger.updateGroup(group, 'Goa trip', 'USD', 0).currency).toBe('USD');

      ledger.addExpense(group, input(asha, [asha]), owed([asha]));

      const e = failure(() => ledger.updateGroup(group, 'Goa trip', 'EUR', 1));
      expect(e.status).toBe(409);
      expect(message(e)).toContain('can’t change once the group has expenses or payments');
      expect(ledger.updateGroup(group, 'Renamed', 'USD', 1).name).toBe('Renamed');
    });

    it('adds a member once, and does not remove one who has expenses or payments in the group', () => {
      const { asha, ben, chen, group } = goa();
      const dev = ledger.addPerson('Dev').ref;

      ledger.addMember(group, dev);
      ledger.addMember(group, dev);
      expect(ledger.group(group).memberRefs.filter((r) => r === dev)).toHaveLength(1);

      ledger.addExpense(group, input(asha, [asha, ben]), owed([asha, ben]));
      ledger.addSettlement(group, { fromPersonId: chen, toPersonId: dev, amountMinor: 100, date: '2026-12-25' });

      expect(failure(() => ledger.removeMember(group, ben)).status).toBe(409); // took part in an expense
      expect(failure(() => ledger.removeMember(group, chen)).status).toBe(409); // paid
      expect(failure(() => ledger.removeMember(group, dev)).status).toBe(409); // was paid
      expect(failure(() => ledger.removeMember(group, 'nobody')).status).toBe(404);
      expect(failure(() => ledger.addMember(group, 'nobody')).status).toBe(404);
    });

    it('deletes with its expenses and payments, and no one else’s', () => {
      const { asha, ben, group } = goa();
      const other = ledger.addGroup('Other', 'INR', [ben]).ref;
      ledger.addExpense(group, input(asha, [asha]), owed([asha]));
      ledger.addExpense(other, input(asha, [asha]), owed([asha]));
      ledger.addSettlement(group, { fromPersonId: ben, toPersonId: asha, amountMinor: 100, date: '2026-12-25' });

      ledger.deleteGroup(group);

      expect(ledger.data.groups.map((g) => g.ref)).toEqual([other]);
      expect(ledger.data.expenses.map((e) => e.groupRef)).toEqual([other]);
      expect(ledger.data.settlements).toEqual([]);
      expect(failure(() => ledger.deleteGroup(group)).status).toBe(404);
    });
  });

  describe('expenses', () => {
    it('keeps what was typed next to what each person owes, and reads it back newest first', () => {
      const { asha, ben, group } = goa();
      ledger.addExpense(group, input(asha, [asha, ben], { description: 'Older', date: '2026-12-20' }), owed([asha, ben]));
      ledger.addExpense(group, input(asha, [asha, ben], { description: 'Shares', splitType: 'SHARES', splits: [{ personId: asha, value: 1 }, { personId: ben, value: 3 }], date: '2026-12-24' }), [{ ref: asha, owedMinor: 750 }, { ref: ben, owedMinor: 2250 }]);
      ledger.addExpense(group, input(ben, [asha, ben], { description: 'Same day, later', date: '2026-12-24' }), owed([asha, ben]));

      const listed = ledger.expenses(group);

      expect(listed.map((e) => e.description)).toEqual(['Same day, later', 'Shares', 'Older']);
      expect(listed[1].splits).toEqual([{ ref: asha, value: 1, owedMinor: 750 }, { ref: ben, value: 3, owedMinor: 2250 }]);
      expect(listed[0].splits.map((s) => s.value)).toEqual([null, null]);
    });

    it('answers for each person by ref, whatever order the calculator listed them in', () => {
      const { asha, ben, group } = goa();

      const e = ledger.addExpense(group, input(asha, [asha, ben]), [{ ref: ben, owedMinor: 2000 }, { ref: asha, owedMinor: 1000 }]);

      expect(e.splits.map((s) => [s.ref, s.owedMinor])).toEqual([[asha, 1000], [ben, 2000]]);
      expect(message(failure(() => ledger.addExpense(group, input(asha, [asha, ben]), owed([asha]))))).toContain('did not answer for everyone');
    });

    it('checks the rules of an expense before anything is stored', () => {
      const { asha, ben, group } = goa();
      const outsider = ledger.addPerson('Outsider').ref;
      const rejects = (over: Partial<ExpenseInput>, text: string, status = 400): void => {
        const e = failure(() => ledger.checkExpense(group, input(asha, [asha, ben], over)));
        expect(e.status, text).toBe(status);
        expect(message(e), text).toContain(text);
      };

      rejects({ description: '  ' }, 'Add a description.');
      rejects({ description: 'x'.repeat(101) }, 'up to 100 characters');
      rejects({ amountMinor: 0 }, 'greater than zero');
      rejects({ amountMinor: -5 }, 'greater than zero');
      rejects({ amountMinor: 10.5 }, 'greater than zero');
      rejects({ amountMinor: 100_000_000_001 }, 'too large');
      rejects({ date: '2026-02-30' }, 'valid date');
      rejects({ date: '12/25/2026' }, 'valid date');
      rejects({ date: '' }, 'valid date');
      rejects({ date: '1999-12-31' }, '2000-01-01 to 2100-12-31');
      rejects({ date: '2101-01-01' }, '2000-01-01 to 2100-12-31');
      rejects({ splits: [] }, 'at least one person');
      rejects({ paidByPersonId: outsider }, 'member of the group');
      rejects({ splits: [{ personId: asha, value: null }, { personId: outsider, value: null }] }, 'member of the group');
      rejects({ splits: [{ personId: asha, value: null }, { personId: asha, value: null }] }, 'only once');
      rejects({ splits: [{ personId: asha, value: 1.5 }] }, 'whole numbers');
      rejects({ paidByPersonId: 'nobody' }, 'doesn’t exist', 404);
      expect(failure(() => ledger.checkExpense('nowhere', input(asha, [asha]))).status).toBe(404);
      expect(() => ledger.checkExpense(group, input(asha, [asha, ben], { date: '2000-01-01' }))).not.toThrow();
      expect(() => ledger.checkExpense(group, input(asha, [asha, ben], { date: '2100-12-31' }))).not.toThrow();
      expect(ledger.data.expenses).toEqual([]);
    });

    it('edits an expense in place with the version that was read, and a stale one is a 409', () => {
      const { asha, ben, group } = goa();
      const e = ledger.addExpense(group, input(asha, [asha, ben]), owed([asha, ben]));

      const edited = ledger.updateExpense(group, e.ref, input(ben, [asha, ben], { description: 'Dinner!' }), owed([asha, ben], 1500), 0);

      expect(edited).toMatchObject({ ref: e.ref, description: 'Dinner!', paidByRef: ben, version: 1 });
      expect(ledger.expenses(group)).toHaveLength(1);
      expect(failure(() => ledger.updateExpense(group, e.ref, input(asha, [asha]), owed([asha]), 0)).status).toBe(409);
      expect(failure(() => ledger.checkExpenseVersion(group, e.ref, 0)).status).toBe(409);
      expect(failure(() => ledger.updateExpense(group, 'nowhere', input(asha, [asha]), owed([asha]), 0)).status).toBe(404);
    });

    it('deletes one expense', () => {
      const { asha, group } = goa();
      const first = ledger.addExpense(group, input(asha, [asha]), owed([asha]));
      ledger.addExpense(group, input(asha, [asha], { description: 'Keep' }), owed([asha]));

      ledger.deleteExpense(group, first.ref);

      expect(ledger.expenses(group).map((e) => e.description)).toEqual(['Keep']);
    });
  });

  describe('payments', () => {
    it('records a payment between two members and reads them back newest first', () => {
      const { asha, ben, chen, group } = goa();
      ledger.addSettlement(group, { fromPersonId: ben, toPersonId: asha, amountMinor: 100, date: '2026-12-24' });
      ledger.addSettlement(group, { fromPersonId: chen, toPersonId: asha, amountMinor: 200, date: '2026-12-25' });

      expect(ledger.settlements(group).map((s) => s.amountMinor)).toEqual([200, 100]);
      expect(ledger.hasMoney()).toBe(true);
      expect(ledger.groupHasMoney(group)).toBe(true);
    });

    it('checks who paid whom, the amount and the date', () => {
      const { asha, ben, group } = goa();
      const outsider = ledger.addPerson('Outsider').ref;
      const rejects = (from: string, to: string, amountMinor: number, date: string, text: string): void =>
        expect(message(failure(() => ledger.addSettlement(group, { fromPersonId: from, toPersonId: to, amountMinor, date }))), text).toContain(text);

      rejects(ben, ben, 100, '2026-12-25', 'two different people');
      rejects(ben, outsider, 100, '2026-12-25', 'members of the group');
      rejects(ben, asha, 0, '2026-12-25', 'greater than zero');
      rejects(ben, asha, 100_000_000_001, '2026-12-25', 'too large');
      rejects(ben, asha, 100, 'yesterday', 'valid date');
      rejects(ben, asha, 100, '1999-12-31', '2000-01-01 to 2100-12-31');
      rejects(ben, asha, 100, '2101-01-01', '2000-01-01 to 2100-12-31');
      expect(failure(() => ledger.addSettlement(group, { fromPersonId: 'nobody', toPersonId: asha, amountMinor: 100, date: '2026-12-25' })).status).toBe(404);
      expect(ledger.addSettlement(group, { fromPersonId: ben, toPersonId: asha, amountMinor: 100, date: '2000-01-01' }).date).toBe('2000-01-01');
      expect(ledger.addSettlement(group, { fromPersonId: ben, toPersonId: asha, amountMinor: 100, date: '2100-12-31' }).date).toBe('2100-12-31');
    });
  });
});
