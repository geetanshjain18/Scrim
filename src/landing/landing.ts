import { analyze } from '../engine/detect';
import { buildSegments, type RedactionMode } from '../engine/redact';
import type { Stage } from './stage';

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

let stage: Stage | null = null;

/* 3D stage ------------------------------------------------------------------
   Three.js is split into its own chunk and loaded after first paint, so the
   headline renders immediately and the page stays usable without WebGL. */
function startStage(): void {
  const container = document.getElementById('stage');
  if (!container) return;
  import('./stage')
    .then(({ createStage }) => createStage(container, reducedMotion))
    .then((s) => {
      stage = s;
      if (s) onScroll();
    })
    .catch(() => {
      // WebGL unavailable or failed: the static poster stays in place.
    });
}

/* Scroll-linked effects ---------------------------------------------------- */
const nav = document.getElementById('nav');
const hero = document.querySelector<HTMLElement>('.hero');

function onScroll(): void {
  const y = window.scrollY;
  nav?.classList.toggle('is-scrolled', y > 24);
  if (hero && stage) stage.setScroll(y / Math.max(hero.offsetHeight, 1));
}
window.addEventListener('scroll', onScroll, { passive: true });

/* Reveal on scroll --------------------------------------------------------- */
function setupReveals(): void {
  const items = document.querySelectorAll<HTMLElement>('[data-reveal]');
  if (reducedMotion || !('IntersectionObserver' in window)) {
    items.forEach((el) => el.classList.add('is-in'));
    return;
  }
  document.documentElement.classList.add('reveals-ready');
  const io = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const el = entry.target as HTMLElement;
        const siblings = el.parentElement ? Array.from(el.parentElement.children) : [];
        el.style.setProperty('--reveal-delay', `${Math.max(siblings.indexOf(el), 0) * 70}ms`);
        el.classList.add('is-in');
        el.querySelectorAll<HTMLElement>('[data-count]').forEach(countUp);
        io.unobserve(el);
      }
    },
    { rootMargin: '0px 0px -10% 0px', threshold: 0.15 },
  );
  items.forEach((el) => io.observe(el));
}

function countUp(el: HTMLElement): void {
  const target = Number(el.dataset.count ?? 0);
  if (reducedMotion || target === 0) return;
  const start = performance.now();
  const step = (now: number) => {
    const p = Math.min((now - start) / 900, 1);
    el.textContent = String(Math.round(target * (1 - Math.pow(1 - p, 3))));
    if (p < 1) requestAnimationFrame(step);
  };
  el.textContent = '0';
  requestAnimationFrame(step);
}

/* Live demo: the real engine on whatever the visitor types ------------------- */
function setupDemo(): void {
  const input = document.getElementById('demo-input') as HTMLTextAreaElement | null;
  const output = document.getElementById('demo-output');
  const meta = document.getElementById('demo-meta');
  const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-demo-mode]'));
  if (!input || !output || !meta) return;

  let mode: RedactionMode = 'pseudonym';
  let firstRender = true;

  const render = () => {
    const analysis = analyze(input.value);
    const fragment = document.createDocumentFragment();
    let delay = 0;
    for (const seg of buildSegments(analysis, mode)) {
      if (seg.type === 'text') {
        fragment.append(document.createTextNode(seg.text));
      } else if (seg.type === 'match') {
        const span = document.createElement('span');
        span.className = `r t-${seg.match.type}`;
        span.textContent = seg.replacement;
        if (!firstRender) span.style.setProperty('--d', `${Math.min((delay += 40), 400)}ms`);
        fragment.append(span);
      } else {
        const span = document.createElement('span');
        span.className = 'k';
        span.title = seg.candidate.reason;
        span.textContent = seg.candidate.raw;
        fragment.append(span);
      }
    }
    output.replaceChildren(fragment);
    if (!firstRender && !reducedMotion) {
      output.classList.remove('is-revealing');
      void output.offsetWidth;
      output.classList.add('is-revealing');
    }
    const kept = analysis.kept.length;
    meta.textContent = `${analysis.matches.length} replaced${kept ? ` · ${kept} kept` : ''}`;
  };

  let timer = 0;
  input.addEventListener('input', () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      firstRender = true;
      render();
    }, 100);
  });

  const select = (i: number, focus: boolean) => {
    buttons.forEach((b, j) => {
      b.setAttribute('aria-checked', String(i === j));
      b.tabIndex = i === j ? 0 : -1;
    });
    if (focus) buttons[i].focus();
    mode = buttons[i].dataset.demoMode as RedactionMode;
    firstRender = false;
    render();
  };
  buttons.forEach((b, i) => {
    b.addEventListener('click', () => select(i, false));
    b.addEventListener('keydown', (e) => {
      const step =
        e.key === 'ArrowRight' || e.key === 'ArrowDown'
          ? 1
          : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
            ? -1
            : 0;
      if (!step) return;
      e.preventDefault();
      select((i + step + buttons.length) % buttons.length, true);
    });
  });

  render();
}

/* Magnetic call-to-action: the button leans toward the cursor ---------------- */
function setupMagnet(): void {
  if (reducedMotion || !window.matchMedia('(hover: hover)').matches) return;
  document.querySelectorAll<HTMLElement>('.cta').forEach((btn) => {
    btn.addEventListener('pointermove', (e) => {
      const r = btn.getBoundingClientRect();
      const dx = (e.clientX - (r.left + r.width / 2)) / r.width;
      const dy = (e.clientY - (r.top + r.height / 2)) / r.height;
      btn.style.setProperty('--mx', `${(dx * 10).toFixed(1)}px`);
      btn.style.setProperty('--my', `${(dy * 8).toFixed(1)}px`);
      btn.style.setProperty('--fx', `${((dx + 0.5) * 100).toFixed(0)}%`);
    });
    btn.addEventListener('pointerleave', () => {
      btn.style.setProperty('--mx', '0px');
      btn.style.setProperty('--my', '0px');
    });
  });
}

/* Entering the workspace: curtain rises, camera dives, a redaction bar wipes. */
function setupEnter(): void {
  const wipe = document.getElementById('wipe');
  let leaving = false;

  document.querySelectorAll<HTMLAnchorElement>('a[data-enter]').forEach((link) => {
    link.addEventListener('click', async (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0 || leaving) return;
      e.preventDefault();
      leaving = true;
      const href = link.href;

      if (reducedMotion) {
        window.location.assign(href);
        return;
      }

      document.body.classList.add('is-leaving');
      const heroVisible = !!hero && hero.getBoundingClientRect().bottom > window.innerHeight * 0.4;
      if (stage && heroVisible) await stage.playExit();

      try {
        window.sessionStorage.setItem('scrim-arrive', '1');
      } catch {
        // Without session storage the workspace just appears without the wipe.
      }
      wipe?.classList.add('is-in');
      window.setTimeout(() => window.location.assign(href), 480);
    });
  });

  // Coming back with the browser's back button restores the page from cache.
  window.addEventListener('pageshow', (e) => {
    if (!e.persisted) return;
    leaving = false;
    document.body.classList.remove('is-leaving');
    wipe?.classList.remove('is-in');
    if (stage) {
      // The curtain was raised and the camera zoomed in: rebuild the scene fresh.
      stage.dispose();
      document.querySelector('#stage .stage-canvas')?.remove();
      stage = null;
      startStage();
    }
  });
}

setupReveals();
setupDemo();
setupMagnet();
setupEnter();
onScroll();

// Start the 3D scene once the page has loaded and the main thread is idle.
const startWhenIdle = () => {
  if (typeof window.requestIdleCallback === 'function')
    window.requestIdleCallback(startStage, { timeout: 1500 });
  else window.setTimeout(startStage, 200);
};
if (document.readyState === 'complete') startWhenIdle();
else window.addEventListener('load', startWhenIdle, { once: true });
