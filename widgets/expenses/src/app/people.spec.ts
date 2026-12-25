import { HttpErrorResponse } from '@angular/common/http';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { Api } from './api';
import { button, check, click, settle, textOf, type } from './dom-testing';
import { Overview, PeopleBalances, Person, PersonInput } from './models';
import { People } from './people';

const ASHA: Person = { id: 'asha', name: 'Asha', isSelf: true };
const BEN: Person = { id: 'ben', name: 'Ben', emailMasked: 'b***@example.com', isSelf: false };
const CHEN: Person = { id: 'chen', name: 'Chen', isSelf: false };

/** The contract's example: Asha +524, Ben -524, Chen 0. */
const BALANCES: PeopleBalances = {
  people: [
    { personId: 'asha', byCurrency: [{ currency: 'INR', netMinor: 524 }] },
    { personId: 'ben', byCurrency: [{ currency: 'INR', netMinor: -524 }] },
    { personId: 'chen', byCurrency: [{ currency: 'INR', netMinor: 0 }] },
  ],
};

/** Totals that are not the sum of anything in the rows, so the header can only come from the server. */
const OVERVIEW: Overview = {
  me: { selfPersonId: 'asha', label: 'Asha', defaultCurrency: 'INR' },
  groups: [],
  totals: [{ currency: 'INR', owedToMeMinor: 99900, iOweMinor: 0 }],
};

const conflict = (message: string) => throwError(() => new HttpErrorResponse({ status: 409, error: { message } }));

function setup(over: Record<string, unknown> = {}) {
  const api = {
    people: vi.fn(() => of([CHEN, BEN, ASHA])),
    peopleBalances: vi.fn(() => of(BALANCES)),
    overview: vi.fn(() => of(OVERVIEW)),
    createPerson: vi.fn((body: PersonInput) => of({ id: 'dev', name: body.name, isSelf: false })),
    updatePerson: vi.fn((id: string, body: PersonInput) => of({ id, name: body.name, isSelf: false })),
    deletePerson: vi.fn(() => of(undefined)),
    ...over,
  };
  TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection(), { provide: Api, useValue: api }] });
  const fixture = TestBed.createComponent(People);
  return { api, fixture, el: fixture.nativeElement as HTMLElement };
}

const rows = (el: HTMLElement): HTMLElement[] => [...el.querySelectorAll<HTMLElement>('li.sw-member')];
const nameField = (el: HTMLElement) => el.querySelector('input[placeholder="Name"]');
const emailField = (el: HTMLElement) => el.querySelector('input[inputmode="email"]');

describe('People', () => {
  it('lists everyone but the guest, with the email masked and where each person stands, as the server says', async () => {
    const { fixture, el } = setup();
    await settle(fixture);

    const [chen, ben] = rows(el).map(textOf);

    expect(rows(el)).toHaveLength(2);
    expect(chen).toContain('Chen');
    expect(chen).toContain('settled up');
    expect(ben).toContain('Ben');
    expect(ben).toContain('b***@example.com');
    expect(ben).toMatch(/owes .*5[.,]24/);
    expect(textOf(el)).not.toContain('Asha');
  });

  it('shows the totals of the overview, not a sum of what is on the page', async () => {
    const { fixture, el } = setup();
    await settle(fixture);

    const cards = textOf(el.querySelector('.sw-cards'));

    expect(cards).toContain('You are owed · INR');
    expect(cards).toMatch(/999[.,]00/);
    expect(cards).toContain('You owe · INR');
  });

  it('says a person is owed money when their balance is positive', async () => {
    const { fixture, el } = setup({
      peopleBalances: vi.fn(() => of({ people: [{ personId: 'ben', byCurrency: [{ currency: 'INR', netMinor: 1250 }] }] })),
    });
    await settle(fixture);

    expect(textOf(rows(el)[1])).toMatch(/is owed .*12[.,]50/);
  });

  it('searches by name and filters by who owes and who is owed', async () => {
    const { fixture, el } = setup();
    await settle(fixture);

    type(el.querySelector('input[type=search]'), 'ch');
    await settle(fixture);
    expect(rows(el).map((r) => textOf(r))).toEqual([expect.stringContaining('Chen')]);

    type(el.querySelector('input[type=search]'), '');
    click(button(el, 'Owe'));
    await settle(fixture);
    expect(rows(el)).toHaveLength(1);
    expect(textOf(rows(el)[0])).toContain('Ben');

    click(button(el, 'Owed'));
    await settle(fixture);
    expect(textOf(el)).toContain('No one matches.');

    click(button(el, 'Settled'));
    await settle(fixture);
    expect(textOf(rows(el)[0])).toContain('Chen');
  });

  it('adds a person with a name alone, and asks for the list again', async () => {
    const { api, fixture, el } = setup();
    await settle(fixture);

    click(button(el, '+ Add person'));
    await settle(fixture);
    type(nameField(el), '  Dev  ');
    click(button(el, 'Save'));
    await settle(fixture);

    expect(api.createPerson).toHaveBeenCalledWith({ name: 'Dev' });
    expect(api.people).toHaveBeenCalledTimes(2);
    expect(el.querySelector('sw-modal')).toBeNull();
  });

  it('adds a person with an email only when it is a real address, and says so otherwise', async () => {
    const { api, fixture, el } = setup();
    await settle(fixture);
    click(button(el, '+ Add person'));
    await settle(fixture);

    type(nameField(el), 'Dev');
    type(emailField(el), 'nope');
    click(button(el, 'Save'));
    await settle(fixture);
    expect(textOf(el)).toContain('“nope” isn’t a valid email address.');
    expect(api.createPerson).not.toHaveBeenCalled();

    type(emailField(el), 'dev@example.com');
    click(button(el, 'Save'));
    await settle(fixture);
    expect(api.createPerson).toHaveBeenCalledWith({ name: 'Dev', email: 'dev@example.com' });
  });

  it('wants a name, and keeps the limits the contract states on the fields', async () => {
    const { api, fixture, el } = setup();
    await settle(fixture);
    click(button(el, '+ Add person'));
    await settle(fixture);

    click(button(el, 'Save'));
    await settle(fixture);

    expect(textOf(el)).toContain('Give the person a name.');
    expect(api.createPerson).not.toHaveBeenCalled();
    expect(nameField(el)?.getAttribute('maxlength')).toBe('60');
    expect(emailField(el)?.getAttribute('maxlength')).toBe('254');
  });

  it('edits a person: an empty email keeps the one on file, a typed one replaces it, and "Remove" sends null', async () => {
    const { api, fixture, el } = setup();
    await settle(fixture);
    const ben = () => rows(el).find((r) => textOf(r).includes('Ben')) as HTMLElement;

    click(button(ben(), 'Edit'));
    await settle(fixture);
    expect((nameField(el) as HTMLInputElement).value).toBe('Ben');
    expect(emailField(el)?.getAttribute('placeholder')).toBe('b***@example.com');
    type(nameField(el), 'Ben K');
    click(button(el, 'Save'));
    await settle(fixture);
    expect(api.updatePerson).toHaveBeenLastCalledWith('ben', { name: 'Ben K' });

    click(button(ben(), 'Edit'));
    await settle(fixture);
    type(emailField(el), 'new@example.com');
    click(button(el, 'Save'));
    await settle(fixture);
    expect(api.updatePerson).toHaveBeenLastCalledWith('ben', { name: 'Ben', email: 'new@example.com' });

    click(button(ben(), 'Edit'));
    await settle(fixture);
    check(el.querySelector('label.sw-check input'));
    click(button(el, 'Save'));
    await settle(fixture);
    expect(api.updatePerson).toHaveBeenLastCalledWith('ben', { name: 'Ben', email: null });
  });

  it('asks before deleting, and says why when a person cannot be deleted', async () => {
    const { api, fixture, el } = setup({ deletePerson: vi.fn(() => conflict('Remove them from their groups first.')) });
    await settle(fixture);
    const ben = () => rows(el).find((r) => textOf(r).includes('Ben')) as HTMLElement;

    click(button(ben(), 'Delete'));
    await settle(fixture);
    expect(textOf(ben())).toContain('Delete Ben?');
    expect(api.deletePerson).not.toHaveBeenCalled();

    click(button(ben().querySelector('.sw-confirm') as HTMLElement, 'Delete'));
    await settle(fixture);

    expect(api.deletePerson).toHaveBeenCalledWith('ben');
    expect(textOf(el)).toContain('Remove them from their groups first.');
    expect(rows(el)).toHaveLength(2);
  });

  it('lists the people even when the numbers cannot be had, and does not call anyone settled up', async () => {
    const { api, fixture, el } = setup({
      peopleBalances: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 503, error: { message: 'Can’t calculate right now. Try again.' } }))),
    });
    await settle(fixture);

    expect(rows(el)).toHaveLength(2);
    expect(textOf(el)).toContain('Can’t calculate right now. Try again.');
    expect(textOf(el)).not.toContain('settled up');

    api.peopleBalances.mockReturnValue(of(BALANCES));
    click(button(el, 'Try again'));
    await settle(fixture);
    expect(textOf(el)).toContain('settled up');
    expect(textOf(el)).not.toContain('Can’t calculate');
  });

  it('invites the first person when there is nobody yet', async () => {
    const { fixture, el } = setup({ people: vi.fn(() => of([ASHA])) });
    await settle(fixture);

    expect(textOf(el)).toContain('No people yet');
    click(button(el, 'Add a person'));
    await settle(fixture);

    expect(el.querySelector('sw-modal')).not.toBeNull();
  });
});
