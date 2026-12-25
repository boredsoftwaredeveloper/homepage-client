import { Observable, of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { Page } from './contract';
import { apiUrl, loadAll } from './ledger-backend';

/** Three pages of two numbers each: the cursor of page n is "c<n>", the last page has none. */
function pages(count: number): (before?: string) => Observable<Page<number>> {
  return vi.fn((before?: string) => {
    const n = before ? Number(before.slice(1)) : 1;
    return of({ items: [n * 10, n * 10 + 1], nextBefore: n < count ? `c${n + 1}` : null });
  });
}

describe('loadAll', () => {
  it('follows nextBefore to the last page and joins the items in order', () => {
    const fetchPage = pages(3);
    let all: number[] = [];

    loadAll(fetchPage).subscribe((v) => (all = v));

    expect(all).toEqual([10, 11, 20, 21, 30, 31]);
    expect(fetchPage).toHaveBeenNthCalledWith(1, undefined);
    expect(fetchPage).toHaveBeenNthCalledWith(2, 'c2');
    expect(fetchPage).toHaveBeenNthCalledWith(3, 'c3');
  });

  it('asks once when there is a single page', () => {
    const fetchPage = pages(1);

    loadAll(fetchPage).subscribe();

    expect(fetchPage).toHaveBeenCalledTimes(1);
  });

  it('stops at the page cap even when the server has more', () => {
    const fetchPage = pages(50);
    let all: number[] = [];

    loadAll(fetchPage, 4).subscribe((v) => (all = v));

    expect(fetchPage).toHaveBeenCalledTimes(4);
    expect(all).toHaveLength(8);
  });

  it('passes an error on', () => {
    let failure: unknown;

    loadAll(() => new Observable<Page<number>>((s) => s.error(new Error('down')))).subscribe({ error: (e) => (failure = e) });

    expect((failure as Error).message).toBe('down');
  });
});

describe('apiUrl', () => {
  it('joins the host-supplied base and a path with exactly one slash', () => {
    expect(apiUrl('https://api.example.com/api/v1/expenses', '/me')).toBe('https://api.example.com/api/v1/expenses/me');
    expect(apiUrl('https://api.example.com/api/v1/expenses///', '/me')).toBe('https://api.example.com/api/v1/expenses/me');
    expect(apiUrl('/api', '/guest/split')).toBe('/api/guest/split');
  });
});
