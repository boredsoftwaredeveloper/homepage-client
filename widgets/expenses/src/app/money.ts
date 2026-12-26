/**
 * Money is whole minor units (cents, paise) everywhere in the widget. Text a person types is turned into those integers
 * here, with string logic and no floating point, so what they typed is exactly what is sent. How an amount is divided
 * is never worked out in the browser: the server does that.
 */

/** The most one amount can be, in minor units (the contract's cap). */
export const MAX_AMOUNT_MINOR = 100_000_000_000;
/** The most shares one person can hold in a SHARES split. */
export const MAX_SHARES = 1_000_000;
/** PERCENT values are basis points and add up to this (100%). */
export const BASIS_POINTS_TOTAL = 10_000;

const digitsByCurrency = new Map<string, number>();

/** How many decimals the currency has: 2 for USD, 0 for JPY, 3 for BHD. */
export function currencyDigits(code: string): number {
  let digits = digitsByCurrency.get(code);
  if (digits === undefined) {
    try {
      digits = new Intl.NumberFormat('en', { style: 'currency', currency: code }).resolvedOptions().maximumFractionDigits ?? 2;
    } catch {
      digits = 2;
    }
    digitsByCurrency.set(code, digits);
  }
  return digits;
}

// Digits with at most one decimal point. No sign, no exponent, no separators.
const DECIMAL_RE = /^(\d*)(?:\.(\d*))?$/;

/**
 * "12.50" in USD is 1250. Returns null for anything that is not a plain decimal (a sign, an exponent, a comma, a stray
 * character), for more decimals than the currency has (1.234 in USD) and for more than the most one amount can be.
 */
export function parseMinor(text: string, code: string): number | null {
  const digits = currencyDigits(code);
  const match = DECIMAL_RE.exec(text.trim());
  if (!match) return null;
  const whole = match[1];
  const fraction = match[2] ?? '';
  if ((!whole && !fraction) || fraction.length > digits) return null;
  const minor = (whole + fraction.padEnd(digits, '0')).replace(/^0+(?=\d)/, '');
  // Twelve digits are the cap's own length: anything longer is too large, and the rest is exact in a double.
  if (minor.length > String(MAX_AMOUNT_MINOR).length) return null;
  const value = Number(minor);
  return value <= MAX_AMOUNT_MINOR ? value : null;
}

/** 1250 in USD is "12.50": a plain decimal to show in an input, the inverse of parseMinor. */
export function formatMinor(minor: number, code: string): string {
  const digits = currencyDigits(code);
  const sign = minor < 0 ? '-' : '';
  const padded = String(Math.abs(minor)).padStart(digits + 1, '0');
  return digits === 0 ? sign + padded : `${sign}${padded.slice(0, -digits)}.${padded.slice(-digits)}`;
}

/** Why `text` is not an amount in this currency, in words for the person typing it; null when it is one. */
export function amountProblem(text: string, code: string): string | null {
  if (parseMinor(text, code) !== null) return null;
  const digits = currencyDigits(code);
  const match = DECIMAL_RE.exec(text.trim());
  if (!match || !(match[1] || match[2])) return `Use digits and a decimal point only, like ${formatMinor(1250, code)}.`;
  if ((match[2] ?? '').length > digits) return digits === 0 ? `${code} amounts have no decimals.` : `${code} amounts have at most ${digits} decimals.`;
  return 'That amount is too large.';
}

const PERCENT_RE = /^(\d*)(?:\.(\d{0,2}))?$/;

/** "33.33" is 3333 basis points. Null when there are more than two decimals or the value is above 100. */
export function parseBasisPoints(text: string): number | null {
  const match = PERCENT_RE.exec(text.trim());
  if (!match || (!match[1] && !match[2])) return null;
  const value = Number(`${match[1] || '0'}${(match[2] ?? '').padEnd(2, '0')}`);
  return value <= BASIS_POINTS_TOTAL ? value : null;
}

/** 3333 is "33.33" and 10000 is "100": the inverse of parseBasisPoints, without trailing zeros. */
export function formatBasisPoints(basisPoints: number): string {
  const padded = String(basisPoints).padStart(3, '0');
  const fraction = padded.slice(-2).replace(/0+$/, '');
  return fraction ? `${padded.slice(0, -2)}.${fraction}` : padded.slice(0, -2);
}

/** A whole number of shares, 0 to MAX_SHARES. */
export function parseShares(text: string): number | null {
  const trimmed = text.trim();
  if (!/^\d{1,7}$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return value <= MAX_SHARES ? value : null;
}
