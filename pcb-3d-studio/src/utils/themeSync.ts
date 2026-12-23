export const THEME_STORAGE_KEY = 'dla-milspec-theme-v1';

export type PcbThemeMode = 'light' | 'dark';

export function resolvePcbThemeMode(pref: string | null | undefined, prefersDark = true): PcbThemeMode {
  const norm = String(pref || 'system').trim().toLowerCase();
  if (norm === 'light' || norm === 'parchment') return 'light';
  if (norm === 'dark' || norm === 'orbital' || norm === 'console' || norm === 'contrast') return 'dark';
  return prefersDark ? 'dark' : 'light';
}

export function getSystemPrefersDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function readStoredThemePref(): string {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(THEME_STORAGE_KEY) || 'system';
    }
  } catch {
    // ignore storage errors
  }
  return 'system';
}

export function applyPcbTheme(pref?: string | null): PcbThemeMode {
  const mode = resolvePcbThemeMode(pref ?? readStoredThemePref(), getSystemPrefersDark());
  if (typeof document !== 'undefined' && document.documentElement) {
    const root = document.documentElement;
    root.dataset.theme = mode;
    root.classList.toggle('dark', mode === 'dark');
    root.style.colorScheme = mode;
  }
  return mode;
}

export function togglePcbTheme(): PcbThemeMode {
  const currentMode =
    typeof document !== 'undefined' && document.documentElement?.dataset.theme === 'light'
      ? 'light'
      : resolvePcbThemeMode(readStoredThemePref(), getSystemPrefersDark());
  const nextMode: PcbThemeMode = currentMode === 'dark' ? 'light' : 'dark';
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(THEME_STORAGE_KEY, nextMode);
    }
  } catch {
    // ignore storage errors
  }
  return applyPcbTheme(nextMode);
}

export function subscribeToThemeSync(onModeChange: (mode: PcbThemeMode) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const onStorage = (e: StorageEvent) => {
    if (e.key === THEME_STORAGE_KEY || e.key === null) {
      onModeChange(applyPcbTheme(e.newValue));
    }
  };
  const mq = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  const onMedia = () => {
    if (resolvePcbThemeMode(readStoredThemePref(), true) !== resolvePcbThemeMode(readStoredThemePref(), false)) {
      onModeChange(applyPcbTheme('system'));
    }
  };
  window.addEventListener('storage', onStorage);
  mq?.addEventListener?.('change', onMedia);
  return () => {
    window.removeEventListener('storage', onStorage);
    mq?.removeEventListener?.('change', onMedia);
  };
}
