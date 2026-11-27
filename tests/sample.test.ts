import { describe, it, expect } from 'vitest';
import { SAMPLE_TEXT } from '../src/sample';
import { analyze } from '../src/engine/detect';
import { sanitize, buildAliasMap } from '../src/engine/redact';

describe('Sample Data Assertions (Section 9)', () => {
  it('detects expected counts and kept candidates in SAMPLE_TEXT', () => {
    const analysis = analyze(SAMPLE_TEXT);

    // Counts: email 4, phone 3, ip 5, pan 1, aadhaar 2, card 3 (18 total).
    expect(analysis.counts.email).toBe(4);
    expect(analysis.counts.phone).toBe(3);
    expect(analysis.counts.ip).toBe(5);
    expect(analysis.counts.pan).toBe(1);
    expect(analysis.counts.aadhaar).toBe(2);
    expect(analysis.counts.card).toBe(3);
    expect(analysis.matches.length).toBe(18);

    // Kept: 3
    // (card 5532 8841 0927 6613 fails Luhn,
    //  aadhaar-shaped 529104471862 fails Verhoeff,
    //  PAN-shaped HXRDQ4410M has invalid holder letter).
    expect(analysis.kept.length).toBe(3);

    const keptRaws = analysis.kept.map((k) => k.raw);
    expect(keptRaws).toContain('5532 8841 0927 6613');
    expect(keptRaws).toContain('529104471862');
    expect(keptRaws).toContain('HXRDQ4410M');

    // Pseudonym alias mapping checks:
    // Both riya.kapoor@northwind.example and riya.kapoor@Northwind.Example become EMAIL_01,
    // billing.ops becomes EMAIL_02,
    // and both Indian phone formats become PHONE_01.
    const aliasMap = buildAliasMap(analysis.matches);
    expect(aliasMap.get('EMAIL:riya.kapoor@northwind.example')).toBe('EMAIL_01');
    expect(aliasMap.get('EMAIL:billing.ops@northwind.example')).toBe('EMAIL_02');
    expect(aliasMap.get('PHONE:+919820041736')).toBe('PHONE_01');

    // Non-matched false positives:
    // Not matched: 1732612440, v2.10.4.1, 10:42:07, 256.14.2.9.
    const allMatchesAndKept = [...analysis.matches, ...analysis.kept].map((m) => m.raw);
    expect(allMatchesAndKept).not.toContain('1732612440');
    expect(allMatchesAndKept).not.toContain('v2.10.4.1');
    expect(allMatchesAndKept).not.toContain('10:42:07');
    expect(allMatchesAndKept).not.toContain('256.14.2.9');

    // Verify sanitization runs cleanly
    const full = sanitize(analysis, 'full');
    expect(full).toContain('[REDACTED]');
    expect(full).not.toContain('4111 1111 1111 1111');
  });
});
