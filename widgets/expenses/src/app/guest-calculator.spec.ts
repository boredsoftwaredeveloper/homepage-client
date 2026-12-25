import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ASHA, BEN, CHEN, EMPTY_COMPUTE_REQUEST, EMPTY_COMPUTE_RESPONSE, GOA, GOA_COMPUTE_REQUEST, GOA_COMPUTE_RESPONSE, GOA_EXPENSES } from './contract-examples';
import { GuestSplitRequest } from './contract';
import { CANT_CALCULATE, GuestCalculator, computeRequest } from './guest-calculator';
import { GuestState } from './guest-ledger';
import { HostContext } from './host-context';
import { errorMessage } from './util';

const API = 'https://api.example.com/api/v1/expenses';
const SPLIT = `${API}/guest/split`;
const COMPUTE = `${API}/guest/compute`;

/** The Goa trip as the ledger stores it: with the names, emails and descriptions the calculators must never see. */
function goaState(version = 7): GuestState {
  const owed = GOA_COMPUTE_REQUEST.groups[0].expenses;
  const described = ['Dinner at the beach shack', 'Taxi to the airport', 'Hotel', 'Scooter rental'];
  return {
    version,
    selfRef: ASHA,
    defaultCurrency: 'INR',
    people: [
      { ref: ASHA, name: 'Asha Verma', seq: 0 },
      { ref: BEN, name: 'Ben Kowalski', email: 'ben.kowalski@secret.example', seq: 1 },
      { ref: CHEN, name: 'Chen Wei', email: 'chen.wei@secret.example', seq: 2 },
    ],
    groups: [{ ref: GOA, name: 'Goa trip (secret)', currency: 'INR', memberRefs: [ASHA, BEN, CHEN], version: 0, seq: 3 }],
    expenses: owed.map((e, i) => ({
      ref: `exp-${i}`,
      groupRef: GOA,
      description: described[i],
      amountMinor: e.amountMinor,
      paidByRef: e.paidByRef,
      splitType: GOA_EXPENSES[i].input.splitType,
      date: GOA_EXPENSES[i].input.date,
      version: 0,
      seq: 4 + i,
      createdAt: '2026-12-25T10:00:00.000Z',
      splits: e.splits.map((s, k) => ({ ref: s.ref, value: GOA_EXPENSES[i].input.splits[k].value, owedMinor: s.owedMinor })),
    })),
    settlements: [{ ref: 'pay-1', groupRef: GOA, fromRef: CHEN, toRef: ASHA, amountMinor: 4381, date: '2026-12-25', seq: 8, createdAt: '2026-12-25T10:05:00.000Z' }],
  };
}

describe('GuestCalculator', () => {
  let calculator: GuestCalculator;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection(), provideHttpClient(), provideHttpClientTesting()] });
    TestBed.inject(HostContext).apiBaseUrl.set(API);
    calculator = TestBed.inject(GuestCalculator);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  describe('split', () => {
    for (const { input, splitRequest, splitResponse } of GOA_EXPENSES) {
      it(`asks for a ${input.splitType} expense with the contract's example body and passes the answer on`, () => {
        let answer: unknown;
        calculator.split(splitRequest).subscribe((r) => (answer = r));

        const req = http.expectOne(SPLIT);
        expect(req.request.method).toBe('POST');
        expect(req.request.body).toEqual(splitRequest);
        req.flush(splitResponse);

        expect(answer).toEqual(splitResponse);
      });
    }

    it('answers the same expense once: the preview and Save share one call', () => {
      const { splitRequest, splitResponse } = GOA_EXPENSES[0];
      const answers: unknown[] = [];

      calculator.split(splitRequest).subscribe((r) => answers.push(r));
      calculator.split({ ...splitRequest }).subscribe((r) => answers.push(r)); // while the first is in flight
      http.expectOne(SPLIT).flush(splitResponse);
      calculator.split(splitRequest).subscribe((r) => answers.push(r)); // once it is answered

      expect(answers).toEqual([splitResponse, splitResponse, splitResponse]);
      http.expectNone(SPLIT);
    });

    it('asks again when anything about the expense differs', () => {
      const { splitRequest, splitResponse } = GOA_EXPENSES[0];

      calculator.split(splitRequest).subscribe();
      calculator.split({ ...splitRequest, amountMinor: 10002 }).subscribe();

      const bodies = http.match(SPLIT);
      expect(bodies.map((r) => r.request.body.amountMinor)).toEqual([10001, 10002]);
      bodies.forEach((r) => r.flush(splitResponse));
    });

    it('sends only the contract’s fields, whatever object it is handed', () => {
      const { splitRequest } = GOA_EXPENSES[0];
      const greedy = { ...splitRequest, description: 'Secret dinner', splits: splitRequest.splits.map((s) => ({ ...s, name: 'Ben Kowalski', email: 'ben@secret.example' })) };

      calculator.split(greedy as GuestSplitRequest).subscribe();

      const req = http.expectOne(SPLIT);
      expect(req.request.body).toEqual(splitRequest);
      expect(JSON.stringify(req.request.body)).not.toMatch(/Secret|Ben Kowalski|secret\.example/);
      req.flush({ owed: [] });
    });
  });

  describe('compute', () => {
    it('sends the ledger as the contract’s example, answers, and sends nothing else for the same version', () => {
      const state = goaState();
      const answers: unknown[] = [];

      calculator.compute(state).subscribe((r) => answers.push(r));
      calculator.compute(state).subscribe((r) => answers.push(r)); // a second screen, while the first is in flight
      const req = http.expectOne(COMPUTE);
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual(GOA_COMPUTE_REQUEST);
      req.flush(GOA_COMPUTE_RESPONSE);
      calculator.compute(state).subscribe((r) => answers.push(r)); // a third, afterwards

      expect(answers).toEqual([GOA_COMPUTE_RESPONSE, GOA_COMPUTE_RESPONSE, GOA_COMPUTE_RESPONSE]);
      http.expectNone(COMPUTE);
    });

    it('asks again once the ledger has changed', () => {
      calculator.compute(goaState(7)).subscribe();
      http.expectOne(COMPUTE).flush(GOA_COMPUTE_RESPONSE);

      calculator.compute(goaState(8)).subscribe();

      http.expectOne(COMPUTE).flush(GOA_COMPUTE_RESPONSE);
    });

    it('does not keep a failure: the next ask tries again', () => {
      const state = goaState();
      let failed = false;

      calculator.compute(state).subscribe({ error: () => (failed = true) });
      http.expectOne(COMPUTE).flush({}, { status: 503, statusText: 'Service Unavailable' });
      calculator.compute(state).subscribe();

      expect(failed).toBe(true);
      http.expectOne(COMPUTE).flush(GOA_COMPUTE_RESPONSE);
    });
  });

  describe('what the calculators are told', () => {
    it('is only refs, currencies and integers: never a name, an email or a description', () => {
      const state = goaState();

      calculator.compute(state).subscribe();
      const body = http.expectOne(COMPUTE).request.body;
      calculator.split(GOA_EXPENSES[0].splitRequest).subscribe();
      const splitBody = http.expectOne(SPLIT).request.body;

      const json = JSON.stringify([body, splitBody]);
      for (const secret of ['Asha Verma', 'Ben Kowalski', 'Chen Wei', 'secret.example', 'Goa trip', 'Dinner', 'Taxi', 'Hotel', 'Scooter']) {
        expect(json, secret).not.toContain(secret);
      }

      // Every text in the bodies is one of the ledger's refs, a currency or a split type.
      const allowed = new Set([ASHA, BEN, CHEN, GOA, 'INR', 'EQUAL']);
      const texts: string[] = [];
      const walk = (v: unknown): void => {
        if (typeof v === 'string') texts.push(v);
        else if (Array.isArray(v)) v.forEach(walk);
        else if (v && typeof v === 'object') Object.values(v).forEach(walk);
      };
      walk([body, splitBody]);
      expect(texts.filter((t) => !allowed.has(t))).toEqual([]);
      // ...and the keys are the contract's, so nothing like `name` or `description` can ride along either.
      const keys = new Set<string>();
      const collect = (v: unknown): void => {
        if (Array.isArray(v)) v.forEach(collect);
        else if (v && typeof v === 'object') Object.entries(v).forEach(([k, x]) => (keys.add(k), collect(x)));
      };
      collect([body, splitBody]);
      expect([...keys].sort()).toEqual(
        ['amountMinor', 'currency', 'expenses', 'fromRef', 'groups', 'memberRefs', 'owedMinor', 'paidByRef', 'people', 'ref', 'selfRef', 'settlements', 'splitType', 'splits', 'toRef', 'value'].sort(),
      );
    });

    it('builds the contract’s example from the ledger, in the order the ledger holds things', () => {
      expect(computeRequest(goaState())).toEqual(GOA_COMPUTE_REQUEST);
    });
  });

  describe('warming up', () => {
    it('sends an empty ledger once, however often it is asked', () => {
      calculator.warm();
      calculator.warm();

      const req = http.expectOne(COMPUTE);
      expect(req.request.body).toEqual(EMPTY_COMPUTE_REQUEST);
      req.flush(EMPTY_COMPUTE_RESPONSE);
      calculator.warm();
      http.expectNone(COMPUTE);
    });

    it('does not complain when the service is not there yet', () => {
      calculator.warm();

      http.expectOne(COMPUTE).error(new ProgressEvent('error'));
    });
  });

  describe('when it cannot answer', () => {
    const failWith = (status: number, body: unknown = {}): HttpErrorResponse => {
      let failure: HttpErrorResponse | undefined;
      calculator.split(GOA_EXPENSES[0].splitRequest).subscribe({ error: (e) => (failure = e) });
      http.expectOne(SPLIT).flush(body, { status, statusText: 'x' });
      return failure as HttpErrorResponse;
    };

    it('says it cannot calculate right now when it is down or failing', () => {
      expect(errorMessage(failWith(503))).toBe(CANT_CALCULATE);
      expect(errorMessage(failWith(500, { message: 'internal detail' }))).toBe(CANT_CALCULATE);
    });

    it('says it cannot calculate right now when there is no network', () => {
      let failure: unknown;
      calculator.compute(goaState()).subscribe({ error: (e) => (failure = e) });

      http.expectOne(COMPUTE).error(new ProgressEvent('error'));

      expect(errorMessage(failure)).toBe(CANT_CALCULATE);
    });

    it('asks the guest to wait a moment when it is told to slow down', () => {
      const failure = failWith(429, { message: 'whatever the gateway says' });

      expect(failure.status).toBe(429);
      expect(errorMessage(failure)).toBe('Too many requests. Wait a moment, then try again.');
    });

    it('keeps its own words when it refuses the request itself', () => {
      const failure = failWith(400, { status: 400, error: 'Bad Request', message: 'The amounts add up to 11000 but the expense is 12000.' });

      expect(errorMessage(failure)).toBe('The amounts add up to 11000 but the expense is 12000.');
    });
  });
});
