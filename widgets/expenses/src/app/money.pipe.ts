import { Pipe, PipeTransform } from '@angular/core';
import { formatMinor } from './money';

const formatters = new Map<string, Intl.NumberFormat>();

function formatter(currency: string): Intl.NumberFormat {
  let f = formatters.get(currency);
  if (!f) {
    try {
      f = new Intl.NumberFormat(undefined, { style: 'currency', currency });
    } catch {
      f = new Intl.NumberFormat(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }
    formatters.set(currency, f);
  }
  return f;
}

/**
 * {{ 1250 | money: 'USD' }} renders $12.50 in the user's locale: the amount is in minor units. Always shows magnitude;
 * callers add words like "owes".
 */
@Pipe({ name: 'money' })
export class MoneyPipe implements PipeTransform {
  transform(minor: number | null | undefined, currency: string): string {
    // Only laid out for display: the decimal text is handed to Intl as it is, and nothing is calculated here.
    return formatter(currency).format(Number(formatMinor(Math.abs(minor ?? 0), currency)));
  }
}
