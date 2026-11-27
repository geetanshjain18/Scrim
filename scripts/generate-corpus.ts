import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';
import { verhoeffDigit } from '../src/engine/checksums';

// Load .env.local if present, then .env
if (existsSync('.env.local')) {
  dotenv.config({ path: '.env.local' });
} else {
  dotenv.config();
}

const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey || apiKey.trim() === '') {
  console.log(
    'Set GEMINI_API_KEY (free key from Google AI Studio) to generate new fixtures. Existing fixtures are unchanged.',
  );
  process.exit(0);
}

// Generate valid synthetic identifiers using pure algorithmic helpers
function generateSyntheticValues() {
  // Verhoeff-valid Aadhaar
  const base11 = '48120375591';
  const check = verhoeffDigit(base11);
  const aadhaarContig = `${base11}${check}`;
  const aadhaarSpaced = `${aadhaarContig.slice(0, 4)} ${aadhaarContig.slice(4, 8)} ${aadhaarContig.slice(8)}`;

  // Aadhaar negative (failing Verhoeff)
  const badAadhaar = `${base11}${(check + 1) % 10}`;

  return {
    injected: [
      { type: 'email', value: 'ananya.deshmukh@support.example' },
      { type: 'phone', value: '+91 98201 12345' },
      { type: 'ip', value: '198.51.100.45' },
      { type: 'pan', value: 'BKSPD4321A' },
      { type: 'aadhaar', value: aadhaarSpaced },
      { type: 'card', value: '4111 1111 1111 1111' },
    ],
    negatives: [
      '1732612440', // Unix timestamp
      '5532 8841 0927 6613', // Luhn-failing 16-digit ref
      badAadhaar, // Verhoeff-failing 12-digit number
      'HXRDQ4410M', // PAN-shaped SKU with invalid holder 'D'
      'v2.10.4.1', // Version string
      '10:42:07', // Time string
    ],
  };
}

const kinds = [
  { slug: 'support-ticket', name: 'support ticket' },
  { slug: 'server-log', name: 'server log' },
  { slug: 'clinical-note', name: 'clinical note' },
  { slug: 'resume', name: 'résumé' },
  { slug: 'hr-export', name: 'HR spreadsheet row export as CSV' },
];

async function main() {
  const ai = new GoogleGenAI({ apiKey });
  const corpusDir = resolve(process.cwd(), 'tests/fixtures/corpus');
  if (!existsSync(corpusDir)) {
    mkdirSync(corpusDir, { recursive: true });
  }

  const existingFiles = readdirSync(corpusDir);

  for (const kind of kinds) {
    // Find next index for this kind slug
    const regex = new RegExp(`^${kind.slug}-(\\d+)\\.json$`);
    let maxIndex = 0;
    for (const f of existingFiles) {
      const match = f.match(regex);
      if (match) {
        const n = parseInt(match[1], 10);
        if (n > maxIndex) maxIndex = n;
      }
    }
    const nextIndex = maxIndex + 1;
    const targetPath = resolve(corpusDir, `${kind.slug}-${nextIndex}.json`);

    const { injected, negatives } = generateSyntheticValues();

    const injectedListStr = injected.map((i) => `- ${i.type}: "${i.value}"`).join('\n');
    const negativeListStr = negatives.map((n) => `- "${n}"`).join('\n');

    const prompt = `Write a realistic, professional ${kind.name}.
You MUST include every one of these injected values verbatim:
${injectedListStr}

You MUST also include these non-sensitive reference strings verbatim:
${negativeListStr}

CRITICAL RULES:
1. Every injected value and reference string must appear exactly verbatim.
2. DO NOT include any other email addresses (no extra '@').
3. DO NOT include any other numbers of 6 or more digits.
4. DO NOT include any other IPv4 or IPv6 addresses.
5. Output valid JSON with schema: { "kind": "${kind.name}", "text": "document text here" }.`;

    let success = false;
    let attempts = 0;

    while (attempts < 3 && !success) {
      attempts++;
      try {
        console.log(`Generating ${kind.name} (attempt ${attempts}/3)...`);
        const response = await ai.models.generateContent({
          model: 'gemini-2.5-flash',
          contents: prompt,
          config: {
            temperature: 0.7,
            responseMimeType: 'application/json',
          },
        });

        const textResponse = response.text || '';
        const parsed = JSON.parse(textResponse);
        const docText = parsed.text;

        if (typeof docText !== 'string') {
          throw new Error('Response did not contain text field');
        }

        // Validation rule 1: Every injected value must appear verbatim
        let allInjectedPresent = true;
        for (const inj of injected) {
          if (!docText.includes(inj.value)) {
            allInjectedPresent = false;
            break;
          }
        }
        if (!allInjectedPresent) {
          throw new Error('Not all injected values were present verbatim');
        }

        // Validation rule 2: Strip injected and negatives, then ensure no @, 6+ digit runs, or dotted quads
        let stripped = docText;
        for (const inj of injected) {
          stripped = stripped.split(inj.value).join('');
        }
        for (const neg of negatives) {
          stripped = stripped.split(neg).join('');
        }

        if (stripped.includes('@')) {
          throw new Error('Unintended @ character found outside injected values');
        }
        if (/\d{6,}/.test(stripped)) {
          throw new Error('Unintended 6+ digit number found in generated prose');
        }
        if (/\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/.test(stripped)) {
          throw new Error('Unintended dotted quad IP found');
        }

        // Save new fixture file
        const fixtureData = {
          kind: kind.name,
          text: docText,
          expected: injected,
          negatives,
          generatedBy: 'gemini-2.5-flash',
          generatedAt: new Date().toISOString(),
        };

        writeFileSync(targetPath, JSON.stringify(fixtureData, null, 2), 'utf-8');
        console.log(`Successfully generated ${kind.slug}-${nextIndex}.json`);
        success = true;
      } catch (err) {
        console.warn(`Attempt ${attempts} failed: ${(err as Error).message}`);
      }
    }

    if (!success) {
      console.warn(`Skipping ${kind.name} after 3 failed attempts.`);
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
