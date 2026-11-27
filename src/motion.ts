const prefersReducedMotion = (): boolean =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Replays the left-to-right wipe on every replacement, staggered by reading order. */
export function revealReplacements(container: HTMLElement, spans: HTMLElement[]): void {
  if (prefersReducedMotion()) return;
  container.classList.remove('is-revealing');
  spans.forEach((span, i) => span.style.setProperty('--d', `${Math.min(i * 14, 420)}ms`));
  void container.offsetWidth;
  container.classList.add('is-revealing');
  window.setTimeout(() => container.classList.remove('is-revealing'), 900);
}

/** Presses the "Sanitized" stamp onto the output pane after a download. */
export function pressStamp(stamp: HTMLElement): void {
  if (prefersReducedMotion()) return;
  stamp.classList.remove('is-stamped');
  void stamp.offsetWidth;
  stamp.classList.add('is-stamped');
}

/** Sets each ledger bar to its share of the largest count. */
export function setLedgerShares(buttons: HTMLElement[], counts: Record<string, number>): void {
  const max = Math.max(1, ...buttons.map((b) => counts[b.dataset.type ?? ''] ?? 0));
  for (const btn of buttons) {
    const share = (counts[btn.dataset.type ?? ''] ?? 0) / max;
    btn.style.setProperty('--share', share.toFixed(3));
  }
}

interface LinkElements {
  layer: SVGSVGElement;
  path: SVGPathElement;
  start: SVGCircleElement;
  end: SVGCircleElement;
  sourcePane: HTMLElement;
  outputPane: HTMLElement;
}

/**
 * Draws a curve across the gap between the panes, at the height of the active
 * original on the left and its replacement on the right. It follows both panes
 * as they scroll and hides itself when the panes are stacked.
 */
export class LinkLine {
  private source: HTMLElement | null = null;
  private output: HTMLElement | null = null;
  private frame = 0;

  constructor(
    private readonly root: HTMLElement,
    private readonly el: LinkElements,
  ) {
    const schedule = () => this.schedule();
    el.sourcePane
      .querySelector('.pane-body')
      ?.addEventListener('scroll', schedule, { passive: true });
    el.outputPane
      .querySelector('.pane-body')
      ?.addEventListener('scroll', schedule, { passive: true });
    new ResizeObserver(schedule).observe(root);
    this.hide();
  }

  connect(source: HTMLElement | undefined, output: HTMLElement | undefined): void {
    const changed = source !== this.source || output !== this.output;
    this.source = source ?? null;
    this.output = output ?? null;
    this.draw(changed);
  }

  clear(): void {
    this.source = null;
    this.output = null;
    this.hide();
  }

  private schedule(): void {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.draw(false);
    });
  }

  private hide(): void {
    this.el.layer.classList.add('is-hidden');
  }

  private draw(animate: boolean): void {
    const { source, output } = this;
    if (!source?.isConnected || !output?.isConnected) return this.hide();

    const s = source.getClientRects()[0];
    const o = output.getClientRects()[0];
    const left = this.el.sourcePane.getBoundingClientRect();
    const right = this.el.outputPane.getBoundingClientRect();
    if (!s || !o || left.right >= right.left) return this.hide();

    const leftBody = this.el.sourcePane.querySelector('.pane-body')!.getBoundingClientRect();
    const rightBody = this.el.outputPane.querySelector('.pane-body')!.getBoundingClientRect();
    const box = this.root.getBoundingClientRect();
    const clamp = (y: number, r: DOMRect) => Math.min(Math.max(y, r.top + 10), r.bottom - 10);

    const y1Raw = s.top + s.height / 2;
    const y2Raw = o.top + o.height / 2;
    const inView1 = y1Raw >= leftBody.top && y1Raw <= leftBody.bottom;
    const inView2 = y2Raw >= rightBody.top && y2Raw <= rightBody.bottom;

    const x1 = left.right - box.left;
    const x2 = right.left - box.left;
    const y1 = clamp(y1Raw, leftBody) - box.top;
    const y2 = clamp(y2Raw, rightBody) - box.top;
    const bend = (x2 - x1) * 0.6;

    this.el.path.setAttribute(
      'd',
      `M${x1} ${y1} C${x1 + bend} ${y1} ${x2 - bend} ${y2} ${x2} ${y2}`,
    );
    this.el.start.setAttribute('cx', String(x1));
    this.el.start.setAttribute('cy', String(y1));
    this.el.end.setAttribute('cx', String(x2));
    this.el.end.setAttribute('cy', String(y2));
    this.el.start.style.opacity = inView1 ? '1' : '0.35';
    this.el.end.style.opacity = inView2 ? '1' : '0.35';
    this.el.layer.classList.remove('is-hidden');

    if (animate && !prefersReducedMotion()) {
      const length = this.el.path.getTotalLength();
      this.el.path.animate(
        [
          { strokeDasharray: `${length}`, strokeDashoffset: `${length}` },
          { strokeDasharray: `${length}`, strokeDashoffset: '0' },
        ],
        { duration: 380, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' },
      );
    }
  }
}
