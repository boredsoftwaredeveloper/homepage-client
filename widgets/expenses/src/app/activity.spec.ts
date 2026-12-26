import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { Activity, currencySymbol } from './activity';
import { Api } from './api';
import { button, click, settle, textOf } from './dom-testing';
import { HostContext } from './host-context';
import { ActivityItem, PersonRef } from './models';

const person = (personId: string, name: string): PersonRef => ({ personId, name });

function payment(currency: string): ActivityItem {
  return {
    type: 'PAYMENT',
    id: '1f7d3a85-c4e9-4602-a8b1-9d5e2c0f7a34',
    groupId: '4d8e1b36-a7c2-4590-b3f8-2c6a9d0e5f18',
    groupName: 'Goa trip',
    currency,
    description: null,
    amountMinor: 1250,
    paidBy: person('bob', 'Bob'),
    to: person('alice', 'Alice'),
    date: '2026-12-21',
    createdAt: '2026-12-21T10:00:00Z',
    myPositionMinor: null,
  };
}

describe('currencySymbol', () => {
  it('gives a currency its own symbol', () => {
    expect(currencySymbol('INR')).toBe('₹');
    expect(currencySymbol('USD')).toBe('$');
    expect(currencySymbol('EUR')).toBe('€');
  });

  it('falls back to the code when there is no symbol or the code is malformed', () => {
    expect(currencySymbol('ZZZ')).toBe('ZZZ');
    expect(currencySymbol('not a code')).toBe('not a code');
  });
});

describe('Activity', () => {
  function render(item: ActivityItem): HTMLElement {
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection(), { provide: Api, useValue: { activity: () => of({ items: [item], nextBefore: null }) } }],
    });
    const fixture = TestBed.createComponent(Activity);
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  it("shows the group's currency symbol on a payment, not a fixed rupee sign", () => {
    expect(render(payment('USD')).querySelector('.sw-tile')!.textContent!.trim()).toBe('$');
  });
});

describe('Activity: what each item means for the guest, and long lists', () => {
  const expense = (id: string, description: string, myPositionMinor: number | null, date = '2026-12-24'): ActivityItem => ({
    ...payment('INR'),
    type: 'EXPENSE',
    id,
    description,
    to: null,
    date,
    amountMinor: 10000,
    paidBy: person('asha', 'Asha'),
    myPositionMinor,
  });

  async function open(pages: Record<string, { items: ActivityItem[]; nextBefore: string | null }>) {
    const activity = vi.fn((before?: string) => of(pages[before ?? 'first']));
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection(), { provide: Api, useValue: { activity } }] });
    TestBed.inject(HostContext).me.set({ selfPersonId: 'asha', label: 'Asha', defaultCurrency: 'INR' });
    const fixture = TestBed.createComponent(Activity);
    await settle(fixture);
    return { activity, fixture, el: fixture.nativeElement as HTMLElement };
  }

  it('says whether the guest lent, owes or was not involved, from the position the server gave', async () => {
    const { el } = await open({
      first: { items: [expense('a', 'Scooter', 8571), expense('b', 'Hotel', -3333), expense('c', 'Taxi', null), expense('d', 'Even', 0)], nextBefore: null },
    });

    const rows = [...el.querySelectorAll('.sw-row')].map((r) => textOf(r));
    expect(rows[0]).toMatch(/You paid .*100/);
    expect(rows[0]).toMatch(/you lent .*85[.,]71/);
    expect(rows[1]).toMatch(/you owe .*33[.,]33/);
    expect(rows[2]).toContain('not involved');
    expect(rows[3]).toContain('even');
  });

  it('shows the first page, and the next one below it when asked, without repeating anything', async () => {
    const { activity, fixture, el } = await open({
      first: { items: [expense('a', 'Scooter', 1), expense('b', 'Hotel', 1)], nextBefore: 'more' },
      more: { items: [expense('c', 'Taxi', 1, '2026-12-01')], nextBefore: null },
    });
    expect([...el.querySelectorAll('.sw-row-title')].map((t) => textOf(t))).toEqual(['Scooter', 'Hotel']);

    click(button(el, 'Show more'));
    await settle(fixture);

    expect(activity).toHaveBeenLastCalledWith('more');
    expect([...el.querySelectorAll('.sw-row-title')].map((t) => textOf(t))).toEqual(['Scooter', 'Hotel', 'Taxi']);
    expect(textOf(el)).not.toContain('Show more');
  });

  it('shows no Show more button when everything fits on one page', async () => {
    const { el } = await open({ first: { items: [expense('a', 'Scooter', 1)], nextBefore: null } });

    expect(textOf(el)).not.toContain('Show more');
  });
});
