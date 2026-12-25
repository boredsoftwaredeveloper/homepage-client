import { HttpErrorResponse } from '@angular/common/http';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { Api } from './api';
import { button, check, click, settle, textOf, type } from './dom-testing';
import { GroupCreate } from './group-create';
import { HostContext } from './host-context';
import { GroupCreate as GroupCreateBody, Person, PersonInput } from './models';

const ASHA: Person = { id: 'asha', name: 'Asha', isSelf: true };
const BEN: Person = { id: 'ben', name: 'Ben', emailMasked: 'b***@example.com', isSelf: false };
const CHEN: Person = { id: 'chen', name: 'Chen', isSelf: false };
const person = (name: string): Person => ({ id: `new-${name}`, name, isSelf: false });

const conflict = (message: string) => throwError(() => new HttpErrorResponse({ status: 409, error: { message } }));

function setup(over: Record<string, unknown> = {}) {
  const api = {
    people: vi.fn(() => of([CHEN, BEN, ASHA])),
    createPerson: vi.fn((body: PersonInput) => of(person(body.name))),
    createGroup: vi.fn((body: GroupCreateBody) => of({ id: 'goa', name: body.name, currency: body.currency, memberCount: 2, myBalanceMinor: 0, version: 0, members: [] })),
    ...over,
  };
  TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection(), { provide: Api, useValue: api }] });
  TestBed.inject(HostContext).defaultCurrency.set('INR');
  const fixture = TestBed.createComponent(GroupCreate);
  const created = vi.fn();
  fixture.componentInstance.created.subscribe(created);
  const el = fixture.nativeElement as HTMLElement;
  return { api, fixture, el, created };
}

const groupName = (el: HTMLElement) => el.querySelector('input[placeholder^="Goa trip"]');
const newName = (el: HTMLElement) => el.querySelector('input[placeholder="Name"]');
const newEmail = (el: HTMLElement) => el.querySelector('input[inputmode="email"]');
const known = (el: HTMLElement): string[] => [...el.querySelectorAll('.sw-split-row')].map(textOf);
const chips = (el: HTMLElement): string[] => [...el.querySelectorAll('.sw-chip')].map((c) => textOf(c).replace('✕', '').trim());

describe('GroupCreate', () => {
  it('offers the people you already have, but not yourself, with their emails masked', async () => {
    const { fixture, el } = setup();
    await settle(fixture);

    expect(known(el)).toEqual([expect.stringContaining('Chen'), expect.stringMatching(/Ben.*b\*\*\*@example\.com/)]);
    expect(textOf(el)).toContain('You’re added automatically.');
    expect(textOf(el)).not.toContain('Asha');
    expect(groupName(el)?.getAttribute('maxlength')).toBe('60');
  });

  it('makes the group with the people that were ticked, in the currency that was chosen, and tells the host', async () => {
    const { api, fixture, el, created } = setup();
    await settle(fixture);

    check(el.querySelectorAll('.sw-split-row input[type=checkbox]')[1]);
    type(groupName(el), ' Goa trip ');
    click(button(el, 'Create group'));
    await settle(fixture);

    expect(api.createGroup).toHaveBeenCalledWith({ name: 'Goa trip', currency: 'INR', memberIds: ['ben'] });
    expect(api.createPerson).not.toHaveBeenCalled();
    expect(created).toHaveBeenCalledOnce();
    expect(created.mock.calls[0][0]).toMatchObject({ id: 'goa', name: 'Goa trip' });
  });

  it('creates new people first, by name with or without an email, and then the group with them in it', async () => {
    const { api, fixture, el } = setup();
    await settle(fixture);

    type(newName(el), 'Dev');
    click(button(el, 'Add a new person'));
    await settle(fixture);
    type(newName(el), 'Eve');
    type(newEmail(el), 'eve@example.com');
    click(button(el, 'Add a new person'));
    await settle(fixture);
    expect(chips(el)).toEqual(['Dev', 'Eve']);
    expect(api.createPerson).not.toHaveBeenCalled();

    type(groupName(el), 'Flat 4B');
    click(button(el, 'Create group'));
    await settle(fixture);

    expect(api.createPerson).toHaveBeenNthCalledWith(1, { name: 'Dev' });
    expect(api.createPerson).toHaveBeenNthCalledWith(2, { name: 'Eve', email: 'eve@example.com' });
    expect(api.createGroup).toHaveBeenCalledWith({ name: 'Flat 4B', currency: 'INR', memberIds: ['new-Dev', 'new-Eve'] });
    expect(Math.max(...api.createPerson.mock.invocationCallOrder)).toBeLessThan(api.createGroup.mock.invocationCallOrder[0]);
  });

  it('adds a person who was typed but not added yet when the group is created, and Enter adds instead of submitting', async () => {
    const { api, fixture, el } = setup();
    await settle(fixture);
    type(groupName(el), 'Trip');
    type(newName(el), 'Dev');
    const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });

    newName(el)?.dispatchEvent(enter);
    await settle(fixture);
    expect(enter.defaultPrevented).toBe(true);
    expect(chips(el)).toEqual(['Dev']);
    expect(api.createGroup).not.toHaveBeenCalled();

    type(newName(el), 'Eve');
    click(button(el, 'Create group'));
    await settle(fixture);
    expect(api.createGroup).toHaveBeenCalledWith({ name: 'Trip', currency: 'INR', memberIds: ['new-Dev', 'new-Eve'] });
  });

  it('refuses a new person without a name or with a bad email, and says why', async () => {
    const { api, fixture, el } = setup();
    await settle(fixture);

    type(newEmail(el), 'eve@example.com');
    click(button(el, 'Add a new person'));
    await settle(fixture);
    expect(textOf(el)).toContain('Give the person a name.');

    type(newName(el), 'Eve');
    type(newEmail(el), 'not an email');
    click(button(el, 'Add a new person'));
    await settle(fixture);
    expect(textOf(el)).toContain('“not an email” isn’t a valid email address.');
    expect(chips(el)).toEqual([]);
    expect(api.createPerson).not.toHaveBeenCalled();
  });

  it('wants a group name before anything is created', async () => {
    const { api, fixture, el } = setup();
    await settle(fixture);
    type(newName(el), 'Dev');
    click(button(el, 'Add a new person'));

    click(button(el, 'Create group'));
    await settle(fixture);

    expect(textOf(el)).toContain('Give the group a name.');
    expect(api.createPerson).not.toHaveBeenCalled();
    expect(api.createGroup).not.toHaveBeenCalled();
  });

  it('does not create a person twice when a later step failed and the group is tried again', async () => {
    const createPerson = vi
      .fn()
      .mockReturnValueOnce(of(person('Dev')))
      .mockReturnValueOnce(conflict('The account already holds 200 people.'))
      .mockReturnValueOnce(of(person('Eve')));
    const { api, fixture, el } = setup({ createPerson });
    await settle(fixture);
    for (const name of ['Dev', 'Eve']) {
      type(newName(el), name);
      click(button(el, 'Add a new person'));
      await settle(fixture);
    }
    type(groupName(el), 'Trip');

    click(button(el, 'Create group'));
    await settle(fixture);

    expect(textOf(el)).toContain('The account already holds 200 people.');
    expect(api.createGroup).not.toHaveBeenCalled();
    expect(chips(el)).toEqual(['Eve']);
    expect(known(el).some((row) => row.includes('Dev'))).toBe(true);

    click(button(el, 'Create group'));
    await settle(fixture);

    expect(createPerson).toHaveBeenCalledTimes(3);
    expect(createPerson.mock.calls.map((c) => c[0].name)).toEqual(['Dev', 'Eve', 'Eve']);
    expect(api.createGroup).toHaveBeenCalledWith({ name: 'Trip', currency: 'INR', memberIds: ['new-Dev', 'new-Eve'] });
  });

  it('shows what went wrong with the group itself and lets the guest try again', async () => {
    const createGroup = vi.fn().mockReturnValueOnce(conflict('A guest can have up to 5 groups.'));
    const { fixture, el, created } = setup({ createGroup });
    await settle(fixture);
    type(groupName(el), 'Trip');

    click(button(el, 'Create group'));
    await settle(fixture);

    expect(textOf(el)).toContain('A guest can have up to 5 groups.');
    expect(created).not.toHaveBeenCalled();
    expect(button(el, 'Create group').disabled).toBe(false);
  });
});
