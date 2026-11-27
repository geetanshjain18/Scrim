import { describe, it, expect } from 'vitest';
import { filterVerbatimNames, chunkText } from '../src/ai/on-device';

describe('On-device AI Name Extraction and Safety Guards', () => {
  it('re-finds accepted names at their new positions after the text is edited', () => {
    const before = filterVerbatimNames(['Riya Kapoor'], 'Hi Riya Kapoor');
    const after = filterVerbatimNames(['Riya Kapoor'], 'Hello again, Riya Kapoor');
    expect(before[0].start).toBe(3);
    expect(after[0].start).toBe(13);
    expect(after[0].raw).toBe('Riya Kapoor');
  });

  it('keeps only verbatim names and discards hallucinations', () => {
    const text = 'Customer Riya Kapoor reported issue to Dev Malhotra yesterday.';
    // Model returned 2 real names and 1 hallucinated name
    const modelSuggested = ['Riya Kapoor', 'Dev Malhotra', 'Alice Wonderland'];

    const candidates = filterVerbatimNames(modelSuggested, text);
    expect(candidates.length).toBe(2);
    expect(candidates[0].raw).toBe('Riya Kapoor');
    expect(candidates[0].type).toBe('name');
    expect(candidates[1].raw).toBe('Dev Malhotra');
    expect(candidates[1].type).toBe('name');

    // Alice Wonderland was discarded
    expect(candidates.some((c) => c.raw === 'Alice Wonderland')).toBe(false);
  });

  it('chunks text on line boundaries without exceeding limit', () => {
    const lines = [
      'Line 1: Some initial text here.',
      'Line 2: A bit more data on this line.',
      'Line 3: Third line of testing notes.',
    ];
    const text = lines.join('\n');
    const chunks = chunkText(text, 50);

    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(50);
    }
    expect(chunks.join('\n')).toBe(text);
  });
});
