export type ThemeChoice = 'system' | 'light' | 'dark';

const STORAGE_KEY = 'scrim-theme';
const CHOICES: ThemeChoice[] = ['system', 'light', 'dark'];

export function readStoredTheme(): ThemeChoice {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return stored === 'light' || stored === 'dark' ? stored : 'system';
  } catch {
    return 'system';
  }
}

export function applyTheme(choice: ThemeChoice): void {
  const root = document.documentElement;
  // Swap palettes in one frame; hover transitions would otherwise fade each control separately.
  root.classList.add('theme-swap');
  if (choice === 'system') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', choice);
  void root.offsetWidth;
  requestAnimationFrame(() => root.classList.remove('theme-swap'));

  try {
    if (choice === 'system') window.localStorage.removeItem(STORAGE_KEY);
    else window.localStorage.setItem(STORAGE_KEY, choice);
  } catch {
    // A blocked store only means the choice lasts for this visit.
  }
}

/** Wires the three-way System / Paper / Carbon switch as an ARIA radio group. */
export function initThemeSwitch(group: HTMLElement): void {
  const buttons = CHOICES.map(
    (c) => group.querySelector<HTMLButtonElement>(`[data-theme-choice="${c}"]`)!,
  );

  const sync = (choice: ThemeChoice) => {
    buttons.forEach((btn, i) => {
      const on = CHOICES[i] === choice;
      btn.setAttribute('aria-checked', String(on));
      btn.tabIndex = on ? 0 : -1;
    });
  };

  const select = (choice: ThemeChoice, focus = false) => {
    applyTheme(choice);
    sync(choice);
    if (focus) buttons[CHOICES.indexOf(choice)].focus();
  };

  sync(readStoredTheme());

  buttons.forEach((btn, i) => {
    btn.addEventListener('click', () => select(CHOICES[i]));
    btn.addEventListener('keydown', (e) => {
      const step =
        e.key === 'ArrowRight' || e.key === 'ArrowDown'
          ? 1
          : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
            ? -1
            : 0;
      if (!step) return;
      e.preventDefault();
      select(CHOICES[(i + step + CHOICES.length) % CHOICES.length], true);
    });
  });
}
