import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { IT, defaultLang, touchLabel, translate } from './i18n';

// Every t('...') literal in the UI must have an Italian translation,
// so a new English string cannot ship untranslated by accident.
function uiSources(): string {
  const dir = join(__dirname, '..', 'ui');
  return readdirSync(dir)
    .filter((f) => f.endsWith('.tsx'))
    .map((f) => readFileSync(join(dir, f), 'utf8'))
    .join('\n');
}

function tLiterals(source: string): string[] {
  const keys = new Set<string>();
  const re = /\bt\(\s*'((?:[^'\\]|\\.)*)'|\bt\(\s*"((?:[^"\\]|\\.)*)"/g;
  for (const m of source.matchAll(re)) {
    const raw = m[1] ?? m[2];
    keys.add(
      raw
        .replace(/\\n/g, '\n')
        .replace(/\\'/g, "'")
        .replace(/\\"/g, '"')
        .replace(/\\\\/g, '\\'),
    );
  }
  return [...keys];
}

describe('i18n', () => {
  it('every UI string has an Italian translation', () => {
    const missing = tLiterals(uiSources()).filter((k) => !(k in IT));
    expect(missing).toEqual([]);
  });

  it('stored choice wins, Italian browser defaults to Italian', () => {
    expect(defaultLang('en', 'it-IT')).toBe('en');
    expect(defaultLang('it', 'en-US')).toBe('it');
    expect(defaultLang(null, 'it-IT')).toBe('it');
    expect(defaultLang(null, 'en-GB')).toBe('en');
    expect(defaultLang('bogus', undefined)).toBe('en');
  });

  it('translates with placeholders and falls back to English', () => {
    expect(translate('en', 'Rally {n}', { n: 4 })).toBe('Rally 4');
    expect(translate('it', 'no such key {n}', { n: 1 })).toBe('no such key 1');
  });

  it('touch labels follow display language, stored data unchanged', () => {
    expect(touchLabel('en', 'battuta')).toBe('serve');
    expect(touchLabel('it', 'battuta')).toBe('battuta');
    expect(touchLabel('en', 'unknown')).toBe('unknown');
  });
});
