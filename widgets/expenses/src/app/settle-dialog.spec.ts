import { HttpErrorResponse } from '@angular/common/http';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { Api } from './api';
import { button, settle, textOf, type } from './dom-testing';
import { SettlementInput } from './models';
import { SettleDialog } from './settle-dialog';

const members = [
  { personId: 'asha', name: 'Asha' },
  { personId: 'ben', name: 'Ben' },
];

function setup(opts: { currency?: string; amountMinor?: number; over?: Record<string, unknown> } = {}) {
  const api = { createSettlement: vi.fn((_groupId: string, _body: SettlementInput) => of({ id: 's1' })), ...opts.over };
  TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection(), { provide: Api, useValue: api }] });
  const fixture = TestBed.createComponent(SettleDialog);
  fixture.componentRef.setInput('groupId', 'goa');
  fixture.componentRef.setInput('currency', opts.currency ?? 'INR');
  fixture.componentRef.setInput('transfer', { fromPersonId: 'ben', toPersonId: 'asha', amountMinor: opts.amountMinor ?? 524 });
  fixture.componentRef.setInput('members', members);
  const saved = vi.fn();
  fixture.componentInstance.saved.subscribe(saved);
  return { api, fixture, el: fixture.nativeElement as HTMLElement, saved };
}

const amount = (el: HTMLElement) => el.querySelector('input[inputmode="decimal"]') as HTMLInputElement;

describe('SettleDialog', () => {
  it('names who paid whom and fills in the amount the server suggested', async () => {
    const { fixture, el } = setup();
    await settle(fixture);

    expect(textOf(el.querySelector('.sw-settle-line'))).toMatch(/Ben.*paid.*Asha/);
    expect(amount(el).value).toBe('5.24');
  });

  it('only offers the days the server accepts', async () => {
    const { fixture, el } = setup();
    await settle(fixture);

    const date = el.querySelector('input[type=date]') as HTMLInputElement;
    expect(date.min).toBe('2000-01-01');
    expect(date.max).toBe('2100-12-31');
  });

  it('records the payment with the typed amount in minor units, and tells the group', async () => {
    const { api, fixture, el, saved } = setup();
    await settle(fixture);

    type(amount(el), '4.5');
    button(el, 'Record payment').click();
    await settle(fixture);

    expect(api.createSettlement).toHaveBeenCalledWith('goa', {
      fromPersonId: 'ben',
      toPersonId: 'asha',
      amountMinor: 450,
      date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    });
    expect(saved).toHaveBeenCalledOnce();
  });

  it('keeps every decimal of a currency that has three, and none of one that has none', async () => {
    const dinar = setup({ currency: 'BHD', amountMinor: 1234 });
    await settle(dinar.fixture);
    expect(amount(dinar.el).value).toBe('1.234');
    button(dinar.el, 'Record payment').click();
    expect(dinar.api.createSettlement.mock.calls[0][1].amountMinor).toBe(1234);
    TestBed.resetTestingModule();

    const yen = setup({ currency: 'JPY', amountMinor: 500 });
    await settle(yen.fixture);
    expect(amount(yen.el).value).toBe('500');
    type(amount(yen.el), '12.5');
    button(yen.el, 'Record payment').click();
    await settle(yen.fixture);
    expect(textOf(yen.el)).toContain('JPY amounts have no decimals.');
    expect(yen.api.createSettlement).not.toHaveBeenCalled();
  });

  it('refuses an amount that is empty, zero or not a plain decimal, and says why', async () => {
    const { api, fixture, el } = setup();
    await settle(fixture);
    const rejects = async (text: string, message: string): Promise<void> => {
      type(amount(el), text);
      button(el, 'Record payment').click();
      await settle(fixture);
      expect(textOf(el), text).toContain(message);
    };

    await rejects('', 'Enter an amount greater than zero.');
    await rejects('0', 'Enter an amount greater than zero.');
    await rejects('0.00', 'Enter an amount greater than zero.');
    await rejects('1.234', 'INR amounts have at most 2 decimals.');
    await rejects('1e3', 'Use digits and a decimal point only, like 12.50.');
    await rejects('-5', 'Use digits and a decimal point only, like 12.50.');
    expect(api.createSettlement).not.toHaveBeenCalled();
  });

  it('stays open and says what the server said when it cannot record the payment', async () => {
    const createSettlement = vi.fn(() => throwError(() => new HttpErrorResponse({ status: 409, error: { message: 'A guest can record up to 75 payments.' } })));
    const { fixture, el, saved } = setup({ over: { createSettlement } });
    await settle(fixture);

    button(el, 'Record payment').click();
    await settle(fixture);

    expect(textOf(el)).toContain('A guest can record up to 75 payments.');
    expect(saved).not.toHaveBeenCalled();
    expect(button(el, 'Record payment').disabled).toBe(false);
  });
});
