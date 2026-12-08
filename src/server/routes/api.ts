import { Hono } from 'hono';
import { context, redis, reddit } from '@devvit/web/server';
import type {
  DebugResponse,
  DigRequest,
  DigResponse,
  ErrorResponse,
  InitResponse,
  ResetResponse,
  SiteInfo,
} from '../../shared/api';
import {
  LAYER_COUNT,
  buildPlayResult,
  commentForSpot,
  rankLeaderboard,
  revealLayer,
  scoreSpot,
  siteMaxScore,
  siteScoreDistribution,
} from '../../shared/game';
import type { LayerResult, LeaderboardEntry, PlayResult } from '../../shared/types';
import { ensureSite, layoutForSite, siteKey, todayKey, yesterdayKey } from '../core/site';

export const api = new Hono();

/* ------------------------------------------------------------------ */
/* Redis layout (per game-spec.md):                                    */
/*   site:{date}               site snapshot (see core/site.ts)        */
/*   play:{date}:{userId}      one player's in-progress / final play   */
/*   board:{date}              leaderboard sorted set (member=username)*/
/*   finish:{date}             hash username -> finishedAt (tie-break) */
/*   stats:{date}              hash "layer{n}:spot{p}" -> dig count    */
/* ------------------------------------------------------------------ */

type PlayState = {
  username: string;
  picks: LayerResult[];
  finishedAt: number | null;
  result: PlayResult | null;
};

const playKey = (date: string, userId: string) => `play:${date}:${userId}`;
const boardKey = (date: string) => `board:${date}`;
const finishKey = (date: string) => `finish:${date}`;
const statsKey = (date: string) => `stats:${date}`;

const loadPlay = async (date: string, userId: string): Promise<PlayState | null> => {
  const raw = await redis.get(playKey(date, userId));
  if (!raw) return null;
  try {
    return JSON.parse(raw) as PlayState;
  } catch {
    return null;
  }
};

const savePlay = async (date: string, userId: string, state: PlayState): Promise<void> => {
  await redis.set(playKey(date, userId), JSON.stringify(state));
};

const readLeaderboard = async (date: string): Promise<LeaderboardEntry[]> => {
  const [rows, finishes] = await Promise.all([
    redis.zRange(boardKey(date), 0, 999, { by: 'rank', reverse: true }),
    redis.hGetAll(finishKey(date)),
  ]);
  return rankLeaderboard(
    rows.map((row) => ({
      username: row.member,
      score: row.score,
      finishedAt: Number(finishes[row.member] ?? 0),
    }))
  );
};

const maskTitle = (title: string): string => {
  const visible = Math.max(8, Math.floor(title.length * 0.4));
  return `${title.slice(0, visible)}…`;
};

const siteInfo = (snapshot: Awaited<ReturnType<typeof ensureSite>>): SiteInfo => ({
  date: snapshot.date,
  source: snapshot.source,
  subredditName: snapshot.post.subredditName,
  year: new Date(snapshot.post.createdAtUtc * 1000).getUTCFullYear(),
  maskedTitle: maskTitle(snapshot.post.title),
  permalink: snapshot.post.permalink,
});

/** Playtest installs live on a *_dev subreddit; only there may a play be reset. */
const isPlaytestInstall = (): boolean =>
  (context.subredditName ?? '').toLowerCase().endsWith('_dev');

type Caller = { userId: string; username: string };

const getCaller = async (): Promise<Caller> => {
  const user = await reddit.getCurrentUser().catch(() => undefined);
  if (user) return { userId: user.id, username: user.username };
  const username = (await reddit.getCurrentUsername().catch(() => undefined)) ?? 'anonymous';
  return { userId: username, username };
};

api.get('/init', async (c) => {
  if (!context.postId) {
    return c.json<ErrorResponse>({ status: 'error', message: 'postId is missing from context' }, 400);
  }
  try {
    const date = todayKey();
    const caller = await getCaller();
    const snapshot = await ensureSite(date);
    const layout = layoutForSite(snapshot);
    const play = await loadPlay(date, caller.userId);
    const leaderboard = await readLeaderboard(date);
    const yesterday = await readLeaderboard(yesterdayKey());

    return c.json<InitResponse>({
      type: 'init',
      username: caller.username,
      site: siteInfo(snapshot),
      layout: layout?.layers ?? null,
      dugLayers: play?.result ? [] : (play?.picks ?? []),
      result: play?.result ?? null,
      leaderboard: leaderboard.slice(0, 10),
      playerCount: leaderboard.length,
      myRank: leaderboard.find((entry) => entry.username === caller.username)?.rank ?? null,
      yesterdayRank:
        yesterday.find((entry) => entry.username === caller.username)?.rank ?? null,
      canDebug: isPlaytestInstall(),
    });
  } catch (err) {
    console.error('Deep Thread init failed', err);
    return c.json<ErrorResponse>(
      { status: 'error', message: err instanceof Error ? err.message : 'init failed' },
      400
    );
  }
});

/* ------------------------------------------------------------------ */
/* Debug endpoints — playtest (*_dev) installs only. In production     */
/* installs these return 403 and the client never shows the menu.      */
/* ------------------------------------------------------------------ */

const clearMyPlay = async (date: string, caller: Caller): Promise<void> => {
  await redis.del(playKey(date, caller.userId));
  await redis.zRem(boardKey(date), [caller.username]);
  await redis.hDel(finishKey(date), [caller.username]);
};

api.get('/debug', async (c) => {
  if (!isPlaytestInstall()) {
    return c.json<ErrorResponse>({ status: 'error', message: 'debug is playtest-only' }, 403);
  }
  try {
    const date = todayKey();
    const caller = await getCaller();
    const snapshot = await ensureSite(date);
    const layout = layoutForSite(snapshot);
    const maxScore = siteMaxScore(snapshot.comments);
    const distribution = siteScoreDistribution(snapshot.comments);
    const spots: DebugResponse['spots'] = [];
    if (layout) {
      for (const layer of layout.layers) {
        for (const spot of layer.spots) {
          const comment = commentForSpot(layout, snapshot.comments, layer.layer, spot.position);
          spots.push({
            layer: layer.layer,
            position: spot.position,
            score: comment?.score ?? 0,
            points: scoreSpot(comment, layer.layer, distribution),
            isOP: comment?.isOP ?? false,
          });
        }
      }
    }
    const play = await loadPlay(date, caller.userId);
    return c.json<DebugResponse>({
      type: 'debug',
      date,
      source: snapshot.source,
      postTitle: snapshot.post.title,
      subredditName: snapshot.post.subredditName,
      commentCount: snapshot.comments.length,
      maxScore,
      spots,
      myFinished: play?.result != null,
      myScore: play?.result?.totalScore ?? null,
    });
  } catch (err) {
    console.error('Deep Thread debug failed', err);
    return c.json<ErrorResponse>(
      { status: 'error', message: err instanceof Error ? err.message : 'debug failed' },
      400
    );
  }
});

api.post('/reset', async (c) => {
  if (!isPlaytestInstall()) {
    return c.json<ErrorResponse>({ status: 'error', message: 'reset is playtest-only' }, 403);
  }
  const caller = await getCaller();
  await clearMyPlay(todayKey(), caller);
  return c.json<ResetResponse>({ type: 'reset' });
});

api.post('/refetch-site', async (c) => {
  if (!isPlaytestInstall()) {
    return c.json<ErrorResponse>({ status: 'error', message: 'refetch is playtest-only' }, 403);
  }
  const date = todayKey();
  const caller = await getCaller();
  await redis.del(siteKey(date));
  // The layout changes with a new snapshot, so today's plays no longer fit.
  await clearMyPlay(date, caller);
  const snapshot = await ensureSite(date);
  return c.json<ResetResponse & { site: SiteInfo }>({
    type: 'reset',
    site: siteInfo(snapshot),
  });
});

api.post('/dig', async (c) => {
  if (!context.postId) {
    return c.json<ErrorResponse>({ status: 'error', message: 'postId is missing from context' }, 400);
  }
  const body = await c.req.json<DigRequest>().catch(() => null);
  if (!body || typeof body.layer !== 'number' || typeof body.position !== 'number') {
    return c.json<ErrorResponse>({ status: 'error', message: 'layer and position are required' }, 400);
  }

  try {
    const date = todayKey();
    const caller = await getCaller();
    const snapshot = await ensureSite(date);
    const layout = layoutForSite(snapshot);
    if (!layout) {
      return c.json<ErrorResponse>({ status: 'error', message: "Today's site is not ready" }, 409);
    }

    const play: PlayState = (await loadPlay(date, caller.userId)) ?? {
      username: caller.username,
      picks: [],
      finishedAt: null,
      result: null,
    };

    // One play per user per day: a finished play can never be dug again.
    if (play.result) {
      return c.json<ErrorResponse>({ status: 'error', message: 'You have already dug today' }, 409);
    }
    // Layers must be dug in order, shallow to deep.
    const expectedLayer = play.picks.length + 1;
    if (body.layer !== expectedLayer || body.layer < 1 || body.layer > LAYER_COUNT) {
      return c.json<ErrorResponse>(
        { status: 'error', message: `Next layer to dig is ${expectedLayer}` },
        400
      );
    }
    if (body.position < 0 || body.position > 2) {
      return c.json<ErrorResponse>({ status: 'error', message: 'position must be 0, 1 or 2' }, 400);
    }

    const layerResult = revealLayer(layout, snapshot.comments, body.layer, body.position);
    if (!layerResult) {
      return c.json<ErrorResponse>({ status: 'error', message: 'That spot cannot be dug' }, 400);
    }

    play.picks.push(layerResult);
    await redis.hIncrBy(statsKey(date), `layer${body.layer}:spot${body.position}`, 1);

    let leaderboard = await readLeaderboard(date);
    let myRank: number | null = null;

    if (play.picks.length === LAYER_COUNT) {
      const finishedAt = Date.now();
      play.finishedAt = finishedAt;
      play.result = buildPlayResult(date, caller.username, play.picks, finishedAt);
      await redis.zAdd(boardKey(date), { member: caller.username, score: play.result.totalScore });
      await redis.hSet(finishKey(date), { [caller.username]: String(finishedAt) });
      leaderboard = await readLeaderboard(date);
      myRank = leaderboard.find((entry) => entry.username === caller.username)?.rank ?? null;
    }

    await savePlay(date, caller.userId, play);

    return c.json<DigResponse>({
      type: 'dig',
      layerResult,
      totalSoFar: play.picks.reduce((sum, pick) => sum + pick.points, 0),
      finished: play.result !== null,
      result: play.result,
      leaderboard: leaderboard.slice(0, 10),
      myRank,
      playerCount: leaderboard.length,
    });
  } catch (err) {
    console.error('Deep Thread dig failed', err);
    return c.json<ErrorResponse>(
      { status: 'error', message: err instanceof Error ? err.message : 'dig failed' },
      400
    );
  }
});
