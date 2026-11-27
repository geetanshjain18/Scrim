import { Segment } from './engine/redact';

export interface RenderElements {
  sourceMarks: HTMLElement[];
  sanitizedSpans: HTMLElement[];
  keptMarks: HTMLElement[];
}

/**
 * Builds DOM fragments for both panes using pure text nodes and elements.
 * Absolutely no innerHTML, outerHTML, or insertAdjacentHTML.
 */
export function renderPanes(
  segments: Segment[],
  sourceContainer: HTMLElement,
  sanitizedContainer: HTMLElement,
  activeMatchIndex: number | null,
  activeKeptIndex: number | null,
): RenderElements {
  const sourceFragment = document.createDocumentFragment();
  const sanitizedFragment = document.createDocumentFragment();

  const sourceMarks: HTMLElement[] = [];
  const sanitizedSpans: HTMLElement[] = [];
  const keptMarks: HTMLElement[] = [];

  // Determine which match mark should hold roving tabindex 0
  const totalMatches = segments.filter((s) => s.type === 'match').length;
  const targetMatchIndex = activeMatchIndex !== null ? activeMatchIndex : totalMatches > 0 ? 0 : -1;

  for (const seg of segments) {
    if (seg.type === 'text') {
      // In review view, normalize CRLF to LF for display only
      const displayText = seg.text.replace(/\r\n/g, '\n');
      sourceFragment.appendChild(document.createTextNode(displayText));
      sanitizedFragment.appendChild(document.createTextNode(displayText));
    } else if (seg.type === 'match') {
      const match = seg.match;
      const index = seg.index;
      const type = match.type;
      const capitalType = type.charAt(0).toUpperCase() + type.slice(1);

      // Source mark
      const mark = document.createElement('mark');
      mark.className = `m t-${type}`;
      mark.dataset.i = String(index);
      mark.setAttribute(
        'aria-label',
        `${capitalType}, match ${index + 1} of ${totalMatches}, replaced with ${seg.replacement}`,
      );
      mark.tabIndex = index === targetMatchIndex ? 0 : -1;
      if (activeMatchIndex === index) {
        mark.classList.add('is-active');
      }
      mark.appendChild(document.createTextNode(match.raw.replace(/\r\n/g, '\n')));
      sourceMarks[index] = mark;
      sourceFragment.appendChild(mark);

      // Sanitized span
      const span = document.createElement('span');
      span.className = `r t-${type}`;
      span.dataset.i = String(index);
      span.tabIndex = -1;
      if (activeMatchIndex === index) {
        span.classList.add('is-active');
      }
      span.appendChild(document.createTextNode(seg.replacement));
      sanitizedSpans[index] = span;
      sanitizedFragment.appendChild(span);
    } else if (seg.type === 'kept') {
      const cand = seg.candidate;
      const kIndex = seg.index;

      // Source kept mark
      const kMark = document.createElement('mark');
      kMark.className = 'k';
      kMark.dataset.k = String(kIndex);
      kMark.tabIndex = -1;
      kMark.setAttribute('role', 'button');
      kMark.setAttribute('aria-label', cand.reason);
      if (activeKeptIndex === kIndex) {
        kMark.classList.add('is-active');
      }
      kMark.appendChild(document.createTextNode(cand.raw.replace(/\r\n/g, '\n')));
      keptMarks[kIndex] = kMark;
      sourceFragment.appendChild(kMark);

      // In sanitized pane, kept candidate remains as text node
      sanitizedFragment.appendChild(document.createTextNode(cand.raw.replace(/\r\n/g, '\n')));
    }
  }

  // Clear previous contents without innerHTML
  while (sourceContainer.firstChild) {
    sourceContainer.removeChild(sourceContainer.firstChild);
  }
  while (sanitizedContainer.firstChild) {
    sanitizedContainer.removeChild(sanitizedContainer.firstChild);
  }

  sourceContainer.appendChild(sourceFragment);
  sanitizedContainer.appendChild(sanitizedFragment);

  return {
    sourceMarks,
    sanitizedSpans,
    keptMarks,
  };
}
