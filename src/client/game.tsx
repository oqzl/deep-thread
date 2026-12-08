import './index.css';

import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { navigateTo, showToast } from '@devvit/web/client';
import { useGame, type GameState } from './hooks/useGame';
import { STRINGS, type Strings } from './i18n';
import { LangToggle } from './LangToggle';
import type { LeaderboardEntry, PlayResult, RevealedSpot } from '../shared/types';

const LAYER_COLORS = ['#d9a441', '#b97e2f', '#96621f', '#74491a', '#54330f'] as const;

const Help = ({ s, onClose }: { s: Strings; onClose: () => void }) => (
  <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/50 p-4">
    <div className="w-full max-w-md rounded-2xl bg-white p-5 dark:bg-gray-900">
      <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100">{s.howToPlay}</h2>
      <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-gray-700 dark:text-gray-300">
        <li>{s.helpSite}</li>
        <li>{s.helpPick}</li>
        <li>{s.helpPoints}</li>
        <li>{s.helpOnce}</li>
      </ul>
      <button
        className="mt-4 w-full rounded-full bg-[#d93900] px-4 py-2 font-semibold text-white hover:bg-[#c23300]"
        onClick={onClose}
      >
        {s.backToDig}
      </button>
    </div>
  </div>
);

const Leaderboard = ({
  entries,
  myUsername,
  myRank,
  s,
}: {
  entries: LeaderboardEntry[];
  myUsername: string;
  myRank: number | null;
  s: Strings;
}) => (
  <div className="w-full max-w-md">
    <h3 className="text-sm font-bold tracking-wide text-gray-500 uppercase dark:text-gray-400">
      {s.leaderboardTitle}
    </h3>
    {entries.length === 0 ? (
      <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">{s.noFinishedDigs}</p>
    ) : (
      <ol className="mt-2 divide-y divide-gray-200 rounded-xl border border-gray-200 dark:divide-gray-700 dark:border-gray-700">
        {entries.map((entry) => (
          <li
            key={entry.username}
            className={`flex items-center justify-between px-3 py-2 text-sm ${
              entry.username === myUsername
                ? 'bg-orange-50 font-bold dark:bg-orange-950'
                : ''
            }`}
          >
            <span className="text-gray-800 dark:text-gray-100">
              {entry.rank}. u/{entry.username}
            </span>
            <span className="text-gray-600 dark:text-gray-300">{entry.score} pts</span>
          </li>
        ))}
      </ol>
    )}
    {myRank !== null && (
      <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">{s.yourRankToday(myRank)}</p>
    )}
  </div>
);

/** Playtest-only debug menu: site internals, the day's answers, reset / re-fetch. */
const DebugPanel = ({ game }: { game: GameState }) => {
  const [open, setOpen] = useState(false);
  if (!game.init?.canDebug) return null;
  const d = game.debug;

  return (
    <div className="mx-auto mt-6 w-full max-w-xl rounded-xl border border-dashed border-gray-400 px-4 py-3 text-left dark:border-gray-500">
      <button
        className="text-sm font-bold text-gray-700 dark:text-gray-200"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) void game.loadDebug();
        }}
      >
        🛠 Debug (playtest only) {open ? '▲' : '▼'}
      </button>
      {open &&
        (d ? (
          <div className="mt-2 space-y-2 text-xs text-gray-700 dark:text-gray-300">
            <p>
              Site: <b>{d.source}</b> · r/{d.subredditName} · {d.commentCount} comments · top karma{' '}
              {d.maxScore}
            </p>
            <p>Post: {d.postTitle}</p>
            <p>
              My play: {d.myFinished ? `finished — ${d.myScore} pts` : 'not finished'}
            </p>
            <table className="w-full">
              <thead>
                <tr className="text-left">
                  <th className="py-1">Layer</th>
                  <th>Left</th>
                  <th>Center</th>
                  <th>Right</th>
                </tr>
              </thead>
              <tbody>
                {[1, 2, 3, 4, 5].map((layer) => (
                  <tr key={layer} className="border-t border-gray-200 dark:border-gray-700">
                    <td className="py-1 font-semibold">{layer}</td>
                    {[0, 1, 2].map((position) => {
                      const spot = d.spots.find((s) => s.layer === layer && s.position === position);
                      return (
                        <td key={position} className="py-1">
                          {spot ? `${spot.score} karma → ${spot.points} pts${spot.isOP ? ' 🦴' : ''}` : '—'}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                className="rounded-full border border-gray-400 px-3 py-1 font-semibold"
                onClick={() => void game.resetPlay()}
              >
                Reset my play
              </button>
              <button
                className="rounded-full border border-gray-400 px-3 py-1 font-semibold"
                onClick={() => void game.refetchSite()}
              >
                Re-fetch today's site
              </button>
            </div>
          </div>
        ) : (
          <p className="mt-2 text-xs text-gray-500">Loading debug info…</p>
        ))}
    </div>
  );
};

const ResultScreen = ({
  result,
  leaderboard,
  myRank,
  permalink,
  isMock,
  s,
}: {
  result: PlayResult;
  leaderboard: LeaderboardEntry[];
  myRank: number | null;
  permalink: string;
  isMock: boolean;
  s: Strings;
}) => {
  // The shared report itself stays in English — it is posted for the
  // (English-speaking) community; only the surrounding UI is translated.
  const shareText = `⛏️ Deep Thread ${result.date}\n${result.grid} ${result.totalScore} pts`;
  const share = async () => {
    try {
      await navigator.clipboard.writeText(shareText);
      showToast(s.reportCopied);
    } catch {
      showToast(shareText);
    }
  };

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-xl flex-col items-center gap-5 px-4 py-6">
      <h2 className="text-2xl font-bold text-gray-900 dark:text-gray-100">{s.reportTitle}</h2>
      <div className="text-center">
        <div className="text-4xl tracking-widest">{result.grid}</div>
        <div className="mt-2 text-3xl font-bold text-gray-900 dark:text-gray-100">
          {result.totalScore} pts
        </div>
      </div>

      <table className="w-full max-w-md text-sm">
        <tbody>
          {result.layers.map((layer) => {
            const chosen = layer.revealed[layer.chosenPosition];
            return (
              <tr key={layer.layer} className="border-b border-gray-200 dark:border-gray-700">
                <td className="py-2 pr-2 text-left text-gray-700 dark:text-gray-200">
                  {s.layerLabel(layer.layer)} {layer.grade}
                </td>
                <td className="py-2 pr-2 text-left text-gray-500 dark:text-gray-400">
                  {chosen ? `u/${chosen.authorName}` : ''}
                  {chosen?.isOP ? ' (OP)' : ''}
                </td>
                <td className="py-2 text-right font-semibold text-gray-900 dark:text-gray-100">
                  {layer.points} pts
                </td>
              </tr>
            );
          })}
          <tr>
            <td className="py-2 text-left font-bold text-gray-900 dark:text-gray-100" colSpan={2}>
              {s.total}
            </td>
            <td className="py-2 text-right font-bold text-gray-900 dark:text-gray-100">
              {result.totalScore} pts
            </td>
          </tr>
        </tbody>
      </table>

      <Leaderboard entries={leaderboard} myUsername={result.username} myRank={myRank} s={s} />

      <div className="flex flex-wrap justify-center gap-3">
        <button
          className="rounded-full bg-[#d93900] px-5 py-2 font-semibold text-white hover:bg-[#c23300]"
          onClick={() => void share()}
        >
          {s.shareReport}
        </button>
        {!isMock && (
          <button
            className="rounded-full border border-gray-300 px-5 py-2 font-semibold text-gray-800 hover:bg-gray-100 dark:border-gray-600 dark:text-gray-100 dark:hover:bg-gray-800"
            onClick={() => navigateTo(`https://www.reddit.com${permalink}`)}
          >
            {s.visitThread}
          </button>
        )}
      </div>
      <p className="text-xs text-gray-500 dark:text-gray-400">{s.comeBackTomorrow}</p>
    </div>
  );
};

const RevealedCard = ({ spot, s }: { spot: RevealedSpot; s: Strings }) => (
  <div
    className={`rounded-xl border p-3 text-left ${
      spot.chosen
        ? 'border-[#d93900] bg-orange-50 dark:bg-orange-950'
        : 'border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-800'
    }`}
  >
    <div className="flex items-center justify-between text-xs text-gray-500 dark:text-gray-400">
      <span>
        {s.positionNames[spot.position]}
        {spot.chosen ? s.yourDig : ''}
      </span>
      <span className="font-semibold text-gray-700 dark:text-gray-200">+{spot.points} pts</span>
    </div>
    <p className="mt-1 text-xs font-semibold text-gray-700 dark:text-gray-200">
      u/{spot.authorName}
      {spot.isOP ? ' · OP 🦴' : ''} · {spot.score} karma
    </p>
    <p className="mt-1 line-clamp-4 text-sm whitespace-pre-wrap text-gray-800 dark:text-gray-100">
      {spot.body || s.emptyBody}
    </p>
  </div>
);

export const App = () => {
  const game = useGame();
  const [showHelp, setShowHelp] = useState(false);
  const [lastDugLayer, setLastDugLayer] = useState<number | null>(null);
  const s = STRINGS[game.lang];
  const toggle = <LangToggle lang={game.lang} onChange={game.setLang} />;

  if (game.loading) {
    return (
      <div className="relative flex min-h-screen items-center justify-center text-gray-600 dark:text-gray-300">
        <div className="absolute top-3 right-4">{toggle}</div>
        {s.preparingDigSite}
      </div>
    );
  }

  const site = game.init?.site ?? null;
  const layout = game.init?.layout ?? null;
  const lastResultEarly = game.dugLayers[game.dugLayers.length - 1] ?? null;
  const revealPending = lastResultEarly !== null && lastDugLayer === lastResultEarly.layer;

  if (game.result && !revealPending) {
    return (
      <>
        <div className="mx-auto flex w-full max-w-xl justify-end px-4 pt-4">{toggle}</div>
        <ResultScreen
          result={game.result}
          leaderboard={game.leaderboard}
          myRank={game.myRank}
          permalink={site?.permalink ?? '/'}
          isMock={site?.source === 'mock'}
          s={s}
        />
        <DebugPanel game={game} />
      </>
    );
  }

  if (!site || !layout) {
    return (
      <div className="relative flex min-h-screen items-center justify-center px-4 text-center text-gray-600 dark:text-gray-300">
        <div className="absolute top-3 right-4">{toggle}</div>
        {s.siteStillPreparing}
      </div>
    );
  }

  const currentLayer = game.dugLayers.length + 1;
  const current = layout[currentLayer - 1];
  const lastResult = game.dugLayers[game.dugLayers.length - 1] ?? null;
  const showingReveal = lastResult !== null && lastDugLayer === lastResult.layer;

  return (
    <div className="relative mx-auto flex min-h-screen w-full max-w-xl flex-col gap-4 px-4 py-5">
      {showHelp && <Help s={s} onClose={() => setShowHelp(false)} />}

      <header className="flex items-start justify-between">
        <div>
          <h1 className="text-xl font-bold text-gray-900 dark:text-gray-100">⛏️ Deep Thread</h1>
          <p className="text-sm text-gray-600 dark:text-gray-300">
            r/{site.subredditName} · {site.year}
            {site.source === 'mock' ? s.mockSiteSuffix : ''}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {toggle}
          <button
            aria-label={s.howToPlay}
            className="flex h-8 w-8 items-center justify-center rounded-full border border-gray-300 font-bold text-gray-700 dark:border-gray-600 dark:text-gray-200"
            onClick={() => setShowHelp(true)}
          >
            ?
          </button>
        </div>
      </header>

      {/* Strata bar: one row per layer, grades appear as layers are dug. */}
      <div className="flex flex-col gap-1">
        {layout.map((layer) => {
          const dug = game.dugLayers[layer.layer - 1];
          return (
            <div
              key={layer.layer}
              className="flex h-6 items-center justify-between rounded px-2 text-xs font-semibold text-white"
              style={{
                backgroundColor: LAYER_COLORS[layer.layer - 1],
                opacity: layer.layer === currentLayer ? 1 : 0.75,
              }}
            >
              <span>{s.layerLabel(layer.layer)}</span>
              <span>{dug ? `${dug.grade} ${dug.points} pts` : layer.layer === currentLayer ? s.youAreHere : ''}</span>
            </div>
          );
        })}
      </div>

      <div className="flex items-center justify-between text-sm font-semibold text-gray-800 dark:text-gray-100">
        <span>{s.layerOfTotal(Math.min(currentLayer, layout.length), layout.length)}</span>
        <span>{s.scoreLabel(game.totalSoFar)}</span>
      </div>

      {game.error && (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-200">
          {game.error}
        </p>
      )}

      {!showingReveal && current && (
        <>
          <p className="text-sm text-gray-600 dark:text-gray-300">
            {s.readClues}
          </p>
          <div className="grid grid-cols-1 items-stretch gap-3 sm:grid-cols-3">
            {current.spots.map((spot) => (
              <button
                key={spot.position}
                disabled={game.digging}
                onClick={async () => {
                  const response = await game.dig(currentLayer, spot.position);
                  if (response) setLastDugLayer(currentLayer);
                }}
                className="flex h-full w-full flex-col rounded-xl border border-gray-300 bg-white p-3 text-left transition-colors hover:border-[#d93900] disabled:opacity-50 dark:border-gray-600 dark:bg-gray-900"
              >
                <div className="text-sm leading-tight font-bold text-gray-900 dark:text-gray-100">
                  {s.positionNames[spot.position]}
                </div>
                <ul className="mt-2 space-y-1 text-xs text-gray-600 dark:text-gray-300">
                  {spot.clues.map((clue) => (
                    <li key={clue}>· {clue}</li>
                  ))}
                </ul>
                <div className="mt-auto pt-3 text-xs font-semibold text-[#d93900]">{s.digHere}</div>
              </button>
            ))}
          </div>
        </>
      )}

      {showingReveal && lastResult && (
        <>
          <div className="flex flex-col gap-3">
            {lastResult.revealed.map((spot) => (
              <RevealedCard key={spot.position} spot={spot} s={s} />
            ))}
          </div>
          <button
            className="rounded-full bg-[#d93900] px-5 py-2 font-semibold text-white hover:bg-[#c23300]"
            onClick={() => setLastDugLayer(null)}
          >
            {lastResult.layer >= layout.length ? s.seeTheReport : s.digDeeper}
          </button>
        </>
      )}

      <DebugPanel game={game} />
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
