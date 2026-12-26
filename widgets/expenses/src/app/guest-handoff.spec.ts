import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { toLedgerExport } from './guest-export';
import { GuestHandoff } from './guest-handoff';
import { GUEST_STORAGE_KEY, GuestLedger, GuestState } from './guest-ledger';
import { HostContext } from './host-context';
import { ImportResult, Me, Overview } from './models';
import { Nav } from './nav';

// What a guest typed. None of it may come back in anything the widget says.
const NAME = 'Ben Kowalski';
const EMAIL = 'ben@example.com';
const DESCRIPTION = 'Secret dinner';
const TYPED = /Kowalski|ben@example|Secret/;

const ACCOUNT: Me = { selfPersonId: 'account-self', label: 'Asha V', defaultCurrency: 'EUR' };
const ADDED: ImportResult = { peopleCreated: 1, groupsCreated: 1, expensesCreated: 1, settlementsCreated: 1 };
const CREATED = { status: 201, statusText: 'Created' };
const KEPT = 'Kept in your account: 1 person, 1 group, 1 expense, 1 payment.';
const IMPORT = '/api/import';
const OVERVIEW = '/api/overview';
const ME = '/api/me';

/** A guest's tab: a friend with an email, a group, an expense and a payment. */
function goaTrip(ledger: GuestLedger): void {
  const asha = ledger.me().selfPersonId;
  const ben = ledger.addPerson(NAME, EMAIL).ref;
  const group = ledger.addGroup('Goa trip', 'INR', [ben]).ref;
  const splits = [asha, ben].map((personId) => ({ personId, value: null }));
  ledger.addExpense(group, { description: DESCRIPTION, amountMinor: 10001, paidByPersonId: asha, splitType: 'EQUAL', date: '2026-12-22', splits }, [
    { ref: asha, owedMinor: 5001 },
    { ref: ben, owedMinor: 5000 },
  ]);
  ledger.addSettlement(group, { fromPersonId: ben, toPersonId: asha, amountMinor: 500, date: '2026-12-25' });
}

describe('GuestHandoff', () => {
  let handoff: GuestHandoff;
  let ledger: GuestLedger;
  let ctx: HostContext;
  let http: HttpTestingController;

  /** The tab as the sign-in round trip leaves it (the ledger is read from sessionStorage), and a signed-in widget. */
  function setup(seed: (ledger: GuestLedger) => void = goaTrip, account: Me = ACCOUNT): void {
    sessionStorage.clear();
    seed(new GuestLedger());
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection(), provideHttpClient(), provideHttpClientTesting(), GuestHandoff],
    });
    ledger = TestBed.inject(GuestLedger);
    ctx = TestBed.inject(HostContext);
    ctx.mode.set('cookie');
    ctx.defaultCurrency.set('INR');
    ctx.me.set(account);
    http = TestBed.inject(HttpTestingController);
    handoff = TestBed.inject(GuestHandoff);
  }

  /** Presses Keep it and has the server take the import. */
  function keepAndAccept(): void {
    handoff.keep();
    http.expectOne(IMPORT).flush(ADDED, CREATED);
  }

  const stored = (): GuestState => JSON.parse(sessionStorage.getItem(GUEST_STORAGE_KEY) as string);

  afterEach(() => http.verify());

  it('knows what the tab holds, and sends nothing until the person chooses', () => {
    setup();

    expect(handoff.pending()).toEqual({ people: 1, groups: 1, expenses: 1, payments: 1 });
    http.expectNone(() => true);
  });

  it('has nothing to ask about a tab that holds nothing', () => {
    setup(() => undefined);

    expect(handoff.pending()).toBeNull();
    handoff.keep();
    http.expectNone(() => true);
  });

  describe('keeping it', () => {
    it('sends the ledger as one import, and clears the tab only once the server has taken it', () => {
      setup();
      const before = JSON.parse(JSON.stringify(ledger.data)) as GuestState;

      handoff.keep();
      const request = http.expectOne(IMPORT);

      expect(request.request.method).toBe('POST');
      expect(request.request.body).toEqual(toLedgerExport(before));
      expect(handoff.working()).toBe(true);
      expect(stored().groups).toHaveLength(1); // still all there while the server is working
      expect(handoff.pending()).not.toBeNull();

      request.flush(ADDED, CREATED);

      expect(stored().groups).toHaveLength(0);
      expect(stored().people).toHaveLength(1);
      expect(JSON.stringify(stored())).not.toMatch(TYPED);
      expect(handoff.pending()).toBeNull();
      expect(handoff.working()).toBe(false);
      expect(handoff.kept()).toBe(KEPT);
      http.expectOne(OVERVIEW).flush({ me: ACCOUNT, groups: [], totals: [] } satisfies Overview);
      expect(TestBed.inject(Nav).tab()).toBe('home');
    });

    it('imports once however often Keep it is pressed, and Discard it waits for the answer', () => {
      setup();

      handoff.keep();
      handoff.keep();
      handoff.discard();
      const request = http.expectOne(IMPORT);
      expect(stored().groups).toHaveLength(1);
      request.flush(ADDED, CREATED);
      handoff.keep();

      http.expectNone(IMPORT);
      http.expectOne(OVERVIEW);
    });

    it('forgets the ledger without sending it anywhere when the person discards it', () => {
      setup();

      handoff.discard();

      expect(stored().groups).toHaveLength(0);
      expect(handoff.pending()).toBeNull();
      http.expectNone(() => true);
    });
  });

  describe('when the server does not take it', () => {
    it.each([400, 401, 409, 413, 429, 500, 0])('%i: says why in a fixed sentence and keeps the tab as it was', (status) => {
      setup();
      handoff.keep();
      const request = http.expectOne(IMPORT);

      const echo = { message: `${NAME} ${EMAIL} ${DESCRIPTION}` }; // a server that repeated what it was sent
      if (status === 0) request.error(new ProgressEvent('error'));
      else request.flush(echo, { status, statusText: 'Refused' });

      expect(handoff.failure()).toContain('Your guest data is still in this tab.');
      // Only an answer that does not say "refused" can have come after the server took the import.
      expect(handoff.failure()?.includes('couldn’t confirm')).toBe(status === 500 || status === 0);
      expect(handoff.failure()).not.toMatch(TYPED);
      expect(handoff.working()).toBe(false);
      expect(handoff.kept()).toBeNull();
      expect(stored().groups).toHaveLength(1);
      expect(handoff.pending()).not.toBeNull();
      http.expectNone(OVERVIEW);
    });

    it('can be tried again, and a new attempt forgets the old complaint', () => {
      setup();
      handoff.keep();
      http.expectOne(IMPORT).flush(null, { status: 429, statusText: 'Too Many Requests' });
      expect(handoff.failure()).toContain('Too many requests');

      handoff.keep();
      expect(handoff.failure()).toBeNull();
      http.expectOne(IMPORT).flush(ADDED, CREATED);

      expect(handoff.kept()).toBe(KEPT);
      http.expectOne(OVERVIEW);
    });
  });

  describe('the guest’s own name and currency', () => {
    it('are not sent when the guest chose neither', () => {
      setup();

      keepAndAccept();

      http.expectNone(ME);
      http.expectOne(OVERVIEW);
    });

    it('go over in one PUT /me with both fields, the one the guest left alone taken from the account', () => {
      setup((l) => {
        goaTrip(l);
        l.updateMe('You', 'usd'); // only the currency was chosen
      });

      keepAndAccept();

      const put = http.expectOne(ME);
      expect(put.request.method).toBe('PUT');
      expect(put.request.body).toEqual({ label: 'Asha V', defaultCurrency: 'USD' });
      put.flush({ ...ACCOUNT, defaultCurrency: 'USD' });
      expect(ctx.me()).toEqual({ ...ACCOUNT, defaultCurrency: 'USD' });
      expect(handoff.kept()).toBe(KEPT);
      http.expectOne(OVERVIEW);
    });

    it.each([
      ['the account’s currency', ACCOUNT, 'EUR'],
      ['the host’s currency when the account has none', { ...ACCOUNT, defaultCurrency: null }, 'INR'],
    ])('go over with %s when only the name was chosen', (_case, account, currency) => {
      setup((l) => {
        goaTrip(l);
        l.updateMe('Asha K', 'usd');
        sessionStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify({ ...stored(), defaultCurrency: null }));
      }, account);

      keepAndAccept();

      const put = http.expectOne(ME);
      expect(put.request.body).toEqual({ label: 'Asha K', defaultCurrency: currency });
      put.flush({ ...account, label: 'Asha K', defaultCurrency: currency });
      http.expectOne(OVERVIEW);
    });

    it('can fail without undoing the import: it is kept, and the guest is told to set them in Profile', () => {
      setup((l) => {
        goaTrip(l);
        l.updateMe('Asha K', 'usd');
      });

      keepAndAccept();
      http.expectOne(ME).flush(null, { status: 503, statusText: 'Unavailable' });

      expect(handoff.kept()).toBe(`${KEPT} Your name and default currency weren’t carried over: set them in Profile.`);
      expect(handoff.pending()).toBeNull();
      expect(handoff.failure()).toBeNull();
      expect(ctx.me()).toEqual(ACCOUNT);
      http.expectOne(OVERVIEW);
    });
  });
});
