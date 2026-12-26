import { HttpErrorResponse } from '@angular/common/http';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { Api } from './api';
import { button, click, settle, textOf, type } from './dom-testing';
import { GroupDetail } from './group-detail';
import { HostContext } from './host-context';
import { Expense, GroupBalances, GroupDetail as Group, Overview, Person, Settlement } from './models';

const members = [
  { personId: 'asha', name: 'Asha' },
  { personId: 'ben', name: 'Ben' },
  { personId: 'chen', name: 'Chen' },
];
const GOA: Group = { id: 'goa', name: 'Goa trip', currency: 'INR', memberCount: 3, myBalanceMinor: 524, version: 2, members };

const expense = (id: string, description: string, date: string): Expense => ({
  id,
  version: 0,
  description,
  amountMinor: 10000,
  paidByPersonId: 'asha',
  splitType: 'SHARES',
  date,
  splits: [
    { personId: 'asha', value: 1, owedMinor: 1429 },
    { personId: 'ben', value: 2, owedMinor: 2857 },
    { personId: 'chen', value: 4, owedMinor: 5714 },
  ],
});
const SCOOTER = expense('scooter', 'Scooter rental', '2026-12-24');
const PAYMENT: Settlement = { id: 'pay', fromPersonId: 'chen', toPersonId: 'asha', amountMinor: 4381, date: '2026-12-25' };

/** The contract's example. */
const BALANCES: GroupBalances = {
  currency: 'INR',
  balances: [{ personId: 'asha', netMinor: 524 }, { personId: 'ben', netMinor: -524 }, { personId: 'chen', netMinor: 0 }],
  simplified: [{ fromPersonId: 'ben', toPersonId: 'asha', amountMinor: 524 }],
  original: [
    { fromPersonId: 'ben', toPersonId: 'chen', amountMinor: 1333 },
    { fromPersonId: 'chen', toPersonId: 'asha', amountMinor: 1333 },
    { fromPersonId: 'asha', toPersonId: 'ben', amountMinor: 809 },
  ],
};
const PEOPLE: Person[] = [
  { id: 'dev', name: 'Dev', emailMasked: 'd***@example.com', isSelf: false },
  { id: 'chen', name: 'Chen', isSelf: false },
  { id: 'ben', name: 'Ben', emailMasked: 'b***@example.com', isSelf: false },
  { id: 'asha', name: 'Asha', isSelf: true },
];
const OVERVIEW: Overview = { me: { selfPersonId: 'asha', label: 'Asha', defaultCurrency: 'INR' }, groups: [], totals: [] };

const conflict = (message: string) => throwError(() => new HttpErrorResponse({ status: 409, error: { message } }));

function setup(over: Record<string, unknown> = {}) {
  const api = {
    group: vi.fn(() => of(GOA)),
    expenses: vi.fn((_id: string, _before?: string) => of({ items: [SCOOTER], nextBefore: null as string | null })),
    settlements: vi.fn((_id: string, _before?: string) => of({ items: [PAYMENT], nextBefore: null as string | null })),
    balances: vi.fn(() => of(BALANCES)),
    people: vi.fn(() => of(PEOPLE)),
    overview: vi.fn(() => of(OVERVIEW)),
    addMember: vi.fn((_g: string, _p: string) => of({ ...GOA, members: [...members, { personId: 'dev', name: 'Dev' }] })),
    createPerson: vi.fn((body: { name: string }) => of({ id: 'eve', name: body.name, isSelf: false })),
    removeMember: vi.fn(() => of(undefined)),
    deleteExpense: vi.fn(() => of(undefined)),
    ...over,
  };
  TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection(), { provide: Api, useValue: api }] });
  TestBed.inject(HostContext).me.set({ selfPersonId: 'asha', label: 'Asha', defaultCurrency: 'INR' });
  const fixture = TestBed.createComponent(GroupDetail);
  fixture.componentRef.setInput('groupId', 'goa');
  return { api, fixture, el: fixture.nativeElement as HTMLElement };
}

const tab = (el: HTMLElement, label: string) => [...el.querySelectorAll('[role=tab]')].find((t) => t.textContent?.trim().startsWith(label)) as HTMLElement;
const digits = (text: string): string => text.replace(/\D/g, '');
const rows = (el: HTMLElement): HTMLElement[] => [...el.querySelectorAll<HTMLElement>('.sw-ledger > li')];

describe('GroupDetail', () => {
  it('shows the guest’s balance from the server’s balances, and no spend card', async () => {
    const { fixture, el } = setup();
    await settle(fixture);

    const header = textOf(el.querySelector('.sw-balance'));
    expect(header).toContain('you are owed');
    expect(digits(header)).toContain('524');
    expect(textOf(el)).toContain('Payments to settle');
    expect(textOf(el)).not.toContain('Group spend');
    expect(el.querySelectorAll('.sw-card')).toHaveLength(1);
  });

  it('lists payments and expenses newest first, with what each means for the guest and who owes what', async () => {
    const { fixture, el } = setup();
    await settle(fixture);
    click(tab(el, 'Expenses'));
    await settle(fixture);

    const [payment, scooter] = rows(el);
    expect(textOf(payment)).toMatch(/Chen paid You/);
    expect(digits(textOf(payment))).toContain('4381');
    expect(textOf(scooter)).toContain('Scooter rental');
    expect(textOf(scooter)).toContain('You paid');
    expect(textOf(scooter)).toMatch(/you lent/);
    expect(digits(textOf(scooter))).toContain('8571'); // paid 10000, own share 1429

    click(scooter.querySelector('.sw-row'));
    await settle(fixture);
    const detail = textOf(scooter.querySelector('.sw-detail'));
    expect(detail).toContain('Split by shares.');
    expect(detail).not.toContain('Added by');
    expect(['1429', '2857', '5714'].every((n) => digits(detail).includes(n))).toBe(true);
    expect(textOf(scooter.querySelector('.sw-detail'))).toContain('Edit expense');
    expect(textOf(scooter.querySelector('.sw-detail'))).toContain('Delete expense');
  });

  it('asks before deleting an expense, then deletes it and reads the group again', async () => {
    const { api, fixture, el } = setup();
    await settle(fixture);
    click(tab(el, 'Expenses'));
    await settle(fixture);
    click(rows(el)[1].querySelector('.sw-row'));
    await settle(fixture);

    click(button(rows(el)[1], 'Delete expense'));
    await settle(fixture);
    expect(textOf(rows(el)[1])).toContain('Delete this expense?');
    expect(api.deleteExpense).not.toHaveBeenCalled();
    click(button(rows(el)[1].querySelector('.sw-confirm') as HTMLElement, 'Delete expense'));
    await settle(fixture);

    expect(api.deleteExpense).toHaveBeenCalledWith('goa', 'scooter');
    expect(api.group).toHaveBeenCalledTimes(2);
  });

  it('opens the expense form to edit an expense', async () => {
    const { fixture, el } = setup();
    await settle(fixture);
    click(tab(el, 'Expenses'));
    await settle(fixture);
    click(rows(el)[1].querySelector('.sw-row'));
    await settle(fixture);

    click(button(rows(el)[1], 'Edit expense'));
    await settle(fixture);

    expect(textOf(el.querySelector('sw-expense-form'))).toContain('Edit expense');
    expect((el.querySelector('input[placeholder="Dinner at Toscana"]') as HTMLInputElement).value).toBe('Scooter rental');
  });

  describe('long lists', () => {
    const page1 = [expense('e3', 'Hotel', '2026-12-24'), expense('e2', 'Taxi', '2026-12-22'), expense('e1', 'Lunch', '2026-12-20')];
    const page2 = [expense('e0', 'Breakfast', '2026-12-05'), expense('ex', 'Tickets', '2026-12-01')];
    const oldPayment: Settlement = { id: 'old', fromPersonId: 'ben', toPersonId: 'asha', amountMinor: 100, date: '2026-12-10' };

    const paged = () =>
      setup({
        expenses: vi.fn((_id: string, before?: string) => of(before ? { items: page2, nextBefore: null } : { items: page1, nextBefore: 'c2' })),
        settlements: vi.fn(() => of({ items: [oldPayment], nextBefore: null })),
      });

    it('shows the first page, with a Show more button, and the next page when asked', async () => {
      const { api, fixture, el } = paged();
      await settle(fixture);
      click(tab(el, 'Expenses'));
      await settle(fixture);

      expect(textOf(tab(el, 'Expenses'))).toContain('3+');
      expect(rows(el).map((r) => textOf(r).includes('Breakfast'))).not.toContain(true);

      click(button(el, 'Show more'));
      await settle(fixture);

      expect(api.expenses).toHaveBeenLastCalledWith('goa', 'c2');
      expect(rows(el)).toHaveLength(6);
      expect(textOf(el)).toContain('Breakfast');
      expect(textOf(el)).not.toContain('Show more');
      expect(textOf(tab(el, 'Expenses'))).not.toContain('+');
    });

    it('does not show an old payment between expenses while the expenses on the way could hide a newer one, and shows it once they are in', async () => {
      const { fixture, el } = paged();
      await settle(fixture);
      click(tab(el, 'Expenses'));
      await settle(fixture);

      // The first page of expenses reaches back to 20 Dec only, so a payment of 10 Dec has to wait.
      expect(textOf(el)).not.toContain('Ben paid You');

      click(button(el, 'Show more'));
      await settle(fixture);
      expect(textOf(el)).toContain('Ben paid You');
    });
  });

  describe('the People tab', () => {
    it('reads your people only when it opens, shows their emails masked, and keeps the guest from removing themselves', async () => {
      const { api, fixture, el } = setup();
      await settle(fixture);
      expect(api.people).not.toHaveBeenCalled();

      click(tab(el, 'People'));
      await settle(fixture);

      expect(api.people).toHaveBeenCalledOnce();
      const [asha, ben, chen] = rows(el).slice(0, 3);
      expect(textOf(asha)).not.toContain('Remove');
      expect(textOf(ben)).toContain('b***@example.com');
      expect(textOf(ben)).toContain('Remove');
      expect(textOf(chen)).toContain('Remove');
      const options = [...el.querySelectorAll('select option')].map((o) => o.textContent?.trim());
      expect(options).toEqual(['Someone you already know…', 'Dev · d***@example.com']);
    });

    it('adds someone you already know to the group, and reads the group again', async () => {
      const { api, fixture, el } = setup();
      await settle(fixture);
      click(tab(el, 'People'));
      await settle(fixture);

      type(el.querySelector('select'), 'dev');
      await settle(fixture);
      click(button(el, 'Add'));
      await settle(fixture);

      expect(api.addMember).toHaveBeenCalledWith('goa', 'dev');
      expect(api.group).toHaveBeenCalledTimes(2);
    });

    it('adds someone new with a name and an optional email, then puts them in the group', async () => {
      const { api, fixture, el } = setup();
      await settle(fixture);
      click(tab(el, 'People'));
      await settle(fixture);
      const name = () => el.querySelector('input[placeholder="Name"]');
      const email = () => el.querySelector('input[inputmode="email"]');

      click(button(el, 'Add new person'));
      await settle(fixture);
      expect(textOf(el)).not.toContain('Give the person a name.'); // nothing typed: nothing to add

      type(email(), 'eve@example.com');
      click(button(el, 'Add new person'));
      await settle(fixture);
      expect(textOf(el)).toContain('Give the person a name.');

      type(name(), 'Eve');
      type(email(), 'not an email');
      click(button(el, 'Add new person'));
      await settle(fixture);
      expect(textOf(el)).toContain('“not an email” isn’t a valid email address.');
      expect(api.createPerson).not.toHaveBeenCalled();

      type(email(), '');
      await settle(fixture);
      click(button(el, 'Add new person'));
      await settle(fixture);
      expect(api.createPerson).toHaveBeenCalledWith({ name: 'Eve' });
      expect(api.addMember).toHaveBeenCalledWith('goa', 'eve');
    });

    it('says why someone who has expenses in the group cannot be removed', async () => {
      const { api, fixture, el } = setup({ removeMember: vi.fn(() => conflict('They still have expenses or payments in this group.')) });
      await settle(fixture);
      click(tab(el, 'People'));
      await settle(fixture);
      const ben = () => rows(el)[1];

      click(button(ben(), 'Remove'));
      await settle(fixture);
      expect(textOf(ben())).toContain('Remove Ben?');
      click(button(ben().querySelector('.sw-confirm') as HTMLElement, 'Remove'));
      await settle(fixture);

      expect(api.removeMember).toHaveBeenCalledWith('goa', 'ben');
      expect(textOf(el)).toContain('They still have expenses or payments in this group.');
    });
  });

  it('records a payment from a settle-up suggestion, with the names put to the ids', async () => {
    const { fixture, el } = setup();
    await settle(fixture);

    click(button(el, 'Record payment'));
    await settle(fixture);

    const dialog = el.querySelector('sw-settle-dialog') as HTMLElement;
    expect(textOf(dialog.querySelector('.sw-settle-line'))).toMatch(/Ben.*paid.*You/);
    expect((dialog.querySelector('input[inputmode="decimal"]') as HTMLInputElement).value).toBe('5.24');
  });

  it('is not a place to leave a group: the owner’s settings only rename and delete', async () => {
    const { fixture, el } = setup();
    await settle(fixture);
    click(tab(el, 'Settings'));
    await settle(fixture);

    expect(textOf(el)).not.toContain('Leave');
    expect(textOf(el)).toContain('Delete this group');
  });
});
