import { describe, it, expect } from 'vitest';
import {
  analyze,
  detectEmails,
  detectPhones,
  detectIPs,
  detectPAN,
  detectAadhaar,
  detectCards,
} from '../src/engine/detect';

describe('Detectors', () => {
  describe('Email', () => {
    it('trims trailing punctuation and ignores invalid emails', () => {
      const candidates = detectEmails(
        'Contact riya.kapoor@northwind.example, @riya and root@localhost.',
      );
      expect(candidates.length).toBe(1);
      expect(candidates[0].raw).toBe('riya.kapoor@northwind.example');
      expect(candidates[0].key).toBe('riya.kapoor@northwind.example');
    });

    it('does not swallow key=value or quote prefixes in logs', () => {
      for (const text of ['user=riya@x.example', "email='riya@x.example'", 'to:riya@x.example']) {
        const candidates = detectEmails(text);
        expect(candidates.map((c) => c.raw)).toEqual(['riya@x.example']);
      }
    });

    it('gives the same alias whether or not a log prefix is attached', () => {
      const result = analyze('user=riya@x.example then riya@x.example');
      expect(new Set(result.matches.map((m) => m.key)).size).toBe(1);
    });
  });

  describe('IPv6 false positives', () => {
    it('ignores scope operators but keeps short real addresses', () => {
      expect(detectIPs('std::vector a::b').length).toBe(0);
      expect(detectIPs('peer fe80::1 up').map((c) => c.raw)).toEqual(['fe80::1']);
    });
  });

  describe('Phone', () => {
    it('normalizes Indian mobile formats to one canonical key', () => {
      const text = '+91 98200 41736, 098200 41736, 9820041736, and 91-9820041736';
      const candidates = detectPhones(text);
      expect(candidates.length).toBe(4);
      for (const c of candidates) {
        expect(c.key).toBe('+919820041736');
      }
    });

    it('matches international phone with +', () => {
      const candidates = detectPhones('Dev is at +44 20 7946 0958.');
      expect(candidates.length).toBe(1);
      expect(candidates[0].key).toBe('+442079460958');
      expect(candidates[0].detail).toBe('International');
    });

    it('ignores timestamps, non-mobile IDs, and longer digit runs', () => {
      const candidates = detectPhones('ts=1732612440 id 5123456789 and 98200417361234');
      expect(candidates.length).toBe(0);
    });
  });

  describe('IP', () => {
    it('matches valid IPv4 boundaries', () => {
      const valid = detectIPs('IPs 0.0.0.0 and 255.255.255.255');
      expect(valid.length).toBe(2);

      const invalid = detectIPs('Values 256.1.1.1 01.2.3.4 v2.10.4.1 1.2.3.4.5');
      expect(invalid.length).toBe(0);
    });

    it('matches IPv6 and canonicalizes alias key while ignoring times and MACs', () => {
      const res = detectIPs(
        'Took 10:42:07, MAC 00:1A:2B:3C:4D:5E, IPv6 2001:db8::1 and 2001:0DB8:0:0:0:0:0:1',
      );
      expect(res.length).toBe(2);
      expect(res[0].key).toBe('2001:db8::1');
      expect(res[1].key).toBe('2001:db8::1');
    });
  });

  describe('PAN', () => {
    it('matches valid PAN and rejects invalid holder type', () => {
      const valid = detectPAN('Valid: AFZPK7190K');
      expect(valid.length).toBe(1);
      expect(valid[0].valid).toBe(true);

      const invalid = detectPAN('Invalid: HXRDQ4410M');
      expect(invalid.length).toBe(1);
      expect(invalid[0].valid).toBe(false);
      expect(invalid[0].reason).toContain('"D" is not a valid holder-type letter');
    });
  });

  describe('Aadhaar', () => {
    it('matches contiguous and spaced layouts, rejects invalid Verhoeff and leading 0/1', () => {
      const res = detectAadhaar('Aadhaar 4812 0375 5910 and 729403188661, invalid 529104471862');
      expect(res.length).toBe(3);
      expect(res[0].valid).toBe(true);
      expect(res[1].valid).toBe(true);
      expect(res[2].valid).toBe(false);
      expect(res[2].reason).toContain('failed the Verhoeff checksum');

      const badLeading = detectAadhaar('0812 0375 5910 and 1812 0375 5910');
      expect(badLeading.length).toBe(0);
    });
  });

  describe('Card', () => {
    it('matches grouped, hyphenated and Amex layouts', () => {
      const res = detectCards('Cards: 4111 1111 1111 1111, 5555-5555-5555-4444, 3782 822463 10005');
      expect(res.length).toBe(3);
      expect(res.every((c) => c.valid)).toBe(true);
    });

    it('detects Luhn and prefix failures as kept', () => {
      const analysis = analyze('1234 5678 9012 3456 and 4111 1111 1111 1112');
      expect(analysis.counts.card).toBe(0);
      expect(analysis.kept.length).toBe(2);
    });

    it('matches Discover 6011 cards without treating them as phone fragments', () => {
      const res = detectCards('6011 0009 9013 9424');
      expect(res.length).toBe(1);
      expect(res[0].detail).toBe('Discover');
      const analysis = analyze('6011 0009 9013 9424');
      expect(analysis.counts.phone).toBe(0);
      expect(analysis.counts.card).toBe(1);
    });
  });

  describe('Conflict Resolution', () => {
    it('treats card numbers inside emails as emails', () => {
      const analysis = analyze('Send to 4111111111111111@pay.example now');
      expect(analysis.matches.length).toBe(1);
      expect(analysis.matches[0].type).toBe('email');
      expect(analysis.counts.card).toBe(0);
    });
  });
});
