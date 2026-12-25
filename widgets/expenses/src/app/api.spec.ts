import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Api } from './api';
import { GuestBackend } from './guest-backend';
import { GuestLedger } from './guest-ledger';
import { HostContext } from './host-context';
import { HttpBackend } from './http-backend';
import { LedgerBackend } from './ledger-backend';

/** Every operation of the interface, with arguments to pass through. */
const calls: [keyof LedgerBackend, unknown[]][] = [
  ['me', []],
  ['updateMe', [{ label: 'Asha', defaultCurrency: 'INR' }]],
  ['overview', []],
  ['people', []],
  ['createPerson', [{ name: 'Ben' }]],
  ['updatePerson', ['p1', { name: 'Ben K', email: null }]],
  ['deletePerson', ['p1']],
  ['peopleBalances', []],
  ['createGroup', [{ name: 'Goa', currency: 'INR' }]],
  ['group', ['g1']],
  ['updateGroup', ['g1', { name: 'Goa 2026', currency: 'INR', version: 2 }]],
  ['deleteGroup', ['g1', true]],
  ['addMember', ['g1', 'p1']],
  ['removeMember', ['g1', 'p1']],
  ['balances', ['g1']],
  ['expenses', ['g1', 'cursor']],
  ['createExpense', ['g1', { description: 'Dinner' }]],
  ['updateExpense', ['g1', 'e1', { description: 'Dinner', version: 1 }]],
  ['deleteExpense', ['g1', 'e1']],
  ['settlements', ['g1', 'cursor']],
  ['createSettlement', ['g1', { amountMinor: 100 }]],
  ['activity', ['cursor']],
  ['split', [{ currency: 'INR', amountMinor: 100, splitType: 'EQUAL', splits: [] }]],
];

type Fake = Record<keyof LedgerBackend, ReturnType<typeof vi.fn>>;

function fake(): Fake {
  return Object.fromEntries(calls.map(([name]) => [name, vi.fn(() => of(name))])) as Fake;
}

describe('Api', () => {
  let api: Api;
  let ctx: HostContext;
  let signedIn: Fake;
  let guest: Fake;

  beforeEach(() => {
    signedIn = fake();
    guest = fake();
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        { provide: HttpBackend, useValue: signedIn },
        { provide: GuestBackend, useValue: { ...guest, clear: vi.fn() } },
      ],
    });
    // Built first, as in the widget, where the mode is only set afterwards by an effect.
    api = TestBed.inject(Api);
    ctx = TestBed.inject(HostContext);
  });

  for (const [name, args] of calls) {
    it(`${name}: goes to the guest backend in guest mode, with its arguments`, () => {
      ctx.mode.set('guest');
      let answer: unknown;

      (api[name] as (...a: unknown[]) => { subscribe: (f: (v: unknown) => void) => void })(...args).subscribe((v) => (answer = v));

      expect(guest[name]).toHaveBeenCalledWith(...args);
      expect(signedIn[name]).not.toHaveBeenCalled();
      expect(answer).toBe(name);
    });

    it(`${name}: goes to the signed-in backend in cookie and token mode, with its arguments`, () => {
      for (const mode of ['cookie', 'token'] as const) {
        ctx.mode.set(mode);
        (api[name] as (...a: unknown[]) => unknown)(...args);
      }

      expect(signedIn[name]).toHaveBeenCalledTimes(2);
      expect(signedIn[name]).toHaveBeenCalledWith(...args);
      expect(guest[name]).not.toHaveBeenCalled();
    });
  }

  it('follows the mode at the moment of each call, not the one it was built in', () => {
    api.overview();
    ctx.mode.set('guest');
    api.overview();
    ctx.mode.set('cookie');
    api.overview();
    ctx.mode.set('guest');
    api.overview();

    expect(signedIn.overview).toHaveBeenCalledTimes(2);
    expect(guest.overview).toHaveBeenCalledTimes(2);
  });

  it('passes deleteGroup’s default on as not forced', () => {
    ctx.mode.set('cookie');

    api.deleteGroup('g1');

    expect(signedIn.deleteGroup).toHaveBeenCalledWith('g1', false);
  });
});

describe('Api.clearGuestData', () => {
  it('forgets the guest’s ledger and nothing else', () => {
    sessionStorage.clear();
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection(), provideHttpClient()] });
    const ledger = TestBed.inject(GuestLedger);
    ledger.addPerson('Ben');

    TestBed.inject(Api).clearGuestData();

    expect(ledger.data.people).toHaveLength(1);
  });
});
