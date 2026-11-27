import { AnalysisResult } from './engine/detect';
import { RenderElements } from './render';
import {
  MODE_LABEL,
  RedactionMode,
  TYPE_LABEL,
  buildAliasMap,
  replacementFor,
} from './engine/redact';

type ActivationListener = (
  source: HTMLElement | undefined,
  output: HTMLElement | undefined,
) => void;
let activationListener: ActivationListener | null = null;

/** Lets the link line follow whichever pair is active, without every caller knowing about it. */
export function onActivation(listener: ActivationListener): void {
  activationListener = listener;
}

export interface ReviewState {
  activeMatchIndex: number | null;
  activeKeptIndex: number | null;
}

/**
 * Computes status line copy for a selected match.
 * Format: <Type> · <detail> · <n> of <typeTotal> · match <i> of <total> → <replacement>
 */
export function formatMatchStatus(
  analysis: AnalysisResult,
  matchIndex: number,
  mode: RedactionMode,
): string {
  const match = analysis.matches[matchIndex];
  if (!match) return '';

  const aliasMap = buildAliasMap(analysis.matches);
  const rep = replacementFor(match, mode, aliasMap);

  const type = match.type;
  const capitalType = TYPE_LABEL[type];
  const detail = match.detail && match.detail !== capitalType ? ` · ${match.detail}` : '';

  // Compute 1-based index among this type
  let nOfType = 0;
  for (let i = 0; i <= matchIndex; i++) {
    if (analysis.matches[i].type === type) {
      nOfType++;
    }
  }
  const typeTotal = analysis.counts[type] || 0;
  const matchNum = matchIndex + 1;
  const totalMatches = analysis.matches.length;

  return `${capitalType}${detail} · ${nOfType} of ${typeTotal} · match ${matchNum} of ${totalMatches} → ${rep}`;
}

/**
 * Activates a match index, scrolls both panes to center, updates roving tabIndex and status.
 */
export function activateMatch(
  index: number | null,
  analysis: AnalysisResult,
  mode: RedactionMode,
  elements: RenderElements,
  focusSide: 'source' | 'sanitized' | 'none',
  statusElement: HTMLElement,
): void {
  // Clear previous active classes
  elements.sourceMarks.forEach((m) => m.classList.remove('is-active'));
  elements.sanitizedSpans.forEach((s) => s.classList.remove('is-active'));
  elements.keptMarks.forEach((k) => k.classList.remove('is-active'));

  if (index === null || index < 0 || index >= analysis.matches.length) {
    // Reset roving tabindex to first match if present
    elements.sourceMarks.forEach((m, idx) => {
      m.tabIndex = idx === 0 ? 0 : -1;
    });

    const count = analysis.matches.length;
    statusElement.textContent =
      count === 0
        ? 'No identifiers found.'
        : `${count} replaced · ${MODE_LABEL[mode]}. Select a highlight to see its replacement.`;
    activationListener?.(undefined, undefined);
    return;
  }

  const sMark = elements.sourceMarks[index];
  const rSpan = elements.sanitizedSpans[index];

  // Update roving tabindex
  elements.sourceMarks.forEach((m, idx) => {
    m.tabIndex = idx === index ? 0 : -1;
  });

  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const behavior: ScrollBehavior = prefersReduced ? 'auto' : 'smooth';

  if (sMark) {
    sMark.classList.add('is-active');
    sMark.scrollIntoView({ block: 'center', behavior });
    if (focusSide === 'source') {
      sMark.focus();
    }
  }

  if (rSpan) {
    rSpan.classList.add('is-active');
    rSpan.scrollIntoView({ block: 'center', behavior });
    if (focusSide === 'sanitized') {
      rSpan.focus();
    }
  }

  statusElement.textContent = formatMatchStatus(analysis, index, mode);
  activationListener?.(sMark, rSpan);
}

/**
 * Activates a kept candidate.
 */
export function activateKept(
  kIndex: number | null,
  analysis: AnalysisResult,
  elements: RenderElements,
  statusElement: HTMLElement,
): void {
  elements.sourceMarks.forEach((m) => m.classList.remove('is-active'));
  elements.sanitizedSpans.forEach((s) => s.classList.remove('is-active'));
  elements.keptMarks.forEach((k) => k.classList.remove('is-active'));

  activationListener?.(undefined, undefined);
  if (kIndex === null || kIndex < 0 || kIndex >= analysis.kept.length) return;

  const keptCand = analysis.kept[kIndex];
  const kMark = elements.keptMarks[kIndex];

  if (kMark) {
    kMark.classList.add('is-active');
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    kMark.scrollIntoView({ block: 'center', behavior: prefersReduced ? 'auto' : 'smooth' });
    kMark.focus();
  }

  statusElement.textContent = keptCand.reason;
}
