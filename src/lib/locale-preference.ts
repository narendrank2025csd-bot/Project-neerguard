import { SUPPORTED_LOCALES, type SupportedLocale } from '../../shared/enums.ts';

/**
 * Persists only the non-sensitive UI language preference ('en' | 'ta').
 * Authentication tokens and sensitive user data are never persisted in browser storage.
 */
const LOCALE_PREFERENCE_KEY = 'neerguard_locale';

function isSupportedLocale(value: string | null): value is SupportedLocale {
  return value !== null && (SUPPORTED_LOCALES as readonly string[]).includes(value);
}

export function readLocalePreference(): SupportedLocale {
  if (typeof window === 'undefined') {
    return 'en';
  }
  try {
    const stored = window.localStorage.getItem(LOCALE_PREFERENCE_KEY);
    return isSupportedLocale(stored) ? stored : 'en';
  } catch (error) {
    console.warn('Unable to read locale preference:', error instanceof Error ? error.message : error);
    return 'en';
  }
}

export function writeLocalePreference(locale: SupportedLocale): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage.setItem(LOCALE_PREFERENCE_KEY, locale);
  } catch (error) {
    console.warn('Unable to save locale preference:', error instanceof Error ? error.message : error);
  }
}
