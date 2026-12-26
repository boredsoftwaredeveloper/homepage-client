import { HttpErrorResponse } from '@angular/common/http';
import { Me, PersonRef } from './models';

export const EMAIL_RE = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/;

export const CURRENCIES = ['USD', 'EUR', 'GBP', 'INR', 'AUD', 'CAD', 'SGD', 'AED', 'JPY'];

export function displayName(p: { name: string }): string {
  return p.name.trim();
}

export function initials(p: { name: string }): string {
  const parts = displayName(p).split(/[\s._-]+/).filter(Boolean);
  const letters = parts.length > 1 ? parts[0][0] + parts[1][0] : displayName(p).slice(0, 2);
  return letters.toUpperCase();
}

/** Stable hue per person so the same colleague has the same avatar colour everywhere. */
export function hueOf(key: string): number {
  let h = 7;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return h % 360;
}

/** The days the server accepts for an expense or a payment (the contract's date window). */
export const DATE_WINDOW = { min: '2000-01-01', max: '2100-12-31' } as const;

export function todayIso(): string {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

/** Turns an HTTP failure into something a person can act on. */
export function errorMessage(e: unknown): string {
  if (e instanceof HttpErrorResponse) {
    if (e.status === 0) return 'Can’t reach the server. Check your connection and try again.';
    if (e.status === 401) return 'Your session has expired. Sign in again to continue.';
    const message = e.error?.message;
    if (typeof message === 'string' && message) return message;
    if (e.status === 429) return 'Too many requests. Wait a moment, then try again.';
    return `The server couldn’t complete that request (error ${e.status}).`;
  }
  return 'Something went wrong. Try again.';
}

/** "You" for the signed-in person, otherwise their name. For sentences like "You paid" / "Aarav paid". */
export function who(p: PersonRef, me: Me | null): string {
  return me && p.personId === me.selfPersonId ? 'You' : displayName(p);
}

/** The member with this id, for a screen that has only ids. */
export function personOf(members: PersonRef[], personId: string): PersonRef {
  return members.find((m) => m.personId === personId) ?? { personId, name: 'Someone' };
}

/** Formats a yyyy-MM-dd string without letting the browser's time zone shift the day. */
export function shortDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  const sameYear = y === new Date().getFullYear();
  return new Intl.DateTimeFormat(undefined, sameYear ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' }).format(date);
}
