import { HttpErrorResponse } from '@angular/common/http';
import { UserDto } from './models';

export const EMAIL_RE = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/;

export const CURRENCIES = ['USD', 'EUR', 'GBP', 'INR', 'AUD', 'CAD', 'SGD', 'AED', 'JPY'];

export function displayName(u: UserDto): string {
  return u.displayName?.trim() || u.email.split('@')[0];
}

export function initials(u: UserDto): string {
  const parts = displayName(u).split(/[\s._-]+/).filter(Boolean);
  const letters = parts.length > 1 ? parts[0][0] + parts[1][0] : displayName(u).slice(0, 2);
  return letters.toUpperCase();
}

/** Stable hue per person so the same colleague has the same avatar colour everywhere. */
export function hueOf(key: string): number {
  let h = 7;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return h % 360;
}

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
    return `The server couldn’t complete that request (error ${e.status}).`;
  }
  return 'Something went wrong. Try again.';
}

export function currencyDigits(code: string): number {
  try {
    return new Intl.NumberFormat('en', { style: 'currency', currency: code }).resolvedOptions().maximumFractionDigits ?? 2;
  } catch {
    return 2;
  }
}

/** "You" for the signed-in person, otherwise their name. For sentences like "You paid" / "Aarav paid". */
export function who(u: UserDto, me: UserDto | null): string {
  return me && u.id === me.id ? 'You' : displayName(u);
}

/** Formats a yyyy-MM-dd string without letting the browser's time zone shift the day. */
export function shortDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  const sameYear = y === new Date().getFullYear();
  return new Intl.DateTimeFormat(undefined, sameYear ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' }).format(date);
}
