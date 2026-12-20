// Bilingual IT/EN interface. English is the source language: UI code
// writes t('Mark the rallies') and the Italian dictionary, keyed by
// that exact English string, supplies the translation. Missing keys
// fall back to English (and the completeness test fails, so they do
// not ship). Templates use {name} placeholders filled from vars.
// Exported files (data.json, DVW, CSV) are never translated.

import { IT_APP } from './i18nItApp';
import { IT_CALIBRATION } from './i18nItCalibration';
import { IT_PROCESSING } from './i18nItProcessing';
import { IT_REST } from './i18nItRest';

export type Lang = 'it' | 'en';

export const LANG_STORAGE_KEY = 'vr3d-lang';

export const IT: Record<string, string> = {
  ...IT_APP,
  ...IT_CALIBRATION,
  ...IT_PROCESSING,
  ...IT_REST,
};

/** Stored choice wins; otherwise Italian browsers get Italian. */
export function defaultLang(stored: string | null, browserLang: string | undefined): Lang {
  if (stored === 'it' || stored === 'en') return stored;
  return browserLang?.toLowerCase().startsWith('it') ? 'it' : 'en';
}

export function translate(
  lang: Lang,
  source: string,
  vars?: Record<string, string | number>,
): string {
  let text = lang === 'it' ? (IT[source] ?? source) : source;
  if (vars) {
    for (const [name, value] of Object.entries(vars)) {
      text = text.split(`{${name}}`).join(String(value));
    }
  }
  return text;
}

// Touch labels stored in data.json are Italian (pipeline heritage);
// display maps them to the chosen language, data stays unchanged.
const TOUCH_LABELS: Record<string, { en: string; it: string }> = {
  battuta: { en: 'serve', it: 'battuta' },
  'battuta (stimata)': { en: 'serve (estimated)', it: 'battuta (stimata)' },
  ricezione: { en: 'reception', it: 'ricezione' },
  'ricezione (stimata)': { en: 'reception (estimated)', it: 'ricezione (stimata)' },
  alzata: { en: 'set', it: 'alzata' },
  attacco: { en: 'attack', it: 'attacco' },
  'attacco di seconda': { en: 'second-touch attack', it: 'attacco di seconda' },
  muro: { en: 'block', it: 'muro' },
  difesa: { en: 'dig', it: 'difesa' },
  'pallonetto/free ball': { en: 'tip / free ball', it: 'pallonetto/free ball' },
  tocco: { en: 'touch', it: 'tocco' },
  'tocco (stimato)': { en: 'touch (estimated)', it: 'tocco (stimato)' },
  'a terra': { en: 'ball down', it: 'a terra' },
  'palla persa di vista': { en: 'ball lost from view', it: 'palla persa di vista' },
};

export function touchLabel(lang: Lang, stored: string): string {
  return TOUCH_LABELS[stored]?.[lang] ?? stored;
}
