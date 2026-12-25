import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { Activity, currencySymbol } from './activity';
import { Api } from './api';
import { Activity as ActivityItem, UserDto } from './models';

const person = (id: number, name: string): UserDto => ({ id, email: `${name.toLowerCase()}@example.com`, displayName: name, registered: true });

function payment(currency: string): ActivityItem {
  return {
    type: 'PAYMENT',
    id: 1,
    groupId: 10,
    groupName: 'Goa trip',
    currency,
    description: null,
    amount: 12.5,
    actor: person(2, 'Bob'),
    paidBy: person(2, 'Bob'),
    to: person(1, 'Alice'),
    date: '2026-12-21',
    createdAt: '2026-12-21T10:00:00Z',
    myPosition: 12.5,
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
      providers: [provideZonelessChangeDetection(), { provide: Api, useValue: { activity: () => of([item]) } }],
    });
    const fixture = TestBed.createComponent(Activity);
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  it("shows the group's currency symbol on a payment, not a fixed rupee sign", () => {
    expect(render(payment('USD')).querySelector('.sw-tile')!.textContent!.trim()).toBe('$');
  });
});
