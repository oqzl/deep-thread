import './index.css';

import { context, requestExpandedMode } from '@devvit/web/client';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { InitResponse } from '../shared/api';
import { STRINGS, useLang } from './i18n';
import { LangToggle } from './LangToggle';

export const Splash = () => {
  const [init, setInit] = useState<InitResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const { lang, setLang } = useLang();
  const s = STRINGS[lang];

  useEffect(() => {
    const load = async () => {
      try {
        const res = await fetch('/api/init');
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data: InitResponse = await res.json();
        if (data.type !== 'init') throw new Error('Unexpected response');
        setInit(data);
      } catch (err) {
        console.error('Failed to load Deep Thread splash', err);
        setFailed(true);
      }
    };
    void load();
  }, []);

  const site = init?.site ?? null;
  const played = init?.result ?? null;

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center gap-4 bg-white px-4 dark:bg-gray-900">
      <div className="absolute top-3 right-4">
        <LangToggle lang={lang} onChange={setLang} />
      </div>
      <div className="flex flex-col items-center gap-2 text-center">
        <div className="text-5xl">⛏️</div>
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Deep Thread</h1>
        {site ? (
          <>
            <p className="text-base text-gray-700 dark:text-gray-200">
              {s.todaysSite} <span className="font-semibold">r/{site.subredditName}</span> · {site.year}
            </p>
            <p className="max-w-sm text-sm text-gray-500 dark:text-gray-400">“{site.maskedTitle}”</p>
            {site.source === 'mock' && (
              <p className="text-xs font-semibold text-amber-600 dark:text-amber-400">
                {s.mockSite}
              </p>
            )}
          </>
        ) : (
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {failed ? s.siteLoadFailed : s.preparingSite}
          </p>
        )}
        {played ? (
          <p className="text-sm text-gray-600 dark:text-gray-300">
            {s.youDugToday(played.grid, played.totalScore)}
            {init?.myRank ? s.rankSuffix(init.myRank) : ''}
          </p>
        ) : (
          site && (
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {s.diggersFinished(init?.playerCount ?? 0)}
              {init?.yesterdayRank ? s.yourRankYesterday(init.yesterdayRank) : ''}
            </p>
          )
        )}
        <p className="text-xs text-gray-400 dark:text-gray-500">
          {context.username ? s.diggingAs(context.username) : s.oneDigPerDay}
        </p>
      </div>
      <button
        className="flex h-11 items-center justify-center rounded-full bg-[#d93900] px-6 font-semibold text-white transition-colors hover:bg-[#c23300] dark:bg-orange-600 dark:hover:bg-orange-700"
        onClick={(e) => requestExpandedMode(e.nativeEvent, 'game')}
      >
        {played ? s.seeResults : s.startDigging}
      </button>
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Splash />
  </StrictMode>
);
