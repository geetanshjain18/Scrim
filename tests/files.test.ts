import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { validateAndDecodeFile, deriveOutputFilename } from '../src/files';

describe('File operations and safety', () => {
  it('derives filenames correctly according to rules', () => {
    expect(deriveOutputFilename('clinic-export.csv')).toBe('clinic-export.sanitized.csv');
    expect(deriveOutputFilename('ticket-48213.txt')).toBe('ticket-48213.sanitized.txt');
    expect(deriveOutputFilename('custom.log.txt')).toBe('custom.log.sanitized.txt');

    const pasted = deriveOutputFilename(null);
    expect(pasted).toMatch(/^sanitized-\d{8}-\d{4}\.txt$/);
  });

  it('rejects invalid file extension with exact error copy', () => {
    const file = new File(['dummy'], 'report.pdf');
    const buffer = new ArrayBuffer(10);
    const result = validateAndDecodeFile(file, buffer);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBe('Can\'t open "report.pdf". Use a .txt or .csv file.');
    }
  });

  it('rejects files over 2 MB with exact error copy', () => {
    const file = new File(['dummy'], 'logs.csv');
    const overBytes = 6.2 * 1024 * 1024;
    const buffer = new ArrayBuffer(overBytes);
    const result = validateAndDecodeFile(file, buffer);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBe('"logs.csv" is 6.2 MB. The limit is 2 MB.');
    }
  });

  it('rejects files containing NUL bytes with exact error copy', () => {
    const file = new File(['dummy'], 'data.csv');
    const bytes = new Uint8Array([0x41, 0x42, 0x00, 0x43]); // AB\0C
    const result = validateAndDecodeFile(file, bytes.buffer);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBe('"data.csv" doesn\'t look like text.');
    }
  });

  it('rejects non-UTF8 files with exact error copy', () => {
    const file = new File(['dummy'], 'x.csv');
    // Invalid UTF-8 sequence
    const bytes = new Uint8Array([0xff, 0xfe, 0x41, 0x42]);
    const result = validateAndDecodeFile(file, bytes.buffer);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBe('"x.csv" isn\'t UTF-8 text. Re-save it as UTF-8 and try again.');
    }
  });

  it('detects and preserves UTF-8 BOM', () => {
    const file = new File(['dummy'], 'bom-test.txt');
    // EF BB BF followed by 'Hello'
    const bytes = new Uint8Array([0xef, 0xbb, 0xbf, 0x48, 0x65, 0x6c, 0x6c, 0x6f]);
    const result = validateAndDecodeFile(file, bytes.buffer);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.hasBom).toBe(true);
      expect(result.text).toBe('Hello');
    }
  });

  it('guarantees zero network APIs exist in src/ directory', () => {
    const srcDir = resolve(__dirname, '../src');
    const forbiddenAPIs = ['fetch(', 'XMLHttpRequest', 'sendBeacon', 'WebSocket', 'EventSource'];

    function checkDir(dir: string): void {
      const entries = readdirSync(dir);
      for (const entry of entries) {
        const fullPath = resolve(dir, entry);
        const st = statSync(fullPath);
        if (st.isDirectory()) {
          checkDir(fullPath);
        } else if (entry.endsWith('.ts') || entry.endsWith('.js')) {
          const content = readFileSync(fullPath, 'utf-8');
          for (const api of forbiddenAPIs) {
            expect(content.includes(api)).toBe(false);
          }
        }
      }
    }

    checkDir(srcDir);
  });
});
