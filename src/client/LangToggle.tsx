import type { Lang } from './i18n';

/** Small EN | 日本語 switch for UI labels. Comment bodies and clues stay English. */
export const LangToggle = ({
  lang,
  onChange,
}: {
  lang: Lang;
  onChange: (lang: Lang) => void;
}) => (
  <div className="flex items-center gap-1 text-xs text-gray-500 dark:text-gray-400">
    <button
      className={lang === 'en' ? 'font-bold text-gray-900 underline dark:text-gray-100' : ''}
      onClick={() => onChange('en')}
    >
      EN
    </button>
    <span aria-hidden="true">|</span>
    <button
      className={lang === 'ja' ? 'font-bold text-gray-900 underline dark:text-gray-100' : ''}
      onClick={() => onChange('ja')}
    >
      日本語
    </button>
  </div>
);
