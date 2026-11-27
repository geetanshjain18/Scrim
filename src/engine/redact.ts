import { AnalysisResult, EntityType, MatchCandidate, KeptCandidate } from './detect';

export type RedactionMode = 'full' | 'partial' | 'pseudonym';

export const MODE_LABEL: Record<RedactionMode, string> = {
  full: 'Full mask',
  partial: 'Partial mask',
  pseudonym: 'Pseudonym',
};

export const TYPE_LABEL: Record<EntityType, string> = {
  email: 'Email',
  phone: 'Phone',
  ip: 'IP',
  pan: 'PAN',
  aadhaar: 'Aadhaar',
  card: 'Card',
  name: 'Name',
};

export interface TextSegment {
  type: 'text';
  text: string;
}

export interface MatchSegment {
  type: 'match';
  match: MatchCandidate;
  replacement: string;
  index: number;
}

export interface KeptSegment {
  type: 'kept';
  candidate: KeptCandidate;
  index: number;
}

export type Segment = TextSegment | MatchSegment | KeptSegment;

/**
 * Builds pseudonym alias mapping for all matches in the document.
 * IPv4 and IPv6 share the 'IP_' counter.
 * Uses 2-digit padding widening to 3 if a type has > 99 distinct keys.
 */
export function buildAliasMap(matches: MatchCandidate[]): Map<string, string> {
  const aliasMap = new Map<string, string>();

  // Group matches by prefix category to determine distinct key counts for padding
  const prefixGroupKeys: Record<string, Set<string>> = {
    EMAIL: new Set(),
    PHONE: new Set(),
    IP: new Set(),
    PAN: new Set(),
    AADHAAR: new Set(),
    CARD: new Set(),
    NAME: new Set(),
  };

  const getPrefix = (type: EntityType): string => {
    switch (type) {
      case 'email':
        return 'EMAIL';
      case 'phone':
        return 'PHONE';
      case 'ip':
        return 'IP';
      case 'pan':
        return 'PAN';
      case 'aadhaar':
        return 'AADHAAR';
      case 'card':
        return 'CARD';
      case 'name':
        return 'NAME';
    }
  };

  // Collect distinct keys per category
  for (const m of matches) {
    const prefix = getPrefix(m.type);
    prefixGroupKeys[prefix]?.add(m.key);
  }

  // Counters for numbering by order of appearance
  const prefixCounters: Record<string, number> = {
    EMAIL: 0,
    PHONE: 0,
    IP: 0,
    PAN: 0,
    AADHAAR: 0,
    CARD: 0,
    NAME: 0,
  };

  for (const m of matches) {
    const prefix = getPrefix(m.type);
    const mapKey = `${prefix}:${m.key}`;

    if (!aliasMap.has(mapKey)) {
      prefixCounters[prefix] += 1;
      const totalDistinct = prefixGroupKeys[prefix]?.size || 0;
      const padLen = totalDistinct > 99 ? 3 : 2;
      const numStr = String(prefixCounters[prefix]).padStart(padLen, '0');
      aliasMap.set(mapKey, `${prefix}_${numStr}`);
    }
  }

  return aliasMap;
}

/**
 * Generates partial mask for a given match.
 */
export function getPartialMask(match: MatchCandidate): string {
  const { type, raw } = match;

  switch (type) {
    case 'email': {
      const atIdx = raw.indexOf('@');
      if (atIdx === -1) return raw;
      const local = raw.slice(0, atIdx);
      const domain = raw.slice(atIdx);
      const firstChar = local.charAt(0) || '';
      return `${firstChar}*****${domain}`;
    }

    case 'phone': {
      // Keep prefix and last 4 digits; digits in between become X, keeping separators
      // Examples: +91 98200 41736 -> +91 XXXXX X1736
      //           098200 41736 -> 0XXXXX X1736
      //           +44 20 7946 0958 -> +44 XX XXXX 0958
      let prefixLen = 0;
      if (raw.startsWith('+91')) {
        prefixLen = 3;
      } else if (raw.startsWith('91-') || raw.startsWith('91 ')) {
        prefixLen = 3;
      } else if (raw.startsWith('0')) {
        prefixLen = 1;
      } else if (raw.startsWith('+')) {
        // Find country code length (e.g. +44)
        const matchCode = raw.match(/^\+\d{1,3}/);
        prefixLen = matchCode ? matchCode[0].length : 1;
      }

      // Count digits from the right to find where the last 4 digits start
      let digitsFromRight = 0;
      let last4StartIndex = raw.length;
      for (let i = raw.length - 1; i >= 0; i--) {
        if (/\d/.test(raw[i])) {
          digitsFromRight++;
          if (digitsFromRight === 4) {
            last4StartIndex = i;
            break;
          }
        }
      }

      let res = '';
      for (let i = 0; i < raw.length; i++) {
        const char = raw[i];
        if (i < prefixLen) {
          res += char;
        } else if (i >= last4StartIndex) {
          res += char;
        } else if (/\d/.test(char)) {
          res += 'X';
        } else {
          res += char;
        }
      }
      return res;
    }

    case 'ip': {
      if (match.detail === 'IPv6' || raw.includes(':')) {
        // Keep first two segments, then :x:x
        const parts = raw.split(':');
        if (parts.length >= 2) {
          return `${parts[0]}:${parts[1]}:x:x`;
        }
        return 'x:x';
      }
      // IPv4: 203.0.113.42 -> 203.0.x.x
      const octets = raw.split('.');
      if (octets.length === 4) {
        return `${octets[0]}.${octets[1]}.x.x`;
      }
      return 'x.x.x.x';
    }

    case 'pan': {
      // AFZPK7190K -> XXXXXX190K (last 4 kept)
      if (raw.length === 10) {
        return 'XXXXXX' + raw.slice(6);
      }
      return 'XXXXXX' + raw.slice(-4);
    }

    case 'aadhaar': {
      // 4812 0375 5910 -> XXXX XXXX 5910 (last 4 kept, first 8 digits become X, keep separators)
      let digitsSeen = 0;
      let res = '';
      const totalDigits = raw.replace(/\D/g, '').length;
      for (let i = 0; i < raw.length; i++) {
        const c = raw[i];
        if (/\d/.test(c)) {
          digitsSeen++;
          if (digitsSeen <= totalDigits - 4) {
            res += 'X';
          } else {
            res += c;
          }
        } else {
          res += c;
        }
      }
      return res;
    }

    case 'card': {
      // 4111 1111 1111 1111 -> XXXX XXXX XXXX 1111 (last 4 only, keep separators)
      let digitsSeen = 0;
      let res = '';
      const totalDigits = raw.replace(/\D/g, '').length;
      for (let i = 0; i < raw.length; i++) {
        const c = raw[i];
        if (/\d/.test(c)) {
          digitsSeen++;
          if (digitsSeen <= totalDigits - 4) {
            res += 'X';
          } else {
            res += c;
          }
        } else {
          res += c;
        }
      }
      return res;
    }

    case 'name': {
      // "Riya Kapoor" -> "R. K."
      const words = raw.trim().split(/\s+/);
      return words.map((w) => `${w.charAt(0).toUpperCase()}.`).join(' ');
    }
  }
}

/**
 * Computes replacement string for a single match given the redaction mode and alias map.
 */
export function replacementFor(
  match: MatchCandidate,
  mode: RedactionMode,
  aliasMap: Map<string, string>,
): string {
  switch (mode) {
    case 'full':
      return '[REDACTED]';

    case 'partial':
      return getPartialMask(match);

    case 'pseudonym': {
      const getPrefix = (type: EntityType): string => {
        switch (type) {
          case 'email':
            return 'EMAIL';
          case 'phone':
            return 'PHONE';
          case 'ip':
            return 'IP';
          case 'pan':
            return 'PAN';
          case 'aadhaar':
            return 'AADHAAR';
          case 'card':
            return 'CARD';
          case 'name':
            return 'NAME';
        }
      };
      const prefix = getPrefix(match.type);
      const key = `${prefix}:${match.key}`;
      return aliasMap.get(key) || `${prefix}_01`;
    }
  }
}

/**
 * Builds an ordered list of segments covering the entire input text.
 * Both panes, the output string, and download are built from this list.
 */
export function buildSegments(analysis: AnalysisResult, mode: RedactionMode): Segment[] {
  const { text, matches, kept } = analysis;
  const aliasMap = buildAliasMap(matches);

  // Combine matches and kept candidates by start position
  interface MarkedSpan {
    kind: 'match' | 'kept';
    start: number;
    end: number;
    match?: MatchCandidate;
    kept?: KeptCandidate;
    matchIndex?: number;
    keptIndex?: number;
  }

  const spans: MarkedSpan[] = [];
  matches.forEach((m, idx) => {
    spans.push({
      kind: 'match',
      start: m.start,
      end: m.end,
      match: m,
      matchIndex: idx,
    });
  });

  kept.forEach((k, idx) => {
    spans.push({
      kind: 'kept',
      start: k.start,
      end: k.end,
      kept: k,
      keptIndex: idx,
    });
  });

  spans.sort((a, b) => a.start - b.start);

  const segments: Segment[] = [];
  let currentPos = 0;

  for (const span of spans) {
    if (span.start > currentPos) {
      segments.push({
        type: 'text',
        text: text.slice(currentPos, span.start),
      });
    }

    if (span.kind === 'match' && span.match && span.matchIndex !== undefined) {
      const rep = replacementFor(span.match, mode, aliasMap);
      segments.push({
        type: 'match',
        match: span.match,
        replacement: rep,
        index: span.matchIndex,
      });
      currentPos = span.end;
    } else if (span.kind === 'kept' && span.kept && span.keptIndex !== undefined) {
      segments.push({
        type: 'kept',
        candidate: span.kept,
        index: span.keptIndex,
      });
      currentPos = span.end;
    }
  }

  if (currentPos < text.length) {
    segments.push({
      type: 'text',
      text: text.slice(currentPos),
    });
  }

  return segments;
}

/**
 * Returns the fully sanitized document string for the given analysis and mode.
 * Must equal the joined output segments.
 */
export function sanitize(analysis: AnalysisResult, mode: RedactionMode): string {
  const segments = buildSegments(analysis, mode);
  let result = '';

  for (const seg of segments) {
    if (seg.type === 'text') {
      result += seg.text;
    } else if (seg.type === 'match') {
      result += seg.replacement;
    } else if (seg.type === 'kept') {
      result += seg.candidate.raw;
    }
  }

  return result;
}
