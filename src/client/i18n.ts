import { useCallback, useState } from 'react';

/**
 * UI language for Deep Thread. Only interface labels are translated;
 * comment bodies and clue texts are the excavated artifacts and always
 * stay in English. Default is English (the hackathon judging language).
 */

export type Lang = 'en' | 'ja';

const STORAGE_KEY = 'deep-thread-lang';

export type Strings = {
  // Splash
  todaysSite: string;
  mockSite: string;
  siteLoadFailed: string;
  preparingSite: string;
  youDugToday: (grid: string, score: number) => string;
  rankSuffix: (rank: number) => string;
  diggersFinished: (count: number) => string;
  yourRankYesterday: (rank: number) => string;
  diggingAs: (username: string) => string;
  oneDigPerDay: string;
  seeResults: string;
  startDigging: string;
  // Game screen
  preparingDigSite: string;
  siteStillPreparing: string;
  mockSiteSuffix: string;
  layerLabel: (layer: number) => string;
  youAreHere: string;
  layerOfTotal: (layer: number, total: number) => string;
  scoreLabel: (score: number) => string;
  readClues: string;
  digHere: string;
  seeTheReport: string;
  digDeeper: string;
  positionNames: readonly [string, string, string];
  yourDig: string;
  emptyBody: string;
  // Help modal
  howToPlay: string;
  helpSite: string;
  helpPick: string;
  helpPoints: string;
  helpOnce: string;
  backToDig: string;
  // Result screen
  reportTitle: string;
  total: string;
  shareReport: string;
  reportCopied: string;
  visitThread: string;
  comeBackTomorrow: string;
  // Leaderboard
  leaderboardTitle: string;
  noFinishedDigs: string;
  yourRankToday: (rank: number) => string;
  // Errors (useGame)
  loadError: string;
  digError: string;
};

const en: Strings = {
  todaysSite: "Today's site:",
  mockSite: 'MOCK SITE (offline fallback)',
  siteLoadFailed: 'Today’s site could not be loaded.',
  preparingSite: 'Preparing today’s site…',
  youDugToday: (grid, score) => `You dug today: ${grid} ${score} pts`,
  rankSuffix: (rank) => ` · #${rank}`,
  diggersFinished: (count) => `${count} diggers finished today`,
  yourRankYesterday: (rank) => ` · your rank yesterday: #${rank}`,
  diggingAs: (username) => `Digging as u/${username}`,
  oneDigPerDay: 'One dig per day',
  seeResults: 'See today’s results',
  startDigging: 'Start digging',
  preparingDigSite: 'Preparing today’s dig site…',
  siteStillPreparing: "Today's site is still being prepared. Please come back in a little while.",
  mockSiteSuffix: ' · MOCK SITE (offline fallback)',
  layerLabel: (layer) => `Layer ${layer}`,
  youAreHere: 'You are here',
  layerOfTotal: (layer, total) => `Layer ${layer} / ${total}`,
  scoreLabel: (score) => `Score: ${score} pts`,
  readClues: 'Read the clues and choose where to dig.',
  digHere: 'Dig here ⛏️',
  seeTheReport: 'See the report',
  digDeeper: 'Dig deeper',
  positionNames: ['Left', 'Center', 'Right'],
  yourDig: ' — your dig',
  emptyBody: '(empty)',
  howToPlay: 'How to play',
  helpSite: "Today's site is one real Reddit thread. Its comments are the strata.",
  helpPick: "Each layer, pick 1 of 3 spots to dig. The clues come from the comments' real metadata.",
  helpPoints:
    "Points come from the comment you unearth: its karma (log scale, measured against the site's top comment), the layer's depth, and a +15 fossil bonus for the post author's own reply.",
  helpOnce: 'One dig per day. Everyone digs the same site.',
  backToDig: 'Back to the dig',
  reportTitle: 'Excavation report',
  total: 'Total',
  shareReport: 'Share report',
  reportCopied: 'Excavation report copied',
  visitThread: 'Visit the original thread',
  comeBackTomorrow: 'Come back tomorrow for a new site.',
  leaderboardTitle: "Today's leaderboard",
  noFinishedDigs: 'No finished digs yet today.',
  yourRankToday: (rank) => `Your rank today: #${rank}`,
  loadError: 'Could not load today’s dig site. Please try again later.',
  digError: 'That dig did not go through. Please try again.',
};

const ja: Strings = {
  todaysSite: '今日の発掘現場:',
  mockSite: 'モック現場(オフライン用フォールバック)',
  siteLoadFailed: '今日の現場を読み込めませんでした。',
  preparingSite: '今日の現場を準備中…',
  youDugToday: (grid, score) => `今日の発掘結果: ${grid} ${score} pts`,
  rankSuffix: (rank) => ` · #${rank}`,
  diggersFinished: (count) => `今日は ${count} 人が発掘を終えています`,
  yourRankYesterday: (rank) => ` · 昨日の順位: #${rank}`,
  diggingAs: (username) => `u/${username} として発掘中`,
  oneDigPerDay: '発掘は1日1回まで',
  seeResults: '今日の結果を見る',
  startDigging: '発掘をはじめる',
  preparingDigSite: '今日の発掘現場を準備中…',
  siteStillPreparing: '今日の現場はまだ準備中です。少ししてから戻ってきてください。',
  mockSiteSuffix: ' · モック現場(オフライン用)',
  layerLabel: (layer) => `第${layer}層`,
  youAreHere: '現在地',
  layerOfTotal: (layer, total) => `第${layer}層 / 全${total}層`,
  scoreLabel: (score) => `スコア: ${score} pts`,
  readClues: 'ヒントを読んで、掘る場所を選んでください。',
  digHere: 'ここを掘る ⛏️',
  seeTheReport: 'レポートを見る',
  digDeeper: 'もっと深く掘る',
  positionNames: ['左', '中央', '右'],
  yourDig: ' — あなたの発掘',
  emptyBody: '(空)',
  howToPlay: '遊び方',
  helpSite: '今日の現場は、本物の Reddit スレッド1本。そのコメントが地層になっています。',
  helpPick: '各層で、3つのスポットから1つを選んで掘ります。ヒントはコメントの実メタデータから作られます。',
  helpPoints:
    '得点は掘り当てたコメントで決まります。karma(対数スケール、その日の現場のトップコメントが基準)、層の深さ、そして投稿者本人の返信への化石ボーナス +15 です。',
  helpOnce: '発掘は1日1回。全員が同じ現場を掘ります。',
  backToDig: '発掘に戻る',
  reportTitle: '発掘レポート',
  total: '合計',
  shareReport: 'レポートを共有',
  reportCopied: '発掘レポートをコピーしました',
  visitThread: '元のスレッドを見る',
  comeBackTomorrow: '明日また新しい現場でお会いしましょう。',
  leaderboardTitle: '今日のリーダーボード',
  noFinishedDigs: '今日はまだ誰も掘り終えていません。',
  yourRankToday: (rank) => `今日の順位: #${rank}`,
  loadError: '今日の発掘現場を読み込めませんでした。しばらくしてからもう一度お試しください。',
  digError: '発掘が完了しませんでした。もう一度お試しください。',
};

export const STRINGS: Record<Lang, Strings> = { en, ja };

const readStoredLang = (): Lang => {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === 'ja' ? 'ja' : 'en';
  } catch {
    return 'en';
  }
};

/** Current UI language, persisted in localStorage across reloads. */
export const useLang = (): { lang: Lang; setLang: (lang: Lang) => void } => {
  const [lang, setLangState] = useState<Lang>(readStoredLang);

  const setLang = useCallback((next: Lang) => {
    setLangState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Storage unavailable (private mode etc.) — the in-memory choice still applies.
    }
  }, []);

  return { lang, setLang };
};
