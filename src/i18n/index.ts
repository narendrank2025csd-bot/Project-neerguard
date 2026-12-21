import type { SupportedLocale } from '../../shared/enums.ts';
import en from './en.json';
import ta from './ta.json';

export type Messages = typeof en;

const dictionaries: Record<SupportedLocale, Messages> = {
  en,
  ta,
};

export function getMessages(locale: SupportedLocale): Messages {
  return dictionaries[locale];
}
