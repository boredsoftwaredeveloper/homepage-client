import { HttpErrorResponse } from '@angular/common/http';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { Api } from './api';
import { button, click, settle, textOf, type } from './dom-testing';
import { HostContext } from './host-context';
import { Me, MeUpdate, Overview } from './models';
import { Nav } from './nav';
import { Profile } from './profile';

const ME: Me = { selfPersonId: 'asha', label: 'Asha', defaultCurrency: 'INR' };
const FRESH: Me = { selfPersonId: 'new-asha', label: 'You', defaultCurrency: null };
const OVERVIEW: Overview = { me: FRESH, groups: [], totals: [] };

function setup(mode: 'guest' | 'cookie', over: Record<string, unknown> = {}) {
  const api = {
    updateMe: vi.fn((body: MeUpdate) => of({ ...ME, ...body })),
    clearGuestData: vi.fn(),
    me: vi.fn(() => of(FRESH)),
    overview: vi.fn(() => of(OVERVIEW)),
    ...over,
  };
  TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection(), { provide: Api, useValue: api }] });
  const ctx = TestBed.inject(HostContext);
  ctx.mode.set(mode);
  ctx.me.set(ME);
  const fixture = TestBed.createComponent(Profile);
  return { api, ctx, fixture, el: fixture.nativeElement as HTMLElement };
}

const nameField = (el: HTMLElement) => el.querySelector('input.sw-input') as HTMLInputElement;

describe('Profile', () => {
  it('shows a name and a default currency, and no email or account details', async () => {
    const { fixture, el } = setup('cookie');
    await settle(fixture);

    expect(nameField(el).value).toBe('Asha');
    expect(nameField(el).getAttribute('maxlength')).toBe('60');
    expect(textOf(el)).not.toContain('@');
  });

  it('replaces the name and the default currency together', async () => {
    const { api, ctx, fixture, el } = setup('cookie');
    await settle(fixture);

    type(nameField(el), '  Asha V ');
    type(el.querySelector('select'), 'USD');
    click(button(el, 'Save changes'));
    await settle(fixture);

    expect(api.updateMe).toHaveBeenCalledWith({ label: 'Asha V', defaultCurrency: 'USD' });
    expect(ctx.me()).toMatchObject({ label: 'Asha V', defaultCurrency: 'USD' });
    expect(textOf(el)).toContain('Saved.');
  });

  it('wants a name', async () => {
    const { api, fixture, el } = setup('cookie');
    await settle(fixture);

    type(nameField(el), '   ');
    click(button(el, 'Save changes'));
    await settle(fixture);

    expect(textOf(el)).toContain('Enter a name.');
    expect(api.updateMe).not.toHaveBeenCalled();
  });

  it('shows what the server said when saving fails', async () => {
    const updateMe = vi.fn(() => throwError(() => new HttpErrorResponse({ status: 400, error: { message: 'Use a three-letter currency code, like USD.' } })));
    const { fixture, el } = setup('cookie', { updateMe });
    await settle(fixture);

    click(button(el, 'Save changes'));
    await settle(fixture);

    expect(textOf(el)).toContain('Use a three-letter currency code, like USD.');
  });

  describe('clearing the data of a guest', () => {
    it('is offered to a guest and asks first', async () => {
      const { api, fixture, el } = setup('guest');
      await settle(fixture);

      expect(textOf(el)).toContain('Your data');
      click(button(el, 'Clear my data'));
      await settle(fixture);

      expect(textOf(el)).toContain('Erase everything you added here?');
      expect(api.clearGuestData).not.toHaveBeenCalled();
      click(button(el, 'Keep it'));
      await settle(fixture);
      expect(textOf(el)).not.toContain('Erase everything');
    });

    it('forgets the ledger, starts over as a new person, and goes to the home screen', async () => {
      const { api, ctx, fixture, el } = setup('guest');
      TestBed.inject(Nav).toTab('profile');
      await settle(fixture);
      click(button(el, 'Clear my data'));
      await settle(fixture);

      click(button(el.querySelector('.sw-confirm') as HTMLElement, 'Clear my data'));
      await settle(fixture);

      expect(api.clearGuestData).toHaveBeenCalledOnce();
      expect(ctx.me()).toEqual(FRESH);
      expect(api.overview).toHaveBeenCalled();
      expect(TestBed.inject(Nav).tab()).toBe('home');
    });

    it('is not offered to someone who is signed in', async () => {
      const { fixture, el } = setup('cookie');
      await settle(fixture);

      expect(textOf(el)).not.toContain('Clear my data');
    });
  });
});
