import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { enUS, type TranslationDict, type TranslationKey } from './enUS';
import { zhCN } from './zhCN';

export type Locale = 'en' | 'zh';
export type ThemeMode = 'dark' | 'light';

export const LOCALE_STORAGE_KEY = 'ominix_console_locale';
export const THEME_STORAGE_KEY = 'ominix_console_theme';

const DICTS: Record<Locale, TranslationDict> = {
  en: enUS,
  zh: zhCN,
};

function detectInitialLocale(): Locale {
  try {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem(LOCALE_STORAGE_KEY) : null;
    if (saved === 'zh' || saved === 'zh-CN') return 'zh';
    if (saved === 'en' || saved === 'en-US') return 'en';
  } catch {
    // ignore storage restrictions
  }
  if (typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('zh')) {
    return 'zh';
  }
  return 'en';
}

function detectInitialTheme(): ThemeMode {
  try {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem(THEME_STORAGE_KEY) : null;
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // ignore storage restrictions
  }
  return 'dark';
}

export function formatTranslation(
  dict: TranslationDict,
  key: TranslationKey,
  vars?: Record<string, string | number>,
): string {
  let text: string = dict[key] ?? enUS[key] ?? key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      text = text.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
    }
  }
  return text;
}

export interface I18nContextValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  toggleLocale: () => void;
  theme: ThemeMode;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
  translateState: (raw: string) => string;
  translateTier: (tier: string) => string;
  translatePhase: (phase: string) => string;
  translateRole: (role: string) => string;
}

const STATE_KEY_MAP: Record<string, TranslationKey> = {
  ready: 'state.ready',
  loaded: 'state.ready',
  joining: 'state.joining',
  cordoned: 'state.cordoned',
  draining: 'state.draining',
  offline: 'state.offline',
  left: 'state.left',
  warming: 'state.warming',
  loading: 'state.warming',
  starting: 'state.warming',
  cold: 'state.cold',
  unloaded: 'state.unloaded',
  running: 'state.running',
  completed: 'state.completed',
  tool_wait: 'state.tool_wait',
  preempted: 'state.preempted',
  cancelled: 'state.cancelled',
  open: 'state.open',
  mitigating: 'state.mitigating',
  resolved: 'state.resolved',
  pending: 'state.pending',
  approved: 'state.approved',
  rejected: 'state.rejected',
  executed: 'state.executed',
  failed: 'state.failed',
  approval_required: 'state.approval_required',
  dry_run: 'state.dry_run',
  ok: 'state.ok',
  critical: 'state.critical',
  warning: 'state.warning',
  info: 'state.info',
};

const PHASE_KEY_MAP: Record<string, TranslationKey> = {
  detect: 'aiops.phase.detect',
  diagnose: 'aiops.phase.diagnose',
  plan: 'aiops.phase.plan',
  act: 'aiops.phase.act',
  propose: 'aiops.phase.act',
  verify: 'aiops.phase.verify',
  postmortem: 'aiops.phase.postmortem',
};

function translateStateFor(dict: TranslationDict, raw: string): string {
  const k = STATE_KEY_MAP[raw.toLowerCase()];
  return k ? formatTranslation(dict, k) : raw;
}

function translateTierFor(dict: TranslationDict, tier: string): string {
  if (tier === 'tier0_read_only') return formatTranslation(dict, 'tier.0');
  if (tier === 'tier1_self_heal') return formatTranslation(dict, 'tier.1');
  if (tier === 'tier2_approval_required') return formatTranslation(dict, 'tier.2');
  return tier;
}

function translatePhaseFor(dict: TranslationDict, phase: string): string {
  const k = PHASE_KEY_MAP[phase.toLowerCase()];
  return k ? formatTranslation(dict, k) : phase;
}

function translateRoleFor(dict: TranslationDict, role: string): string {
  if (role === 'origin_prefill') return formatTranslation(dict, 'role.origin_prefill');
  if (role === 'edge_decode') return formatTranslation(dict, 'role.edge_decode');
  if (role === 'colocated') return formatTranslation(dict, 'role.colocated');
  return role;
}

const defaultTranslate = (key: TranslationKey, vars?: Record<string, string | number>) =>
  formatTranslation(enUS, key, vars);

const FALLBACK_CONTEXT: I18nContextValue = {
  locale: 'en',
  setLocale: () => {},
  toggleLocale: () => {},
  theme: 'dark',
  setTheme: () => {},
  toggleTheme: () => {},
  t: defaultTranslate,
  translateState: (raw: string) => translateStateFor(enUS, raw),
  translateTier: (tier: string) => translateTierFor(enUS, tier),
  translatePhase: (phase: string) => translatePhaseFor(enUS, phase),
  translateRole: (role: string) => translateRoleFor(enUS, role),
};

const I18nContext = createContext<I18nContextValue>(FALLBACK_CONTEXT);

export interface I18nProviderProps {
  children: React.ReactNode;
  initialLocale?: Locale;
  initialTheme?: ThemeMode;
}

export const I18nProvider: React.FC<I18nProviderProps> = ({
  children,
  initialLocale,
  initialTheme,
}) => {
  const [locale, setLocaleState] = useState<Locale>(() => initialLocale ?? detectInitialLocale());
  const [theme, setThemeState] = useState<ThemeMode>(() => initialTheme ?? detectInitialTheme());

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    try {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  }, []);

  const toggleLocale = useCallback(() => {
    setLocaleState((prev) => {
      const next: Locale = prev === 'zh' ? 'en' : 'zh';
      try {
        window.localStorage.setItem(LOCALE_STORAGE_KEY, next);
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const setTheme = useCallback((next: ThemeMode) => {
    setThemeState(next);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => {
      const next: ThemeMode = prev === 'dark' ? 'light' : 'dark';
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.theme = theme;
      document.documentElement.classList.toggle('dark', theme === 'dark');
      document.documentElement.classList.toggle('light', theme === 'light');
    }
  }, [theme]);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = locale === 'zh' ? 'zh-CN' : 'en-US';
    }
  }, [locale]);

  const dict = DICTS[locale];

  const t = useCallback(
    (key: TranslationKey, vars?: Record<string, string | number>) =>
      formatTranslation(dict, key, vars),
    [dict],
  );

  const translateState = useCallback(
    (raw: string): string => translateStateFor(dict, raw),
    [dict],
  );

  const translateTier = useCallback(
    (tier: string): string => translateTierFor(dict, tier),
    [dict],
  );

  const translatePhase = useCallback(
    (phase: string): string => translatePhaseFor(dict, phase),
    [dict],
  );

  const translateRole = useCallback(
    (role: string): string => translateRoleFor(dict, role),
    [dict],
  );

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      setLocale,
      toggleLocale,
      theme,
      setTheme,
      toggleTheme,
      t,
      translateState,
      translateTier,
      translatePhase,
      translateRole,
    }),
    [
      locale,
      setLocale,
      toggleLocale,
      theme,
      setTheme,
      toggleTheme,
      t,
      translateState,
      translateTier,
      translatePhase,
      translateRole,
    ],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
};

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}

export type { TranslationKey };
