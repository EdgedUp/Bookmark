export const THEME_STORAGE_KEY = 'dla-milspec-theme-v1';

export type EcadThemeMode = 'light' | 'dark';

export function resolveEcadThemeMode(pref: string | null | undefined, prefersDark = true): EcadThemeMode {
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
    // ignore storage access issues
  }
  return 'system';
}

export function applyEcadTheme(pref?: string | null): EcadThemeMode {
  const mode = resolveEcadThemeMode(pref ?? readStoredThemePref(), getSystemPrefersDark());
  if (typeof document !== 'undefined' && document.documentElement) {
    const root = document.documentElement;
    root.dataset.theme = mode;
    root.classList.toggle('dark', mode === 'dark');
    root.style.colorScheme = mode;
  }
  return mode;
}

export function toggleEcadTheme(): EcadThemeMode {
  const currentMode =
    typeof document !== 'undefined' && document.documentElement?.dataset.theme === 'light'
      ? 'light'
      : resolveEcadThemeMode(readStoredThemePref(), getSystemPrefersDark());
  const nextMode: EcadThemeMode = currentMode === 'dark' ? 'light' : 'dark';
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(THEME_STORAGE_KEY, nextMode);
    }
  } catch {
    // ignore storage access issues
  }
  return applyEcadTheme(nextMode);
}

export function subscribeToThemeSync(onModeChange: (mode: EcadThemeMode) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const onStorage = (e: StorageEvent) => {
    if (e.key === THEME_STORAGE_KEY || e.key === null) {
      onModeChange(applyEcadTheme(e.newValue));
    }
  };
  const mq = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  const onMedia = () => {
    if (resolveEcadThemeMode(readStoredThemePref(), true) !== resolveEcadThemeMode(readStoredThemePref(), false)) {
      onModeChange(applyEcadTheme('system'));
    }
  };
  window.addEventListener('storage', onStorage);
  mq?.addEventListener?.('change', onMedia);
  return () => {
    window.removeEventListener('storage', onStorage);
    mq?.removeEventListener?.('change', onMedia);
  };
}
