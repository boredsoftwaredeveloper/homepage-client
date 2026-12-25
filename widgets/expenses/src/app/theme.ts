import { Injectable, computed, signal } from '@angular/core';

export type ThemeChoice = 'light' | 'dark' | 'auto';
const KEY = 'sw-theme';

/**
 * The portal picks with the `theme` attribute. "light" or "dark" is the portal's decision and always wins, so changing it
 * on the portal changes the widget. Left at "auto" (the default), the person's own choice in Profile applies, and
 * is remembered on this device; with no choice either, the widget follows the OS.
 */
@Injectable({ providedIn: 'root' })
export class Theme {
  /** What the host page asked for. */
  readonly fromHost = signal<ThemeChoice>('auto');
  private readonly saved = signal<ThemeChoice | null>(this.read());
  private readonly osDark = signal(false);
  /** null when the page has no portal design tokens. */
  private readonly portalDark = signal<boolean | null>(null);

  /** True when the portal has fixed the theme, so Profile can't override it. */
  readonly lockedByHost = computed(() => this.fromHost() !== 'auto');
  readonly choice = computed<ThemeChoice>(() => (this.lockedByHost() ? this.fromHost() : (this.saved() ?? 'auto')));
  readonly resolved = computed<'light' | 'dark'>(() => {
    const c = this.choice();
    if (c !== 'auto') return c;
    const portal = this.portalDark();
    return (portal ?? this.osDark()) ? 'dark' : 'light';
  });

  constructor() {
    if (typeof matchMedia === 'function') {
      const mq = matchMedia('(prefers-color-scheme: dark)');
      this.osDark.set(mq.matches);
      mq.addEventListener('change', (e) => this.osDark.set(e.matches));
    }
    this.followPortalClass();
  }

  set(choice: ThemeChoice): void {
    this.saved.set(choice);
    try {
      localStorage.setItem(KEY, choice);
    } catch {
      /* storage can be blocked by the host page; the choice still applies for this visit */
    }
  }

  /**
   * A portal that ships the design tokens (--color-bg) switches dark mode with a `dark` class on <html>. In that case that
   * class, not the OS, says what "auto" means, so the widget's surfaces and the inherited tokens always agree.
   */
  private followPortalClass(): void {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    const sync = () => {
      const portal = getComputedStyle(root).getPropertyValue('--color-bg').trim() !== '';
      this.portalDark.set(portal ? root.classList.contains('dark') : null);
    };
    sync();
    new MutationObserver(sync).observe(root, { attributes: true, attributeFilter: ['class'] });
  }

  private read(): ThemeChoice | null {
    try {
      const v = localStorage.getItem(KEY);
      return v === 'light' || v === 'dark' || v === 'auto' ? v : null;
    } catch {
      return null;
    }
  }
}
