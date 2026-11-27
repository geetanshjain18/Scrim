// Pure checksum utilities: Luhn, Verhoeff and Card Network validation

const D_TABLE: readonly (readonly number[])[] = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
  [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
  [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
  [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
  [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
  [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
  [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
  [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
  [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
];

const P_TABLE: readonly (readonly number[])[] = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
  [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
  [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
  [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
  [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
  [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
  [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
];

const INV_TABLE: readonly number[] = [0, 4, 3, 2, 1, 5, 6, 7, 8, 9];

/**
 * Validates a number string using the Luhn algorithm (mod 10).
 */
export function luhn(numStr: string): boolean {
  const digits = numStr.replace(/\D/g, '');
  if (digits.length < 2) return false;

  let sum = 0;
  let shouldDouble = false;

  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48;
    if (d < 0 || d > 9) return false;

    if (shouldDouble) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    shouldDouble = !shouldDouble;
  }

  return sum % 10 === 0;
}

/**
 * Computes the Verhoeff check digit for a string of decimal digits.
 */
export function verhoeffDigit(body: string): number {
  const digits = body.replace(/\D/g, '');
  let c = 0;

  for (let i = 0; i < digits.length; i++) {
    const digit = digits.charCodeAt(digits.length - 1 - i) - 48;
    if (digit < 0 || digit > 9) return -1;
    // Position offset: in the final number with check digit, body digits start at position 1
    c = D_TABLE[c][P_TABLE[(i + 1) % 8][digit]];
  }

  return INV_TABLE[c];
}

/**
 * Validates a full number string using the Verhoeff algorithm.
 */
export function verhoeff(numStr: string): boolean {
  const digits = numStr.replace(/\D/g, '');
  if (digits.length < 2) return false;

  let c = 0;
  for (let i = 0; i < digits.length; i++) {
    const digit = digits.charCodeAt(digits.length - 1 - i) - 48;
    if (digit < 0 || digit > 9) return false;
    c = D_TABLE[c][P_TABLE[i % 8][digit]];
  }

  return c === 0;
}

/**
 * Identifies the card network issuer based on prefix and length.
 * Returns null if no known issuer matches or length is invalid.
 */
export function cardNetwork(digits: string): string | null {
  const clean = digits.replace(/\D/g, '');
  const len = clean.length;

  // Visa: prefix 4, length 13, 16, or 19
  if (clean.startsWith('4') && (len === 13 || len === 16 || len === 19)) {
    return 'Visa';
  }

  // Mastercard: 16 digits, prefix 51-55 or 2221-2720
  if (len === 16) {
    const two = parseInt(clean.slice(0, 2), 10);
    const four = parseInt(clean.slice(0, 4), 10);
    if ((two >= 51 && two <= 55) || (four >= 2221 && four <= 2720)) {
      return 'Mastercard';
    }
  }

  // American Express (Amex): 15 digits, prefix 34 or 37
  if (len === 15 && (clean.startsWith('34') || clean.startsWith('37'))) {
    return 'Amex';
  }

  // Diners Club: 14 digits, prefix 36, 38, or 300-305
  if (len === 14) {
    const two = clean.slice(0, 2);
    const three = parseInt(clean.slice(0, 3), 10);
    if (two === '36' || two === '38' || (three >= 300 && three <= 305)) {
      return 'Diners';
    }
  }

  // Discover: 16 digits, prefix 6011, 65, or 644-649
  if (len === 16) {
    const four = clean.slice(0, 4);
    const two = clean.slice(0, 2);
    const three = parseInt(clean.slice(0, 3), 10);
    if (four === '6011' || two === '65' || (three >= 644 && three <= 649)) {
      return 'Discover';
    }
  }

  // JCB: 16 digits, prefix 3528-3589
  if (len === 16) {
    const four = parseInt(clean.slice(0, 4), 10);
    if (four >= 3528 && four <= 3589) {
      return 'JCB';
    }
  }

  // RuPay: 16 digits, prefix 60, 81, 82, 508, 353, 356 (note: 6011 matched Discover earlier)
  if (len === 16) {
    const two = clean.slice(0, 2);
    const three = clean.slice(0, 3);
    if (
      two === '60' ||
      two === '81' ||
      two === '82' ||
      three === '508' ||
      three === '353' ||
      three === '356'
    ) {
      return 'RuPay';
    }
  }

  return null;
}
