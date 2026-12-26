import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Observable } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ExpenseInput, GroupUpdate, GuestSplitRequest, Page, Person } from './models';
import { IMPORT_GUEST } from './contract-examples';
import { HostContext } from './host-context';
import { HttpBackend } from './http-backend';
import { errorMessage } from './util';

// The ids and bodies are the contract's worked examples (docs/api/hisab-barabar-v1.openapi.yaml).
const API = 'https://api.example.com/api/v1/expenses';
const ASHA = '7c9e2d41-3b58-4f6a-a1d0-5e8b94c2f307';
const BEN = 'b2f4a8d6-19c3-4e75-8a02-d6c1e97f3b54';
const CHEN = 'e5a1c7f9-62d4-4b38-9f10-0a3d8c5b6e72';
const GOA = '4d8e1b36-a7c2-4590-b3f8-2c6a9d0e5f18';
const SCOOTER = '6f2a8e05-b3d1-4947-a8c6-7e9d0b4c5a21';

const dinner: ExpenseInput = {
  description: 'Dinner at the beach shack',
  amountMinor: 10001,
  paidByPersonId: ASHA,
  splitType: 'EQUAL',
  date: '2026-12-22',
  splits: [
    { personId: ASHA, value: null },
    { personId: BEN, value: null },
    { personId: CHEN, value: null },
  ],
};
const groupUpdate: GroupUpdate = { name: 'Goa trip 2026', currency: 'INR', version: 2 };
const splitRequest: GuestSplitRequest = {
  currency: 'INR',
  amountMinor: 10001,
  splitType: 'EQUAL',
  splits: [
    { ref: 'asha', value: null },
    { ref: 'ben', value: null },
    { ref: 'chen', value: null },
  ],
};

interface Case {
  name: string;
  run: (backend: HttpBackend) => Observable<unknown>;
  method: string;
  path: string;
  body?: unknown;
}

const cases: Case[] = [
  { name: 'me', run: (b) => b.me(), method: 'GET', path: '/me' },
  { name: 'updateMe', run: (b) => b.updateMe({ label: 'Asha', defaultCurrency: 'INR' }), method: 'PUT', path: '/me', body: { label: 'Asha', defaultCurrency: 'INR' } },
  { name: 'overview', run: (b) => b.overview(), method: 'GET', path: '/overview' },
  { name: 'createPerson', run: (b) => b.createPerson({ name: 'Ben', email: 'ben@example.com' }), method: 'POST', path: '/people', body: { name: 'Ben', email: 'ben@example.com' } },
  { name: 'createPerson without an email sends none', run: (b) => b.createPerson({ name: 'Chen' }), method: 'POST', path: '/people', body: { name: 'Chen' } },
  { name: 'updatePerson keeps the email when it is left out', run: (b) => b.updatePerson(BEN, { name: 'Ben K' }), method: 'PUT', path: `/people/${BEN}`, body: { name: 'Ben K' } },
  { name: 'updatePerson removes the email with null', run: (b) => b.updatePerson(BEN, { name: 'Ben K', email: null }), method: 'PUT', path: `/people/${BEN}`, body: { name: 'Ben K', email: null } },
  { name: 'deletePerson', run: (b) => b.deletePerson(BEN), method: 'DELETE', path: `/people/${BEN}` },
  { name: 'peopleBalances', run: (b) => b.peopleBalances(), method: 'GET', path: '/people/balances' },
  { name: 'createGroup', run: (b) => b.createGroup({ name: 'Goa trip', currency: 'INR', memberIds: [BEN] }), method: 'POST', path: '/groups', body: { name: 'Goa trip', currency: 'INR', memberIds: [BEN] } },
  { name: 'group', run: (b) => b.group(GOA), method: 'GET', path: `/groups/${GOA}` },
  { name: 'updateGroup sends the version it read', run: (b) => b.updateGroup(GOA, groupUpdate), method: 'PUT', path: `/groups/${GOA}`, body: groupUpdate },
  { name: 'deleteGroup', run: (b) => b.deleteGroup(GOA), method: 'DELETE', path: `/groups/${GOA}` },
  { name: 'deleteGroup with force', run: (b) => b.deleteGroup(GOA, true), method: 'DELETE', path: `/groups/${GOA}?force=true` },
  { name: 'addMember has no body', run: (b) => b.addMember(GOA, BEN), method: 'PUT', path: `/groups/${GOA}/members/${BEN}` },
  { name: 'removeMember', run: (b) => b.removeMember(GOA, BEN), method: 'DELETE', path: `/groups/${GOA}/members/${BEN}` },
  { name: 'balances', run: (b) => b.balances(GOA), method: 'GET', path: `/groups/${GOA}/balances` },
  { name: 'expenses, first page', run: (b) => b.expenses(GOA), method: 'GET', path: `/groups/${GOA}/expenses?limit=50` },
  { name: 'expenses, next page', run: (b) => b.expenses(GOA, 'eyJwIjoxfQ'), method: 'GET', path: `/groups/${GOA}/expenses?limit=50&before=eyJwIjoxfQ` },
  { name: 'createExpense', run: (b) => b.createExpense(GOA, dinner), method: 'POST', path: `/groups/${GOA}/expenses`, body: dinner },
  { name: 'updateExpense sends the version it read', run: (b) => b.updateExpense(GOA, SCOOTER, { ...dinner, version: 0 }), method: 'PUT', path: `/groups/${GOA}/expenses/${SCOOTER}`, body: { ...dinner, version: 0 } },
  { name: 'deleteExpense', run: (b) => b.deleteExpense(GOA, SCOOTER), method: 'DELETE', path: `/groups/${GOA}/expenses/${SCOOTER}` },
  { name: 'settlements, first page', run: (b) => b.settlements(GOA), method: 'GET', path: `/groups/${GOA}/settlements?limit=50` },
  { name: 'settlements, next page', run: (b) => b.settlements(GOA, 'next'), method: 'GET', path: `/groups/${GOA}/settlements?limit=50&before=next` },
  { name: 'createSettlement', run: (b) => b.createSettlement(GOA, { fromPersonId: CHEN, toPersonId: ASHA, amountMinor: 4381, date: '2026-12-25' }), method: 'POST', path: `/groups/${GOA}/settlements`, body: { fromPersonId: CHEN, toPersonId: ASHA, amountMinor: 4381, date: '2026-12-25' } },
  { name: 'activity, first page', run: (b) => b.activity(), method: 'GET', path: '/activity?limit=50' },
  { name: 'activity, next page', run: (b) => b.activity('eyJwIjoyfQ'), method: 'GET', path: '/activity?limit=50&before=eyJwIjoyfQ' },
  { name: 'importLedger sends the whole document as it is', run: (b) => b.importLedger(IMPORT_GUEST), method: 'POST', path: '/import', body: IMPORT_GUEST },
  { name: 'split uses the anonymous calculator', run: (b) => b.split(splitRequest), method: 'POST', path: '/guest/split', body: splitRequest },
];

describe('HttpBackend', () => {
  let backend: HttpBackend;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection(), provideHttpClient(), provideHttpClientTesting()] });
    // A trailing slash on purpose: the host page's value is used as given.
    TestBed.inject(HostContext).apiBaseUrl.set(`${API}/`);
    backend = TestBed.inject(HttpBackend);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  const expectRequest = (method: string, path: string): TestRequest =>
    http.expectOne((r) => r.method === method && r.urlWithParams === API + path);

  for (const c of cases) {
    it(`${c.name}: ${c.method} ${c.path.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, ':id')}`, () => {
      let answered = false;
      c.run(backend).subscribe(() => (answered = true));

      const req = expectRequest(c.method, c.path);

      expect(req.request.method).not.toBe('PATCH');
      expect(req.request.body).toEqual(c.body ?? null);
      req.flush(c.method === 'DELETE' ? null : {}, c.method === 'DELETE' ? { status: 204, statusText: 'No Content' } : {});
      expect(answered).toBe(true);
    });
  }

  it('reads every page of people, following nextBefore', () => {
    const asha: Person = { id: ASHA, name: 'Asha', isSelf: true };
    const ben: Person = { id: BEN, name: 'Ben', emailMasked: 'b***@example.com', isSelf: false };
    let people: Person[] = [];
    backend.people().subscribe((p) => (people = p));

    expectRequest('GET', '/people?limit=200').flush({ items: [ben], nextBefore: 'c2' } satisfies Page<Person>);
    expectRequest('GET', '/people?limit=200&before=c2').flush({ items: [asha], nextBefore: null } satisfies Page<Person>);

    expect(people).toEqual([ben, asha]);
  });

  it('puts the cursor in the URL safely', () => {
    backend.activity('a+b/c=&d').subscribe();

    expectRequest('GET', '/activity?limit=50&before=a%2Bb%2Fc%3D%26d').flush({ items: [], nextBefore: null });
  });

  it('keeps an id to one path segment', () => {
    backend.group('../people').subscribe();

    expectRequest('GET', '/groups/..%2Fpeople').flush({});
  });

  it('keeps the contract’s fields only when asking for a preview, so no name or description can reach the calculator', () => {
    const greedy = { ...splitRequest, description: 'Secret dinner', splits: splitRequest.splits.map((s) => ({ ...s, name: 'Ben Kowalski' })) };

    backend.split(greedy as GuestSplitRequest).subscribe();

    const req = expectRequest('POST', '/guest/split');
    expect(req.request.body).toEqual(splitRequest);
    expect(JSON.stringify(req.request.body)).not.toMatch(/Secret|Kowalski/);
    req.flush({ owed: [] });
  });

  it('hands the contract error body to the screen, message included', () => {
    let failure: unknown;
    backend.updateGroup(GOA, groupUpdate).subscribe({ error: (e) => (failure = e) });

    expectRequest('PUT', `/groups/${GOA}`).flush(
      { status: 409, error: 'Conflict', message: 'This was changed after you read it. Reload and try again.', timestamp: '2026-12-25T13:44:21.482Z', path: `/api/v1/expenses/groups/${GOA}` },
      { status: 409, statusText: 'Conflict' },
    );

    expect((failure as HttpErrorResponse).status).toBe(409);
    expect(errorMessage(failure)).toBe('This was changed after you read it. Reload and try again.');
  });
});
