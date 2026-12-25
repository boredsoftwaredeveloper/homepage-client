import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { Api } from './api';
import { button, click, settle, textOf } from './dom-testing';
import { HostContext } from './host-context';
import { Home } from './home';
import { Nav } from './nav';
import { GroupSummary, Overview } from './models';

const group = (id: string, name: string, myBalanceMinor: number): GroupSummary => ({ id, name, currency: 'INR', memberCount: 3, myBalanceMinor });

function setup(overview: Partial<Overview> = {}) {
  const api = {
    overview: vi.fn(() => of({ me: { selfPersonId: 'asha', label: 'Asha V', defaultCurrency: 'INR' }, groups: [], totals: [], ...overview })),
    people: vi.fn(() => of([])),
  };
  TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection(), { provide: Api, useValue: api }] });
  TestBed.inject(HostContext).me.set({ selfPersonId: 'asha', label: 'Asha V', defaultCurrency: 'INR' });
  const fixture = TestBed.createComponent(Home);
  return { api, fixture, el: fixture.nativeElement as HTMLElement };
}

const digits = (text: string): string => text.replace(/\D/g, '');

describe('Home', () => {
  it('greets the guest by the first word of their name, and invites them to add people, not emails', async () => {
    const { fixture, el } = setup();
    await settle(fixture);

    expect(textOf(el.querySelector('h1'))).toBe('Hi, Asha');
    expect(textOf(el)).toContain('add the people you split with');
    expect(textOf(el)).not.toContain('email');
  });

  it('shows what is owed and what is owed back per currency as the server gave them, and adds nothing up', async () => {
    const { fixture, el } = setup({
      groups: [group('goa', 'Goa trip', 52400)],
      totals: [
        { currency: 'INR', owedToMeMinor: 52400, iOweMinor: 1200 },
        { currency: 'USD', owedToMeMinor: 0, iOweMinor: 0 },
      ],
    });
    await settle(fixture);

    const cards = [...el.querySelectorAll('.sw-balance')];
    expect(cards).toHaveLength(1); // a currency with nothing owed either way is left out
    const text = textOf(cards[0]);
    expect(text).toContain('you are owed · INR');
    expect(text).toContain('you owe · INR');
    expect(digits(text)).toContain('52400');
    expect(digits(text)).toContain('1200');
    expect(digits(text)).not.toContain('51200'); // 52400 - 1200: never worked out here
  });

  it('puts the groups where money is owed either way first, the biggest first, and leaves out the settled ones', async () => {
    const { fixture, el } = setup({ groups: [group('a', 'Small', 100), group('b', 'Even', 0), group('c', 'Big', -50000)] });
    await settle(fixture);

    const titles = [...el.querySelectorAll('.sw-row-title')].map((t) => textOf(t));
    expect(titles).toEqual(['Big', 'Small']);
    expect(textOf(el.querySelectorAll('.sw-row')[0])).toContain('you owe');
    expect(textOf(el.querySelectorAll('.sw-row')[1])).toContain('you are owed');
  });

  it('opens a group from the list', async () => {
    const { fixture, el } = setup({ groups: [group('goa', 'Goa trip', 100)] });
    await settle(fixture);

    click(el.querySelector('.sw-row'));

    expect(TestBed.inject(Nav).groupId()).toBe('goa');
    expect(TestBed.inject(Nav).tab()).toBe('groups');
  });

  it('offers to create the first group when there is none', async () => {
    const { fixture, el } = setup();
    await settle(fixture);

    click(button(el, 'Create your first group'));
    await settle(fixture);

    expect(el.querySelector('sw-group-create')).not.toBeNull();
  });
});
