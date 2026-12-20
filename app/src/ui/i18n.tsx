import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  LANG_STORAGE_KEY,
  defaultLang,
  translate,
  type Lang,
} from '../core/i18n';

// Language context + flag picker. Flags are inline SVG: flag emoji do
// not render on Windows and many Linux setups, SVG renders everywhere.

interface I18n {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: (source: string, vars?: Record<string, string | number>) => string;
}

const Ctx = createContext<I18n>({
  lang: 'en',
  setLang: () => {},
  t: (source, vars) => translate('en', source, vars),
});

export function useI18n(): I18n {
  return useContext(Ctx);
}

function initialLang(): Lang {
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(LANG_STORAGE_KEY);
  } catch {
    /* storage unavailable: fall back to browser language */
  }
  return defaultLang(stored, typeof navigator !== 'undefined' ? navigator.language : undefined);
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(initialLang);
  const setLang = useCallback((next: Lang) => {
    setLangState(next);
    try {
      localStorage.setItem(LANG_STORAGE_KEY, next);
    } catch {
      /* session-only choice */
    }
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  const t = useCallback(
    (source: string, vars?: Record<string, string | number>) => translate(lang, source, vars),
    [lang],
  );
  return <Ctx.Provider value={{ lang, setLang, t }}>{children}</Ctx.Provider>;
}

export function Flag({ lang }: { lang: Lang }) {
  if (lang === 'it') {
    return (
      <svg className="flag" viewBox="0 0 24 16" aria-hidden="true">
        <rect width="8" height="16" fill="#009246" />
        <rect x="8" width="8" height="16" fill="#f4f5f0" />
        <rect x="16" width="8" height="16" fill="#ce2b37" />
      </svg>
    );
  }
  // Simplified Union Jack: blue field, white/red crosses and diagonals.
  return (
    <svg className="flag" viewBox="0 0 24 16" aria-hidden="true">
      <rect width="24" height="16" fill="#012169" />
      <path d="M0 0 L24 16 M24 0 L0 16" stroke="#fff" strokeWidth="3" />
      <path d="M0 0 L24 16 M24 0 L0 16" stroke="#c8102e" strokeWidth="1.2" />
      <path d="M12 0 V16 M0 8 H24" stroke="#fff" strokeWidth="5" />
      <path d="M12 0 V16 M0 8 H24" stroke="#c8102e" strokeWidth="3" />
    </svg>
  );
}

const OPTIONS: { lang: Lang; name: string }[] = [
  { lang: 'it', name: 'Italiano' },
  { lang: 'en', name: 'English' },
];

/** Current flag button; pressing it opens the language menu. */
export function LanguagePicker() {
  const { lang, setLang, t } = useI18n();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="lang-picker" ref={ref}>
      <button
        type="button"
        className="lang-current"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t('Language')}
        title={t('Language')}
        onClick={() => setOpen((v) => !v)}
      >
        <Flag lang={lang} />
        <span aria-hidden="true">▾</span>
      </button>
      {open && (
        <div className="lang-menu" role="menu">
          {OPTIONS.map((o) => (
            <button
              key={o.lang}
              type="button"
              role="menuitemradio"
              aria-checked={lang === o.lang}
              className={lang === o.lang ? 'selected' : ''}
              onClick={() => {
                setLang(o.lang);
                setOpen(false);
              }}
            >
              <Flag lang={o.lang} /> {o.name}
              {lang === o.lang ? ' ✓' : ''}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
