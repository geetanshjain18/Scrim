import { describe, it, expect } from 'vitest';
import { analyze } from '../src/engine/detect';
import { sanitize, buildSegments } from '../src/engine/redact';

describe('Redaction and Segments', () => {
  const sampleInput =
    'a riya.kapoor@northwind.example b +91 98200 41736 c 203.0.113.42 d AFZPK7190K e 4812 0375 5910 f 4111 1111 1111 1111';

  it('produces exact Full mask string', () => {
    const analysis = analyze(sampleInput);
    const result = sanitize(analysis, 'full');
    expect(result).toBe('a [REDACTED] b [REDACTED] c [REDACTED] d [REDACTED] e [REDACTED] f [REDACTED]');
  });

  it('produces exact Partial mask string', () => {
    const analysis = analyze(sampleInput);
    const result = sanitize(analysis, 'partial');
    expect(result).toBe(
      'a r*****@northwind.example b +91 XXXXX X1736 c 203.0.x.x d XXXXXX190K e XXXX XXXX 5910 f XXXX XXXX XXXX 1111',
    );
  });

  it('produces exact Pseudonym string', () => {
    const analysis = analyze(sampleInput);
    const result = sanitize(analysis, 'pseudonym');
    expect(result).toBe(
      'a EMAIL_01 b PHONE_01 c IP_01 d PAN_01 e AADHAAR_01 f CARD_01',
    );
  });

  it('widens padding to 3 digits when more than 99 distinct entities exist', () => {
    const emails: string[] = [];
    for (let i = 1; i <= 120; i++) {
      emails.push(`user${i}@domain.example`);
    }
    const text = emails.join(' ');
    const analysis = analyze(text);
    const result = sanitize(analysis, 'pseudonym');
    expect(result).toContain('EMAIL_001');
    expect(result).toContain('EMAIL_120');
  });

  it('guarantees segments invariant: joining source segments yields input exactly', () => {
    const analysis = analyze(sampleInput);
    const segments = buildSegments(analysis, 'pseudonym');

    let reconstructedSource = '';
    for (const seg of segments) {
      if (seg.type === 'text') {
        reconstructedSource += seg.text;
      } else if (seg.type === 'match') {
        reconstructedSource += seg.match.raw;
      } else if (seg.type === 'kept') {
        reconstructedSource += seg.candidate.raw;
      }
    }

    expect(reconstructedSource).toBe(sampleInput);
  });

  it('guarantees segments invariant: joining output segments equals sanitize() in every mode', () => {
    const analysis = analyze(sampleInput);
    const modes = ['full', 'partial', 'pseudonym'] as const;

    for (const mode of modes) {
      const sanitized = sanitize(analysis, mode);
      const segments = buildSegments(analysis, mode);

      let joinedOutput = '';
      for (const seg of segments) {
        if (seg.type === 'text') {
          joinedOutput += seg.text;
        } else if (seg.type === 'match') {
          joinedOutput += seg.replacement;
        } else if (seg.type === 'kept') {
          joinedOutput += seg.candidate.raw;
        }
      }

      expect(joinedOutput).toBe(sanitized);
    }
  });
});
