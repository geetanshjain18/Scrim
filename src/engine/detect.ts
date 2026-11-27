import { luhn, verhoeff, cardNetwork } from './checksums';

export type EntityType = 'email' | 'phone' | 'ip' | 'pan' | 'aadhaar' | 'card' | 'name';

export interface Candidate {
  type: EntityType;
  start: number;
  end: number;
  raw: string;
  key: string;
  valid: boolean;
  detail?: string;
  reason?: string;
}

export interface MatchCandidate extends Candidate {
  valid: true;
}

export interface KeptCandidate extends Candidate {
  valid: false;
  reason: string;
}

export interface AnalysisResult {
  text: string;
  matches: MatchCandidate[];
  kept: KeptCandidate[];
  counts: Record<EntityType, number>;
}

// Detection priority: email (0), card (1), aadhaar (2), pan (3), phone (4), ip (5), name (6)
const PRIORITY_MAP: Record<EntityType, number> = {
  email: 0,
  card: 1,
  aadhaar: 2,
  pan: 3,
  phone: 4,
  ip: 5,
  name: 6,
};

// 1. Email detector
export function detectEmails(text: string): Candidate[] {
  const candidates: Candidate[] = [];
  // The local part is limited to characters seen in real addresses. RFC 5322 also
  // allows = ' / etc., but in logs those belong to the surrounding text
  // (user=a@b.example), and swallowing them would change the alias key.
  const emailRegex =
    /(?<![a-zA-Z0-9._%+-])[a-zA-Z0-9][a-zA-Z0-9._%+-]{0,63}@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*\.[a-zA-Z]{2,24}/g;

  let m: RegExpExecArray | null;
  while ((m = emailRegex.exec(text)) !== null) {
    let raw = m[0];
    const start = m.index;

    // Strip trailing punctuation: .,;)
    while (raw.length > 0 && /[.,;)]/.test(raw[raw.length - 1])) {
      raw = raw.slice(0, -1);
    }

    if (!raw.includes('@')) continue;

    const parts = raw.split('@');
    if (parts.length !== 2) continue;
    const [localPart, domain] = parts;

    // Avoid false positives like @handle or root@localhost (localhost has no dot TLD)
    if (!localPart || !domain || !domain.includes('.')) continue;

    const end = start + raw.length;
    // Normalized key: local part as written + @ + lowercased domain
    const key = `${localPart}@${domain.toLowerCase()}`;

    candidates.push({
      type: 'email',
      start,
      end,
      raw,
      key,
      valid: true,
      detail: 'Email',
    });
  }

  return candidates;
}

// 2. Card detector (contiguous or spaced/hyphenated with consistent separator)
export function detectCards(text: string): Candidate[] {
  const candidates: Candidate[] = [];
  // Word boundaries; single space or single hyphen separator allowed consistently
  // Formats: 13-19 contiguous digits, 4-4-4-4(-1..3), 4-6-5 (Amex), 4-6-4 (Diners), 4-4-4-1..3
  const cardRegex = /\b(?:\d{13,19}|\d{4}([ -])\d{4}\1\d{4}\1\d{1,7}|\d{4}([ -])\d{6}\2\d{4,5})\b/g;

  let m: RegExpExecArray | null;
  while ((m = cardRegex.exec(text)) !== null) {
    const raw = m[0];
    const start = m.index;
    const end = start + raw.length;
    const cleanDigits = raw.replace(/\D/g, '');

    if (cleanDigits.length < 13 || cleanDigits.length > 19) {
      continue;
    }

    // Check Luhn
    if (!luhn(cleanDigits)) {
      candidates.push({
        type: 'card',
        start,
        end,
        raw,
        key: cleanDigits,
        valid: false,
        reason:
          'Looked like a card number, but it failed the Luhn check, so it was left unchanged.',
      });
      continue;
    }

    // Check Issuer prefix and length
    const network = cardNetwork(cleanDigits);
    if (!network) {
      candidates.push({
        type: 'card',
        start,
        end,
        raw,
        key: cleanDigits,
        valid: false,
        reason:
          'Passes Luhn, but no card network issues numbers with this prefix and length, so it was left unchanged.',
      });
      continue;
    }

    candidates.push({
      type: 'card',
      start,
      end,
      raw,
      key: cleanDigits,
      valid: true,
      detail: network,
    });
  }

  return candidates;
}

// 3. Aadhaar detector (12 digits starting 2-9, contiguous or 4-4-4 with space or hyphen)
export function detectAadhaar(text: string): Candidate[] {
  const candidates: Candidate[] = [];
  // Boundaries: lookbehind (?<![A-Za-z0-9_+]|\d[ -]) and lookahead (?![A-Za-z0-9_]|[ -]\d)
  const aadhaarRegex =
    /(?<![A-Za-z0-9_+]|\d[ -])([2-9]\d{3}([ -])\d{4}\2\d{4}|[2-9]\d{11})(?![A-Za-z0-9_]|[ -]\d)/g;

  let m: RegExpExecArray | null;
  while ((m = aadhaarRegex.exec(text)) !== null) {
    const raw = m[1];
    const start = m.index;
    const end = start + raw.length;
    const cleanDigits = raw.replace(/\D/g, '');

    if (cleanDigits.length !== 12) continue;

    if (verhoeff(cleanDigits)) {
      candidates.push({
        type: 'aadhaar',
        start,
        end,
        raw,
        key: cleanDigits,
        valid: true,
        detail: 'Aadhaar',
      });
    } else {
      candidates.push({
        type: 'aadhaar',
        start,
        end,
        raw,
        key: cleanDigits,
        valid: false,
        reason:
          'Shaped like an Aadhaar number, but it failed the Verhoeff checksum, so it was left unchanged.',
      });
    }
  }

  return candidates;
}

// 4. PAN detector ([A-Z]{5}\d{4}[A-Z], holder letter check)
export function detectPAN(text: string): Candidate[] {
  const candidates: Candidate[] = [];
  const panRegex = /\b([A-Z]{5}\d{4}[A-Z])\b/g;

  let m: RegExpExecArray | null;
  while ((m = panRegex.exec(text)) !== null) {
    const raw = m[1];
    const start = m.index;
    const end = start + raw.length;
    const holder = raw[3];
    const validHolders = 'PCHFATBLJG';

    if (validHolders.includes(holder)) {
      candidates.push({
        type: 'pan',
        start,
        end,
        raw,
        key: raw,
        valid: true,
        detail: 'PAN',
      });
    } else {
      candidates.push({
        type: 'pan',
        start,
        end,
        raw,
        key: raw,
        valid: false,
        reason: `Shaped like a PAN, but "${holder}" is not a valid holder-type letter, so it was left unchanged.`,
      });
    }
  }

  return candidates;
}

// 5. Phone detector (India mobile + international)
export function detectPhones(text: string): Candidate[] {
  const candidates: Candidate[] = [];

  // Lookbehind: (?<![A-Za-z0-9_+]|\d[ -])
  // Lookahead: (?![A-Za-z0-9_]|[ -]\d)
  // India Mobile: optional +91, 91 or 0, then 10 digits starting 6 to 9, single space or hyphen allowed
  const indiaMobileRegex =
    /(?<![A-Za-z0-9_+]|\d[ -])((?:\+91[ -]?|91[ -]|0)?[6-9]\d{2,4}[ -]?\d{3,5}(?:[ -]?\d{1,4})?)(?![A-Za-z0-9_]|[ -]\d)/g;

  let m: RegExpExecArray | null;
  while ((m = indiaMobileRegex.exec(text)) !== null) {
    const raw = m[1];
    const digitsOnly = raw.replace(/\D/g, '');

    // Determine if it matches India mobile length and prefix rules
    let last10: string | null = null;
    if (raw.startsWith('+91') && digitsOnly.length === 12 && digitsOnly.startsWith('91')) {
      last10 = digitsOnly.slice(2);
    } else if (raw.startsWith('91-') || raw.startsWith('91 ')) {
      if (digitsOnly.length === 12 && digitsOnly.startsWith('91')) {
        last10 = digitsOnly.slice(2);
      }
    } else if (raw.startsWith('0') && digitsOnly.length === 11) {
      last10 = digitsOnly.slice(1);
    } else if (digitsOnly.length === 10) {
      last10 = digitsOnly;
    }

    if (last10 && last10.length === 10 && /^[6-9]/.test(last10)) {
      candidates.push({
        type: 'phone',
        start: m.index,
        end: m.index + raw.length,
        raw,
        key: `+91${last10}`,
        valid: true,
        detail: 'India mobile',
      });
    }
  }

  // International phone: explicit +, not +91, 8 to 15 digits total
  const intlRegex =
    /(?<![A-Za-z0-9_+]|\d[ -])(\+(?!91\b|91[ -])\d(?:[ -]?\d){7,14})(?![A-Za-z0-9_]|[ -]\d)/g;

  while ((m = intlRegex.exec(text)) !== null) {
    const raw = m[1];
    const digitsOnly = raw.replace(/\D/g, '');
    if (digitsOnly.length >= 8 && digitsOnly.length <= 15) {
      candidates.push({
        type: 'phone',
        start: m.index,
        end: m.index + raw.length,
        raw,
        key: `+${digitsOnly}`,
        valid: true,
        detail: 'International',
      });
    }
  }

  return candidates;
}

// 6. IP detector (IPv4 and IPv6)
export function detectIPs(text: string): Candidate[] {
  const candidates: Candidate[] = [];

  // IPv4: four octets 0-255, no leading zeros
  // Guarded by not preceded by letter, digit, or ., not followed by letter, digit, or .digit
  const ipv4Regex =
    /(?<![a-zA-Z0-9.])(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})(?![a-zA-Z0-9]|(?:\.\d))/g;

  let m: RegExpExecArray | null;
  while ((m = ipv4Regex.exec(text)) !== null) {
    const raw = m[1];
    const octets = raw.split('.');
    if (octets.length !== 4) continue;

    let valid = true;
    for (const octet of octets) {
      if (octet.length > 1 && octet.startsWith('0')) {
        valid = false;
        break;
      }
      const num = parseInt(octet, 10);
      if (isNaN(num) || num < 0 || num > 255) {
        valid = false;
        break;
      }
    }

    if (valid) {
      candidates.push({
        type: 'ip',
        start: m.index,
        end: m.index + raw.length,
        raw,
        key: raw,
        valid: true,
        detail: 'IPv4',
      });
    }
  }

  // IPv6: hex and colons with at least two colons, full or :: compressed
  // Boundary: not preceded/followed by hex/colon
  const ipv6Regex = /(?<![a-zA-Z0-9:])([0-9a-fA-F:]{3,45})(?![a-zA-Z0-9:])/g;

  while ((m = ipv6Regex.exec(text)) !== null) {
    const raw = m[1];
    // Must contain at least two colons
    const colons = (raw.match(/:/g) || []).length;
    if (colons < 2) continue;

    // At least 4 hex digits: keeps fe80::1 and 2001:db8::1, drops scope operators like a::b
    const hexCount = (raw.match(/[0-9a-fA-F]/g) || []).length;
    if (hexCount < 4) continue;

    // Reject MAC addresses (e.g. 00:1A:2B:3C:4D:5E has single colons between 2 hex digits)
    if (/^([0-9a-fA-F]{2}:){5}[0-9a-fA-F]{2}$/.test(raw)) continue;

    // Validate using URL hostname parser (local, no network request)
    try {
      const url = new URL(`http://[${raw}]/`);
      const hostname = url.hostname;
      if (hostname.startsWith('[') && hostname.endsWith(']')) {
        const canonical = hostname.slice(1, -1).toLowerCase();
        candidates.push({
          type: 'ip',
          start: m.index,
          end: m.index + raw.length,
          raw,
          key: canonical,
          valid: true,
          detail: 'IPv6',
        });
      }
    } catch {
      // Not a valid IPv6 address
    }
  }

  return candidates;
}

// Conflict resolution and full document analysis
export function analyze(text: string, additionalCandidates: Candidate[] = []): AnalysisResult {
  const allCandidates: Candidate[] = [
    ...detectEmails(text),
    ...detectCards(text),
    ...detectAadhaar(text),
    ...detectPAN(text),
    ...detectPhones(text),
    ...detectIPs(text),
    ...additionalCandidates,
  ];

  // Separate valid matches from kept candidates
  const validCandidates = allCandidates.filter((c): c is MatchCandidate => c.valid);
  const rawKeptCandidates = allCandidates.filter((c): c is KeptCandidate => !c.valid);

  // Sort valid by priority (email 0, card 1, aadhaar 2, pan 3, phone 4, ip 5, name 6),
  // then by length (longest first), then by start
  validCandidates.sort((a, b) => {
    const pA = PRIORITY_MAP[a.type] ?? 99;
    const pB = PRIORITY_MAP[b.type] ?? 99;
    if (pA !== pB) return pA - pB;
    const lenA = a.end - a.start;
    const lenB = b.end - b.start;
    if (lenA !== lenB) return lenB - lenA;
    return a.start - b.start;
  });

  const acceptedMatches: MatchCandidate[] = [];

  const overlaps = (start1: number, end1: number, start2: number, end2: number): boolean => {
    return Math.max(start1, start2) < Math.min(end1, end2);
  };

  for (const cand of validCandidates) {
    const hasOverlap = acceptedMatches.some((m) => overlaps(cand.start, cand.end, m.start, m.end));
    if (!hasOverlap) {
      acceptedMatches.push(cand);
    }
  }

  // Kept candidates: reported only if they don't overlap an accepted match, one per span
  const acceptedKept: KeptCandidate[] = [];
  // Sort kept by start
  rawKeptCandidates.sort((a, b) => a.start - b.start);

  for (const kept of rawKeptCandidates) {
    const overlapsAccepted = acceptedMatches.some((m) =>
      overlaps(kept.start, kept.end, m.start, m.end),
    );
    if (overlapsAccepted) continue;

    const overlapsOtherKept = acceptedKept.some((k) =>
      overlaps(kept.start, kept.end, k.start, k.end),
    );
    if (!overlapsOtherKept) {
      acceptedKept.push(kept);
    }
  }

  // Sort accepted matches and kept candidates by start position
  acceptedMatches.sort((a, b) => a.start - b.start);
  acceptedKept.sort((a, b) => a.start - b.start);

  const counts: Record<EntityType, number> = {
    email: 0,
    phone: 0,
    ip: 0,
    pan: 0,
    aadhaar: 0,
    card: 0,
    name: 0,
  };

  for (const m of acceptedMatches) {
    counts[m.type] = (counts[m.type] || 0) + 1;
  }

  return {
    text,
    matches: acceptedMatches,
    kept: acceptedKept,
    counts,
  };
}
