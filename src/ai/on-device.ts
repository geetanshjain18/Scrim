import { Candidate } from '../engine/detect';

export interface SecondLookCallbacks {
  getText: () => string;
  onNamesFound: (candidates: Candidate[]) => void;
}

export interface SecondLookController {
  runSecondLook: () => Promise<void>;
  checkAvailability: () => Promise<string>;
}

// Global Chrome Built-in AI interface typing
interface AILanguageModel {
  availability: () => Promise<'unavailable' | 'downloadable' | 'downloading' | 'available'>;
  create: (options?: unknown) => Promise<AILanguageModelSession>;
}

interface AILanguageModelSession {
  prompt: (input: string, options?: unknown) => Promise<string>;
  destroy: () => void;
}

declare global {
  interface Window {
    ai?: {
      languageModel?: AILanguageModel;
    };
    LanguageModel?: AILanguageModel;
  }
}

/**
 * Validates and extracts verbatim name occurrences from text chunks.
 * Rejects hallucinations and strings that do not appear verbatim.
 */
export function filterVerbatimNames(rawNames: string[], text: string): Candidate[] {
  const candidates: Candidate[] = [];
  const seenSpans = new Set<string>();

  for (const name of rawNames) {
    const trimmed = name.trim();
    if (trimmed.length < 2) continue;

    // Search verbatim occurrences in document text
    let startIdx = 0;
    while ((startIdx = text.indexOf(trimmed, startIdx)) !== -1) {
      const endIdx = startIdx + trimmed.length;
      const spanKey = `${startIdx}-${endIdx}`;

      if (!seenSpans.has(spanKey)) {
        seenSpans.add(spanKey);
        candidates.push({
          type: 'name',
          start: startIdx,
          end: endIdx,
          raw: trimmed,
          key: trimmed.toLowerCase(),
          valid: true,
          detail: 'Name',
        });
      }
      startIdx += trimmed.length;
    }
  }

  // Sort by start position
  candidates.sort((a, b) => a.start - b.start);
  return candidates;
}

/**
 * Splits document into chunks of <= 4000 characters on line boundaries.
 */
export function chunkText(text: string, maxChunkSize = 4000): string[] {
  if (text.length <= maxChunkSize) return [text];

  const lines = text.split('\n');
  const chunks: string[] = [];
  let currentChunk = '';

  for (const line of lines) {
    if (currentChunk.length + line.length + 1 > maxChunkSize && currentChunk.length > 0) {
      chunks.push(currentChunk);
      currentChunk = line;
    } else {
      currentChunk = currentChunk ? `${currentChunk}\n${line}` : line;
    }
  }

  if (currentChunk.length > 0) {
    chunks.push(currentChunk);
  }

  return chunks;
}

export function initOnDeviceAI(callbacks: SecondLookCallbacks): SecondLookController {
  const btnSecondLook = document.getElementById('btn-second-look') as HTMLButtonElement | null;
  const suggestionsBar = document.getElementById('ai-suggestions-bar') as HTMLElement | null;
  const suggestionsSummary = document.getElementById(
    'ai-suggestions-summary',
  ) as HTMLElement | null;
  const btnAddAll = document.getElementById('btn-ai-add-all') as HTMLButtonElement | null;
  const btnDismiss = document.getElementById('btn-ai-dismiss') as HTMLButtonElement | null;
  const btnCountName = document.getElementById('btn-count-name') as HTMLButtonElement | null;

  let pendingCandidates: Candidate[] = [];

  const getLanguageModel = (): AILanguageModel | undefined => {
    if (typeof window !== 'undefined') {
      return window.LanguageModel || window.ai?.languageModel;
    }
    return undefined;
  };

  const checkAvailability = async (): Promise<string> => {
    const lm = getLanguageModel();
    if (!lm) {
      if (btnSecondLook) {
        btnSecondLook.disabled = true;
        btnSecondLook.title =
          'Needs desktop Chrome with on-device Gemini Nano. Everything else works without it.';
      }
      return 'unavailable';
    }

    try {
      const avail = await lm.availability();
      if (avail === 'unavailable') {
        if (btnSecondLook) {
          btnSecondLook.disabled = true;
          btnSecondLook.title =
            'Needs desktop Chrome with on-device Gemini Nano. Everything else works without it.';
        }
      } else if (avail === 'downloadable' || avail === 'downloading') {
        if (btnSecondLook) {
          btnSecondLook.disabled = false;
          btnSecondLook.textContent = 'Preparing on-device model…';
        }
      } else {
        if (btnSecondLook) {
          btnSecondLook.disabled = false;
        }
      }
      return avail;
    } catch {
      if (btnSecondLook) {
        btnSecondLook.disabled = true;
      }
      return 'unavailable';
    }
  };

  // Run initial check
  checkAvailability();

  btnDismiss?.addEventListener('click', () => {
    if (suggestionsBar) suggestionsBar.hidden = true;
    pendingCandidates = [];
  });

  btnAddAll?.addEventListener('click', () => {
    if (suggestionsBar) suggestionsBar.hidden = true;
    if (btnCountName) btnCountName.hidden = false;
    callbacks.onNamesFound(pendingCandidates);
    pendingCandidates = [];
  });

  const runSecondLook = async (): Promise<void> => {
    const lm = getLanguageModel();
    if (!lm) return;

    const docText = callbacks.getText();
    if (!docText.trim()) return;

    if (btnSecondLook) {
      btnSecondLook.disabled = true;
      btnSecondLook.textContent = 'Reading on device…';
    }

    let session: AILanguageModelSession | null = null;
    try {
      session = await lm.create({
        expectedInputs: [{ type: 'text', languages: ['en'] }],
        initialPrompts: [
          {
            role: 'system',
            content:
              'You are a high-precision privacy scanner. Extract human person names from the given text. Return JSON { "names": ["Name 1", "Name 2"] }.',
          },
        ],
      });

      const chunks = chunkText(docText);
      const collectedNames: string[] = [];

      for (const chunk of chunks) {
        const response = await session.prompt(
          `Extract person names verbatim from this text:\n\n${chunk}`,
          {
            responseConstraint: {
              type: 'object',
              properties: {
                names: { type: 'array', items: { type: 'string' } },
              },
            },
          },
        );

        try {
          const parsed = JSON.parse(response);
          if (Array.isArray(parsed.names)) {
            collectedNames.push(...parsed.names);
          }
        } catch {
          // If response format was raw string, attempt extraction
          const matches = response.match(/[A-Z][a-z]+ [A-Z][a-z]+/g);
          if (matches) collectedNames.push(...matches);
        }
      }

      const validNameCandidates = filterVerbatimNames(collectedNames, docText);
      pendingCandidates = validNameCandidates;

      if (btnSecondLook) {
        btnSecondLook.textContent = 'Second look';
        btnSecondLook.disabled = false;
      }

      if (validNameCandidates.length > 0) {
        if (suggestionsSummary) {
          suggestionsSummary.textContent = `${validNameCandidates.length} names suggested by on-device Gemini Nano. Review before adding.`;
        }
        if (suggestionsBar) {
          suggestionsBar.hidden = false;
        }
      }
    } catch {
      if (btnSecondLook) {
        btnSecondLook.textContent = 'Second look';
        btnSecondLook.disabled = false;
      }
      if (suggestionsSummary) {
        suggestionsSummary.textContent =
          "The on-device model couldn't finish. Your text was not sent anywhere.";
      }
      if (suggestionsBar) {
        suggestionsBar.hidden = false;
      }
    } finally {
      if (session) {
        try {
          session.destroy();
        } catch {
          // Cleanup error ignored
        }
      }
    }
  };

  return {
    runSecondLook,
    checkAvailability,
  };
}
