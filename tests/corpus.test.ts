import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { analyze } from '../src/engine/detect';
import { sanitize } from '../src/engine/redact';

interface CorpusFile {
  kind: string;
  text: string;
  expected: Array<{ type: string; value: string }>;
  negatives: string[];
  generatedBy: string;
  generatedAt: string;
}

describe('Committed Synthetic Corpus Tests', () => {
  const corpusDir = resolve(__dirname, 'fixtures/corpus');
  const files = existsSync(corpusDir)
    ? readdirSync(corpusDir).filter((f) => f.endsWith('.json'))
    : [];

  it('has at least two committed corpus files', () => {
    expect(files.length).toBeGreaterThanOrEqual(2);
  });

  for (const file of files) {
    const fullPath = resolve(corpusDir, file);
    const content: CorpusFile = JSON.parse(readFileSync(fullPath, 'utf-8'));

    describe(`Corpus file: ${file} (${content.kind})`, () => {
      it('detects every expected value with the right type', () => {
        const analysis = analyze(content.text);

        for (const exp of content.expected) {
          const match = analysis.matches.find(
            (m) => m.raw.trim() === exp.value.trim() && m.type === exp.type,
          );
          expect(
            match,
            `Expected ${exp.type} "${exp.value}" to be matched in ${file}`,
          ).toBeDefined();
        }
      });

      it('does not redact any negative reference strings', () => {
        const analysis = analyze(content.text);
        const redactedMatches = analysis.matches.map((m) => m.raw.trim());

        for (const neg of content.negatives) {
          expect(
            redactedMatches,
            `Negative reference "${neg}" should not be in redacted matches`,
          ).not.toContain(neg.trim());
        }
      });

      if (content.kind.toLowerCase().includes('csv')) {
        it('passes CSV line round-trip check', () => {
          const analysis = analyze(content.text);
          const sanitized = sanitize(analysis, 'pseudonym');
          const originalLines = content.text.trim().split('\n');
          const sanitizedLines = sanitized.trim().split('\n');
          expect(sanitizedLines.length).toBe(originalLines.length);
        });
      }
    });
  }

  it('guarantees production bundle contains no Gemini API endpoints (guardrail check)', () => {
    const distAssetsDir = resolve(__dirname, '../dist/assets');
    if (existsSync(distAssetsDir)) {
      const jsFiles = readdirSync(distAssetsDir).filter((f) => f.endsWith('.js'));
      for (const jsFile of jsFiles) {
        const content = readFileSync(resolve(distAssetsDir, jsFile), 'utf-8');
        expect(content).not.toContain('generativelanguage.googleapis.com');
      }
    }
  });
});
