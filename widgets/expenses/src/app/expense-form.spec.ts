import { HttpErrorResponse } from '@angular/common/http';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Api } from './api';
import { button, click, settle, textOf, type } from './dom-testing';
import { ExpenseForm } from './expense-form';
import { HostContext } from './host-context';
import { Expense, ExpenseInput, ExpenseUpdate, GroupDetail, GuestSplitRequest, SplitType } from './models';

const members = [
  { personId: 'asha', name: 'Asha' },
  { personId: 'ben', name: 'Ben' },
  { personId: 'chen', name: 'Chen' },
];
const GROUP: GroupDetail = { id: 'goa', name: 'Goa trip', currency: 'INR', memberCount: 3, myBalanceMinor: 0, version: 0, members };

const expense = (splitType: SplitType, values: (number | null)[], amountMinor: number): Expense => ({
  id: 'e1',
  version: 3,
  description: 'Hotel',
  amountMinor,
  paidByPersonId: 'chen',
  splitType,
  date: '2026-12-23',
  splits: members.map((m, i) => ({ personId: m.personId, value: values[i], owedMinor: 1 })),
});

/** The calculator's answer for a request: made-up numbers, so the page can only be showing what it was told. */
const answer = (req: GuestSplitRequest) => of({ owed: req.splits.map((s, i) => ({ ref: s.ref, owedMinor: 1000 + i })) });

function setup(opts: { group?: GroupDetail; expense?: Expense; described?: boolean; over?: Record<string, unknown> } = {}) {
  const api = {
    split: vi.fn(answer),
      createExpense: vi.fn((_groupId: string, _body: ExpenseInput) => of({})),
      updateExpense: vi.fn((_groupId: string, _id: string, _body: ExpenseUpdate) => of({})),
    createPerson: vi.fn((body: { name: string }) => of({ id: 'dev', name: body.name, isSelf: false })),
    addMember: vi.fn(() => of({ ...GROUP, members: [...members, { personId: 'dev', name: 'Dev' }] })),
    ...opts.over,
  };
  TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection(), { provide: Api, useValue: api }] });
  TestBed.inject(HostContext).me.set({ selfPersonId: 'asha', label: 'Asha', defaultCurrency: 'INR' });
  const fixture = TestBed.createComponent(ExpenseForm);
  fixture.componentRef.setInput('group', opts.group ?? GROUP);
  if (opts.expense) fixture.componentRef.setInput('expense', opts.expense);
  // A description is asked for first, so most tests start with one to get at the messages about the amounts.
  else if (opts.described !== false) fixture.componentInstance.description.set('Dinner');
  const saved = vi.fn();
  const groupChanged = vi.fn();
  fixture.componentInstance.saved.subscribe(saved);
  fixture.componentInstance.groupChanged.subscribe(groupChanged);
  return { api, fixture, el: fixture.nativeElement as HTMLElement, saved, groupChanged };
}

const description = (el: HTMLElement) => el.querySelector('input[placeholder="Dinner at Toscana"]');
const amount = (el: HTMLElement) => el.querySelector('label.sw-field input[type=text]');
const rowInputs = (el: HTMLElement): HTMLInputElement[] => [...el.querySelectorAll<HTMLInputElement>('.sw-split-input input')];
/** What each row shows as the share: the digits of an amount (whatever the locale puts around them), or its placeholder text. */
const shares = (el: HTMLElement): string[] =>
  [...el.querySelectorAll('.sw-split-row')].map((r) => textOf(r.querySelector('.sw-split-share'))).map((t) => (/\d/.test(t) ? t.replace(/\D/g, '') : t));
const sent = (api: { split: ReturnType<typeof vi.fn> }): GuestSplitRequest[] => api.split.mock.calls.map((c) => c[0]);

/** Types, lets the page notice, and runs out the preview's pause. */
async function typeAndWait(fixture: Parameters<typeof settle>[0], field: Element | null, value: string, ms = 400): Promise<void> {
  type(field, value);
  await settle(fixture);
  vi.advanceTimersByTime(ms);
  fixture.detectChanges();
}

describe('ExpenseForm', () => {
  // Only setTimeout is faked: Angular's own change detection keeps its animation-frame path.
  beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));
  afterEach(() => vi.useRealTimers());

  describe('the preview', () => {
    it('asks for the shares once, 400 ms after the last change, and shows the numbers it was told', async () => {
      const { api, fixture, el } = setup();
      await settle(fixture);

      type(amount(el), '100.10');
      await settle(fixture);
      expect(shares(el)).toEqual(['…', '…', '…']);
      vi.advanceTimersByTime(399);
      expect(api.split).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      fixture.detectChanges();

      expect(sent(api)).toEqual([
        {
          currency: 'INR',
          amountMinor: 10010,
          splitType: 'EQUAL',
          splits: [{ ref: 'asha', value: null }, { ref: 'ben', value: null }, { ref: 'chen', value: null }],
        },
      ]);
      expect(shares(el)).toEqual(['1000', '1001', '1002']);
    });

    it('starts the wait over when the person keeps typing', async () => {
      const { api, fixture, el } = setup();
      await settle(fixture);

      type(amount(el), '100');
      await settle(fixture);
      vi.advanceTimersByTime(300);
      type(amount(el), '100.10');
      await settle(fixture);
      vi.advanceTimersByTime(300);
      expect(api.split).not.toHaveBeenCalled();
      vi.advanceTimersByTime(100);

      expect(sent(api).map((r) => r.amountMinor)).toEqual([10010]);
    });

    it('asks only about the people who are in the split, and does not need the description', async () => {
      const { api, fixture, el } = setup();
      await settle(fixture);

      click(el.querySelectorAll('.sw-split-row input[type=checkbox]')[2]);
      await typeAndWait(fixture, amount(el), '30');

      expect(sent(api)[0].splits.map((s) => s.ref)).toEqual(['asha', 'ben']);
      expect(shares(el)[2]).toBe('not included');
      type(description(el), 'Dinner');
      await settle(fixture);
      vi.advanceTimersByTime(1000);
      expect(api.split).toHaveBeenCalledOnce();
    });

    it('says so, and tries again on request, when the calculator cannot answer', async () => {
      const split = vi.fn().mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 503, error: { message: 'Can’t calculate right now. Try again.' } })));
      const { api, fixture, el } = setup({ over: { split } });
      await settle(fixture);

      await typeAndWait(fixture, amount(el), '100');
      expect(textOf(el)).toContain('Can’t calculate right now. Try again.');

      split.mockImplementation(answer);
      click(button(el, 'Try again'));
      await settle(fixture);
      vi.advanceTimersByTime(400);
      fixture.detectChanges();

      expect(api.split).toHaveBeenCalledTimes(2);
      expect(textOf(el)).not.toContain('Can’t calculate');
      expect(shares(el)[0]).toBe('1000');
    });
  });

  describe('typing what each person owes', () => {
    it('exact amounts: says what is still to assign, and asks only once they add up', async () => {
      const { api, fixture, el } = setup();
      await settle(fixture);
      type(amount(el), '100');
      click(button(el, 'Exact amounts'));
      await settle(fixture);

      type(rowInputs(el)[0], '70');
      type(rowInputs(el)[1], '20');
      await settle(fixture);
      vi.advanceTimersByTime(1000);
      expect(textOf(el)).toContain('10.00 INR still to assign.');
      expect(api.split).not.toHaveBeenCalled();

      await typeAndWait(fixture, rowInputs(el)[2], '10');
      expect(sent(api)).toEqual([
        { currency: 'INR', amountMinor: 10000, splitType: 'EXACT', splits: [{ ref: 'asha', value: 7000 }, { ref: 'ben', value: 2000 }, { ref: 'chen', value: 1000 }] },
      ]);

      type(rowInputs(el)[1], '40');
      await settle(fixture);
      expect(textOf(el)).toContain('Amounts are 20.00 INR over the total.');
    });

    it('percentages: wants them to total 100, and sends basis points', async () => {
      const { api, fixture, el } = setup();
      await settle(fixture);
      type(amount(el), '99.99');
      click(button(el, 'Percentages'));
      await settle(fixture);

      for (const input of rowInputs(el)) type(input, '33.33');
      await settle(fixture);
      expect(textOf(el)).toContain('Percentages add up to 99.99%. They need to total 100%.');
      vi.advanceTimersByTime(1000);
      expect(api.split).not.toHaveBeenCalled();

      await typeAndWait(fixture, rowInputs(el)[0], '33.34');
      expect(sent(api)[0]).toMatchObject({ splitType: 'PERCENT', amountMinor: 9999 });
      expect(sent(api)[0].splits.map((s) => s.value)).toEqual([3334, 3333, 3333]);
    });

    it('shares: whole numbers only, and at least one above zero', async () => {
      const { api, fixture, el } = setup();
      await settle(fixture);
      type(amount(el), '100');
      click(button(el, 'Shares'));
      await settle(fixture);

      type(rowInputs(el)[1], '1.5');
      await settle(fixture);
      expect(textOf(el)).toContain('Check the shares for Ben.');

      type(rowInputs(el)[1], '');
      await settle(fixture);
      expect(textOf(el)).toContain('Give at least one person a share greater than zero.');

      type(rowInputs(el)[0], '1');
      type(rowInputs(el)[1], '2');
      await typeAndWait(fixture, rowInputs(el)[2], '4');
      expect(sent(api)[0].splits.map((s) => s.value)).toEqual([1, 2, 4]);
    });

    it('rejects text that is not a number for the kind of split, naming the person', async () => {
      const { fixture, el } = setup();
      await settle(fixture);
      type(amount(el), '100');
      click(button(el, 'Exact amounts'));
      await settle(fixture);

      type(rowInputs(el)[2], '1e3');
      await settle(fixture);

      expect(textOf(el)).toContain('Check the amount for Chen.');
    });
  });

  describe('the amount', () => {
    it('is read as whole minor units for the currency: no more decimals than it has', async () => {
      const { api, fixture, el } = setup();
      await settle(fixture);

      type(amount(el), '1.234');
      await settle(fixture);
      expect(textOf(el)).toContain('INR amounts have at most 2 decimals.');
      expect(button(el, 'Save expense').disabled).toBe(true);

      for (const bad of ['1e3', '-5', '1,5', 'abc']) {
        type(amount(el), bad);
        await settle(fixture);
        expect(textOf(el), bad).toContain('Use digits and a decimal point only, like 12.50.');
      }

      type(amount(el), '1000000000.01');
      await settle(fixture);
      expect(textOf(el)).toContain('That amount is too large.');
      vi.advanceTimersByTime(1000);
      expect(api.split).not.toHaveBeenCalled();
    });

    it('has no decimals in yen and three in dinars', async () => {
      const yen = setup({ group: { ...GROUP, currency: 'JPY' } });
      await settle(yen.fixture);
      expect(amount(yen.el)?.getAttribute('placeholder')).toBe('0');
      await typeAndWait(yen.fixture, amount(yen.el), '500');
      expect(sent(yen.api)[0].amountMinor).toBe(500);
      type(amount(yen.el), '5.5');
      await settle(yen.fixture);
      expect(textOf(yen.el)).toContain('JPY amounts have no decimals.');
      TestBed.resetTestingModule();

      const dinar = setup({ group: { ...GROUP, currency: 'BHD' } });
      await settle(dinar.fixture);
      await typeAndWait(dinar.fixture, amount(dinar.el), '1.234');
      expect(sent(dinar.api)[0].amountMinor).toBe(1234);
    });
  });

  describe('the date', () => {
    it('only offers the days the server accepts', async () => {
      const { fixture, el } = setup();
      await settle(fixture);

      const date = el.querySelector('input[type=date]') as HTMLInputElement;
      expect(date.min).toBe('2000-01-01');
      expect(date.max).toBe('2100-12-31');
    });
  });

  describe('saving', () => {
    it('sends what is on the screen as integers, and nothing the preview computed', async () => {
      const { api, fixture, el, saved } = setup();
      await settle(fixture);
      type(description(el), '  Dinner  ');
      await typeAndWait(fixture, amount(el), '100.10');
      type(el.querySelector('select'), 'ben');
      await settle(fixture);

      click(button(el, 'Save expense'));
      await settle(fixture);

      expect(api.createExpense).toHaveBeenCalledWith('goa', {
        description: 'Dinner',
        amountMinor: 10010,
        paidByPersonId: 'ben',
        splitType: 'EQUAL',
        date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        splits: [{ personId: 'asha', value: null }, { personId: 'ben', value: null }, { personId: 'chen', value: null }],
      });
      expect(JSON.stringify(api.createExpense.mock.calls[0][1])).not.toContain('owed');
      expect(saved).toHaveBeenCalledOnce();
    });

    it('sends the latest inputs when Save is pressed before the preview has caught up', async () => {
      const { api, fixture, el } = setup();
      await settle(fixture);
      type(description(el), 'Dinner');
      await typeAndWait(fixture, amount(el), '100');
      expect(shares(el)[0]).toBe('1000');

      type(amount(el), '200');
      await settle(fixture); // no pause: the shown shares are still those of 100
      click(button(el, 'Save expense'));
      await settle(fixture);

      expect(api.createExpense.mock.calls[0][1].amountMinor).toBe(20000);
    });

    it('stays open and says what the server said when saving fails', async () => {
      const createExpense = vi.fn(() => throwError(() => new HttpErrorResponse({ status: 400, error: { message: 'The amounts add up to 11000 but the expense is 12000.' } })));
      const { fixture, el, saved } = setup({ over: { createExpense } });
      await settle(fixture);
      type(description(el), 'Dinner');
      await typeAndWait(fixture, amount(el), '100');

      click(button(el, 'Save expense'));
      await settle(fixture);

      expect(textOf(el)).toContain('The amounts add up to 11000 but the expense is 12000.');
      expect(saved).not.toHaveBeenCalled();
      expect(button(el, 'Save expense').disabled).toBe(false);
    });

    it('cannot be saved without a description, an amount or anyone in the split', async () => {
      const { api, fixture, el } = setup({ described: false });
      await settle(fixture);
      expect(textOf(el)).toContain('Add a description.');
      expect(button(el, 'Save expense').disabled).toBe(true);

      type(description(el), 'Dinner');
      await settle(fixture);
      expect(textOf(el)).toContain('Enter an amount greater than zero.');

      type(amount(el), '0');
      await settle(fixture);
      expect(textOf(el)).toContain('Enter an amount greater than zero.');

      type(amount(el), '10');
      for (const box of el.querySelectorAll('.sw-split-row input[type=checkbox]')) click(box);
      await settle(fixture);
      expect(textOf(el)).toContain('Choose at least one person to split with.');
      expect(api.createExpense).not.toHaveBeenCalled();
      expect(description(el)?.getAttribute('maxlength')).toBe('100');
    });
  });

  describe('editing', () => {
    it('reopens the percentages as they were typed, and saves with the version it read', async () => {
      const { api, fixture, el } = setup({ expense: expense('PERCENT', [3334, 3333, 3333], 9999) });
      await settle(fixture);

      expect((description(el) as HTMLInputElement).value).toBe('Hotel');
      expect((amount(el) as HTMLInputElement).value).toBe('99.99');
      expect(rowInputs(el).map((i) => i.value)).toEqual(['33.34', '33.33', '33.33']);
      expect((el.querySelector('select') as HTMLSelectElement).value).toBe('chen');
      expect(button(el, 'Percentages').getAttribute('aria-pressed')).toBe('true');

      type(description(el), 'Hotel (late checkout)');
      click(button(el, 'Save changes'));
      await settle(fixture);

      expect(api.updateExpense).toHaveBeenCalledWith('goa', 'e1', {
        description: 'Hotel (late checkout)',
        amountMinor: 9999,
        paidByPersonId: 'chen',
        splitType: 'PERCENT',
        date: '2026-12-23',
        splits: [{ personId: 'asha', value: 3334 }, { personId: 'ben', value: 3333 }, { personId: 'chen', value: 3333 }],
        version: 3,
      });
    });

    it('reopens shares and exact amounts as typed, and an equal split without values', async () => {
      const shares = setup({ expense: expense('SHARES', [1, 2, 4], 10000) });
      await settle(shares.fixture);
      expect(rowInputs(shares.el).map((i) => i.value)).toEqual(['1', '2', '4']);
      TestBed.resetTestingModule();

      const exact = setup({ expense: expense('EXACT', [7000, 3000, 2000], 12000) });
      await settle(exact.fixture);
      expect(rowInputs(exact.el).map((i) => i.value)).toEqual(['70.00', '30.00', '20.00']);
      TestBed.resetTestingModule();

      const equal = setup({ expense: expense('EQUAL', [null, null, null], 10001) });
      await settle(equal.fixture);
      expect(rowInputs(equal.el)).toEqual([]);
      expect((amount(equal.el) as HTMLInputElement).value).toBe('100.01');
    });

    it('leaves out, when reopened, the people who were not in the expense', async () => {
      const partial: Expense = { ...expense('EQUAL', [null, null], 3000), splits: [{ personId: 'asha', value: null, owedMinor: 1500 }, { personId: 'ben', value: null, owedMinor: 1500 }] };
      const { api, fixture, el } = setup({ expense: partial });
      await settle(fixture);
      vi.advanceTimersByTime(400);
      fixture.detectChanges();

      expect(sent(api)[0].splits.map((s) => s.ref)).toEqual(['asha', 'ben']);
      expect(shares(el)[2]).toBe('not included');
    });
  });

  describe('someone new', () => {
    it('is added to your people with a name and, if you have it, an email, and then to the group', async () => {
      const { api, fixture, el, groupChanged } = setup();
      await settle(fixture);
      const name = el.querySelector('input[placeholder="Name"]');
      const email = el.querySelector('input[inputmode="email"]');

      type(name, 'Dev');
      type(email, 'dev@example.com');
      await settle(fixture);
      click(button(el, 'Add to group'));
      await settle(fixture);

      expect(api.createPerson).toHaveBeenCalledWith({ name: 'Dev', email: 'dev@example.com' });
      expect(api.addMember).toHaveBeenCalledWith('goa', 'dev');
      expect(groupChanged).toHaveBeenCalledOnce();
      expect(groupChanged.mock.calls[0][0].members).toHaveLength(4);
      expect((name as HTMLInputElement).value).toBe('');
      expect((email as HTMLInputElement).value).toBe('');
    });

    it('wants a name and a real email, and Enter adds instead of saving the expense', async () => {
      const { api, fixture, el } = setup();
      await settle(fixture);
      const name = el.querySelector('input[placeholder="Name"]');
      const email = el.querySelector('input[inputmode="email"]');

      type(email, 'dev@example.com');
      click(button(el, 'Add to group'));
      await settle(fixture);
      expect(textOf(el)).toContain('Give the person a name.');

      type(name, 'Dev');
      type(email, 'nope');
      const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
      name?.dispatchEvent(enter);
      await settle(fixture);

      expect(enter.defaultPrevented).toBe(true);
      expect(textOf(el)).toContain('“nope” isn’t a valid email address.');
      expect(api.createPerson).not.toHaveBeenCalled();
      expect(api.createExpense).not.toHaveBeenCalled();
    });
  });
});
