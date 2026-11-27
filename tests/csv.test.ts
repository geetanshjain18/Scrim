import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { analyze } from '../src/engine/detect';
import { sanitize } from '../src/engine/redact';

/**
 * Strict test-only RFC 4180 CSV parser to verify structural integrity
 */
function parseRFC4180(csv: string): string[][] {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;
  let i = 0;

  while (i < csv.length) {
    const char = csv[i];
    const nextChar = csv[i + 1];

    if (inQuotes) {
      if (char === '"') {
        if (nextChar === '"') {
          // Escaped quote
          currentField += '"';
          i += 2;
          continue;
        } else {
          // Closing quote
          inQuotes = false;
          i++;
          continue;
        }
      } else {
        currentField += char;
        i++;
        continue;
      }
    } else {
      if (char === '"') {
        inQuotes = true;
        i++;
        continue;
      } else if (char === ',') {
        currentRow.push(currentField);
        currentField = '';
        i++;
        continue;
      } else if (char === '\r' && nextChar === '\n') {
        currentRow.push(currentField);
        rows.push(currentRow);
        currentRow = [];
        currentField = '';
        i += 2;
        continue;
      } else if (char === '\n' || char === '\r') {
        currentRow.push(currentField);
        rows.push(currentRow);
        currentRow = [];
        currentField = '';
        i++;
        continue;
      } else {
        currentField += char;
        i++;
        continue;
      }
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    rows.push(currentRow);
  }

  return rows;
}

describe('CSV Safety and RFC 4180 Round-Trip', () => {
  const csvPath = resolve(__dirname, '../samples/clinic-export.csv');
  const rawCsv = readFileSync(csvPath, 'utf-8');

  const modes = ['full', 'partial', 'pseudonym'] as const;
  const lineEndings = [
    { name: 'LF', text: rawCsv.replace(/\r\n/g, '\n') },
    { name: 'CRLF', text: rawCsv.replace(/\r\n/g, '\n').replace(/\n/g, '\r\n') },
  ];

  for (const { name: leName, text: originalCsv } of lineEndings) {
    for (const mode of modes) {
      it(`preserves CSV structure for ${leName} in ${mode} mode`, () => {
        const originalRows = parseRFC4180(originalCsv);
        const analysis = analyze(originalCsv);
        const sanitizedCsv = sanitize(analysis, mode);
        const sanitizedRows = parseRFC4180(sanitizedCsv);

        // Same row count
        expect(sanitizedRows.length).toBe(originalRows.length);

        // Same field count per row
        for (let r = 0; r < originalRows.length; r++) {
          expect(sanitizedRows[r].length).toBe(originalRows[r].length);
        }

        // Header unchanged
        expect(sanitizedRows[0]).toEqual(originalRows[0]);

        // ID column unchanged for all rows
        for (let r = 1; r < originalRows.length; r++) {
          expect(sanitizedRows[r][0]).toBe(originalRows[r][0]);
        }

        // Check Karthik "KJ" Iyer intact with doubled quotes
        const karthikRow = sanitizedRows.find((row) => row[0] === '000418');
        expect(karthikRow).toBeDefined();
        expect(karthikRow![1]).toBe('Iyer, Karthik "KJ"');
      });
    }
  }
});
