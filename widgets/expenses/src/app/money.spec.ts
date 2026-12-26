import { describe, expect, it } from 'vitest';
import {
  BASIS_POINTS_TOTAL,
  MAX_AMOUNT_MINOR,
  amountProblem,
  currencyDigits,
  formatBasisPoints,
  formatMinor,
  parseBasisPoints,
  parseMinor,
  parseShares,
} from './money';

describe('currencyDigits', () => {
  it('knows how many decimals a currency has', () => {
    expect(currencyDigits('USD')).toBe(2);
    expect(currencyDigits('INR')).toBe(2);
    expect(currencyDigits('JPY')).toBe(0);
    expect(currencyDigits('BHD')).toBe(3);
  });

  it('falls back to two for a code it does not know or a malformed one', () => {
    expect(currencyDigits('ZZZ')).toBe(2);
    expect(currencyDigits('not a code')).toBe(2);
  });
});

describe('parseMinor', () => {
  it('reads what a person types as whole minor units', () => {
    expect(parseMinor('12.50', 'USD')).toBe(1250);
    expect(parseMinor('12.5', 'USD')).toBe(1250);
    expect(parseMinor('12', 'INR')).toBe(1200);
    expect(parseMinor('0.05', 'INR')).toBe(5);
    expect(parseMinor('.5', 'USD')).toBe(50);
    expect(parseMinor('  100.10 ', 'USD')).toBe(10010);
    expect(parseMinor('007.20', 'USD')).toBe(720);
    expect(parseMinor('0', 'USD')).toBe(0);
  });

  it('does not lose a cent to floating point', () => {
    expect(parseMinor('0.07', 'USD')).toBe(7);
    expect(parseMinor('1.15', 'USD')).toBe(115);
    expect(parseMinor('8.2', 'USD')).toBe(820);
    expect(parseMinor('4.35', 'USD')).toBe(435);
  });

  it('keeps a currency with no decimals whole', () => {
    expect(parseMinor('500', 'JPY')).toBe(500);
    expect(parseMinor('5.5', 'JPY')).toBeNull();
  });

  it('allows three decimals in a currency that has three', () => {
    expect(parseMinor('1.234', 'BHD')).toBe(1234);
    expect(parseMinor('1.5', 'BHD')).toBe(1500);
    expect(parseMinor('1.2345', 'BHD')).toBeNull();
  });

  it('rejects more decimals than the currency has', () => {
    expect(parseMinor('1.234', 'USD')).toBeNull();
    expect(parseMinor('0.001', 'INR')).toBeNull();
  });

  it('rejects anything that is not a plain decimal', () => {
    for (const text of ['1e3', '-5', '+5', '1,5', '1 000', '12.5.1', 'abc', '$5', '', ' ', '.', '١٢']) {
      expect(parseMinor(text, 'USD'), JSON.stringify(text)).toBeNull();
    }
  });

  it('accepts the most one amount can be and nothing above it', () => {
    expect(MAX_AMOUNT_MINOR).toBe(100_000_000_000);
    expect(parseMinor('1000000000.00', 'USD')).toBe(MAX_AMOUNT_MINOR);
    expect(parseMinor('1000000000.01', 'USD')).toBeNull();
    expect(parseMinor('100000000000', 'JPY')).toBe(MAX_AMOUNT_MINOR);
    expect(parseMinor('100000000001', 'JPY')).toBeNull();
    expect(parseMinor('99999999999999999999999', 'JPY')).toBeNull();
    expect(parseMinor('9007199254740.99', 'USD')).toBeNull();
  });
});

describe('formatMinor', () => {
  it('writes minor units as a plain decimal', () => {
    expect(formatMinor(1250, 'USD')).toBe('12.50');
    expect(formatMinor(5, 'USD')).toBe('0.05');
    expect(formatMinor(0, 'USD')).toBe('0.00');
    expect(formatMinor(500, 'JPY')).toBe('500');
    expect(formatMinor(1234, 'BHD')).toBe('1.234');
    expect(formatMinor(MAX_AMOUNT_MINOR, 'USD')).toBe('1000000000.00');
  });

  it('is the inverse of parseMinor', () => {
    for (const [minor, code] of [[1, 'USD'], [10001, 'INR'], [999, 'JPY'], [1001, 'BHD'], [MAX_AMOUNT_MINOR, 'USD']] as const) {
      expect(parseMinor(formatMinor(minor, code), code)).toBe(minor);
    }
  });
});

describe('amountProblem', () => {
  it('is null for an amount, and says what is wrong with anything else', () => {
    expect(amountProblem('12.50', 'USD')).toBeNull();
    expect(amountProblem('1e3', 'USD')).toBe('Use digits and a decimal point only, like 12.50.');
    expect(amountProblem('1,5', 'INR')).toBe('Use digits and a decimal point only, like 12.50.');
    expect(amountProblem('abc', 'JPY')).toBe('Use digits and a decimal point only, like 1250.');
    expect(amountProblem('1.234', 'USD')).toBe('USD amounts have at most 2 decimals.');
    expect(amountProblem('1.5', 'JPY')).toBe('JPY amounts have no decimals.');
    expect(amountProblem('1.2345', 'BHD')).toBe('BHD amounts have at most 3 decimals.');
    expect(amountProblem('1000000000.01', 'USD')).toBe('That amount is too large.');
  });
});

describe('basis points', () => {
  it('reads a percentage with up to two decimals', () => {
    expect(parseBasisPoints('33.33')).toBe(3333);
    expect(parseBasisPoints('100')).toBe(BASIS_POINTS_TOTAL);
    expect(parseBasisPoints('100.00')).toBe(BASIS_POINTS_TOTAL);
    expect(parseBasisPoints('12.5')).toBe(1250);
    expect(parseBasisPoints('.5')).toBe(50);
    expect(parseBasisPoints('0')).toBe(0);
  });

  it('rejects a third decimal, more than 100 and anything that is not a plain decimal', () => {
    for (const text of ['0.005', '33.333', '100.01', '101', '-1', '1e2', '1,5', '', '.']) {
      expect(parseBasisPoints(text), JSON.stringify(text)).toBeNull();
    }
  });

  it('writes basis points back without trailing zeros', () => {
    expect(formatBasisPoints(3333)).toBe('33.33');
    expect(formatBasisPoints(10000)).toBe('100');
    expect(formatBasisPoints(5000)).toBe('50');
    expect(formatBasisPoints(1250)).toBe('12.5');
    expect(formatBasisPoints(5)).toBe('0.05');
    expect(formatBasisPoints(0)).toBe('0');
  });
});

describe('parseShares', () => {
  it('reads a whole number of shares up to a million', () => {
    expect(parseShares('4')).toBe(4);
    expect(parseShares('0')).toBe(0);
    expect(parseShares(' 1000000 ')).toBe(1_000_000);
  });

  it('rejects decimals, signs, blanks and more than a million', () => {
    for (const text of ['1.5', '-1', '+1', '', '1000001', '12345678', '1e3']) {
      expect(parseShares(text), JSON.stringify(text)).toBeNull();
    }
  });
});
