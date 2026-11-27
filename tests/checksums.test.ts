import { describe, it, expect } from 'vitest';
import { luhn, verhoeff, verhoeffDigit, cardNetwork } from '../src/engine/checksums';

describe('Checksum utilities', () => {
  it('validates Luhn checksum correctly', () => {
    // Valid cards
    expect(luhn('4111111111111111')).toBe(true);
    expect(luhn('5555555555554444')).toBe(true);
    expect(luhn('378282246310005')).toBe(true);
    expect(luhn('4012888888881881')).toBe(true);

    // Invalid cards
    expect(luhn('4111111111111112')).toBe(false);
    expect(luhn('1234567890123456')).toBe(false);
  });

  it('computes and validates Verhoeff checksum correctly', () => {
    expect(verhoeffDigit('236')).toBe(3);
    expect(verhoeff('2363')).toBe(true);
    expect(verhoeff('2364')).toBe(false);

    // Valid Aadhaar numbers
    expect(verhoeff('481203755910')).toBe(true);
    expect(verhoeff('729403188661')).toBe(true);
    expect(verhoeff('360174529800')).toBe(true);

    // Invalid Aadhaar numbers
    expect(verhoeff('529104471862')).toBe(false);
  });

  it('identifies card network issuers and lengths', () => {
    expect(cardNetwork('0000000000000000')).toBeNull();
    expect(cardNetwork('2221000000000009')).toBe('Mastercard');
    expect(cardNetwork('4111111111111111')).toBe('Visa');
    expect(cardNetwork('378282246310005')).toBe('Amex');
  });
});
