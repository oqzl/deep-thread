import type {
  DigLayer,
  DigSpot,
  GameLayout,
  LayerResult,
  LeaderboardEntry,
  PlayResult,
  RawComment,
  RevealedSpot,
} from './types.ts';

/**
 * Pure game logic for Deep Thread. No I/O, no Date.now(), no Math.random():
 * everything is a deterministic function of the snapshot and the date, so
 * every player digs the same site under the same conditions.
 */

export const LAYER_COUNT = 5;
export const SPOTS_PER_LAYER = 3;

/** Comments shorter than this are soil, not artifacts (spec: filter at snapshot time). */
export const MIN_BODY_LENGTH = 12;

/** OP ("fossil") bonus, per game-spec.md tentative values. */
export const OP_BONUS = 15;

/** Karma points are capped per layer so 5 layers + depth + OP max out at ~275. */
export const KARMA_POINTS_CAP = 36;

/** "YYYY-MM-DD" in UTC for a Date. */
export const dateKey = (date: Date): string => date.toISOString().slice(0, 10);

/** Small deterministic string hash (FNV-1a). */
export const hashString = (input: string): number => {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
};

/** Deterministic PRNG (mulberry32) seeded from a string. */
export const seededRandom = (seed: string): (() => number) => {
  let state = hashString(seed) || 1;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const shuffled = <T>(items: readonly T[], rand: () => number): T[] => {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const a = out[i] as T;
    out[i] = out[j] as T;
    out[j] = a;
  }
  return out;
};

/** Drop removed / deleted / spam / too-short comments. Applied when a site is snapshotted. */
export const cleanComments = (comments: readonly RawComment[]): RawComment[] =>
  comments.filter((comment) => {
    if (comment.removed) return false;
    const body = comment.body.trim();
    if (body === '[deleted]' || body === '[removed]') return false;
    if (body.length < MIN_BODY_LENGTH) return false;
    if (comment.authorName === '[deleted]') return false;
    return true;
  });

/**
 * Clues for one spot, derived only from that comment's real metadata.
 *
 * Five dimensions (replies / timing / depth / length / OP), each with
 * several phrasings. Which two dimensions show, and which phrasing each
 * uses, is a deterministic function of the comment id — so the same
 * comment always reads the same, but a layer's three spots rarely read
 * alike. (The first version had one fixed form per dimension and felt
 * one-pattern within a few layers.)
 */
export const cluesFor = (comment: RawComment, postCreatedAtUtc: number): string[] => {
  const byDimension: (string[] | null)[] = [];

  const replies = comment.replyCount;
  byDimension.push(
    replies >= 30
      ? ['A crowd gathered here', 'Dozens replied here', 'This spot drew a crowd']
      : replies >= 10
        ? ['Many replies gathered here', 'Plenty of replies here', 'Well-trodden ground']
        : replies >= 3
          ? ['A few replies trail from here', 'Some replies branch off here']
          : replies >= 1
            ? ['A single reply follows', 'One reply trails from here']
            : ['No replies — untouched ground', 'Nothing followed this', 'Silent, undisturbed']
  );

  const ageSeconds = Math.max(0, comment.createdAtUtc - postCreatedAtUtc);
  byDimension.push(
    ageSeconds <= 3600
      ? ['Left within the first hour', 'Buried in the first hour', 'Among the earliest marks']
      : ageSeconds <= 24 * 3600
        ? ['Left on the first day', "From the post's first day"]
        : ageSeconds <= 7 * 24 * 3600
          ? ['Left within the first week', 'A few days after the post']
          : ['Left long after the post', 'Added long after the thread cooled', 'A late arrival, weeks on']
  );

  byDimension.push(
    comment.depth >= 3
      ? ['Far down a reply chain', 'Deep in a reply chain', 'At the end of a long chain']
      : comment.depth >= 1
        ? ['Just below the surface', 'Down one branch']
        : ['Right at the surface', 'A top-level mark']
  );

  const length = comment.body.trim().length;
  byDimension.push(
    length >= 800
      ? ['A very long inscription', 'A wall of carved text']
      : length >= 300
        ? ['A long inscription', 'A lengthy carving']
        : length >= 120
          ? ['A medium-length carving', 'A fair stretch of text']
          : ['A short scratch', 'A brief scratch', 'Only a few words']
  );

  byDimension.push(
    comment.isOP
      ? ['The poster themselves dug here', "In the poster's own hand", 'The original poster passed through']
      : null
  );

  const hash = hashString(comment.id);
  const dimensions = byDimension.filter((entry): entry is string[] => entry !== null);
  const start = hash % dimensions.length;
  const clues: string[] = [];
  for (let i = 0; i < dimensions.length && clues.length < 2; i++) {
    const variants = dimensions[(start + i) % dimensions.length] as string[];
    // Unsigned shift: `>>` would re-sign the hash and a negative index
    // would push undefined, rendering as an empty clue (playtest bug).
    clues.push(variants[(hash >>> (3 + i * 3)) % variants.length] as string);
  }
  return clues;
};

/**
 * Points for digging one comment in a given layer (1..5).
 * Tentative values from game-spec.md:
 * - karma, percentile within the site's comments (midrank ^ 1.25): 0..36 points
 * - depth bonus: (layer - 1) * 2  (deeper layers pay more)
 * - OP bonus: +15 ("fossil")
 * - empty / removed spot: 0
 * Theoretical maximum: 5 * 36 + (0+2+4+6+8) + 5 * 15 = 275.
 */
/** Highest karma in a site's cleaned comments (0 when none is positive). */
export const siteMaxScore = (comments: readonly RawComment[]): number =>
  comments.reduce((max, c) => (c.removed ? max : Math.max(max, Math.max(0, c.score))), 0);

/** Sorted karma distribution of a site, for percentile scoring. */
export const siteScoreDistribution = (comments: readonly RawComment[]): number[] =>
  comments
    .filter((c) => !c.removed)
    .map((c) => Math.max(0, c.score))
    .sort((a, b) => a - b);

/** Midrank percentile (0..1) of a score within a sorted distribution. */
export const percentileOf = (distribution: readonly number[], score: number): number => {
  if (distribution.length === 0) return 0;
  let below = 0;
  let equal = 0;
  for (const value of distribution) {
    if (value < score) below++;
    else if (value === score) equal++;
    else break;
  }
  return (below + equal / 2) / distribution.length;
};

export const scoreSpot = (
  comment: RawComment | null,
  layer: number,
  distribution: readonly number[] = []
): number => {
  if (!comment || comment.removed) return 0;
  const score = Math.max(0, comment.score);
  // Scoring is percentile-based within the day's site. Absolute and
  // log-normalized scales both compress the top of a mega-thread (karma
  // 2,000 and 20,000 paid almost the same), which felt flat in playtests.
  // A percentile pays by how much of the thread the comment beat, so the
  // three spots in a layer land far apart; the exponent keeps the middle
  // of the thread from paying too much. Without a distribution (unit
  // tests, tiny sites) fall back to the absolute log scale.
  const karmaPoints =
    distribution.length > 0
      ? Math.min(
          KARMA_POINTS_CAP,
          Math.round(KARMA_POINTS_CAP * Math.pow(percentileOf(distribution, score), 1.25))
        )
      : Math.min(KARMA_POINTS_CAP, Math.round(12 * Math.log10(1 + score)));
  const depthBonus = (layer - 1) * 2;
  return karmaPoints + depthBonus + (comment.isOP ? OP_BONUS : 0);
};

/** Emoji grade for one layer's outcome, used in the share grid. */
export const gradeFor = (comment: RawComment | null, points: number): string => {
  if (!comment || points <= 0) return '⬛';
  if (comment.isOP) return '🦴';
  if (points >= 40) return '💎';
  if (points >= 28) return '🪙';
  if (points >= 14) return '✨';
  return '🪨';
};

/**
 * Build the 5 layers x 3 spots layout from a cleaned comment tree.
 *
 * Layer n targets comments at depth n-1. When a depth has fewer than 3
 * unused comments, deeper unused comments are borrowed so every layer is
 * fully diggable. Spot selection is a seeded shuffle (same layout for
 * everyone that day); inside a layer, spots are ordered by creation time
 * (left / center / right), never by score.
 *
 * Returns null when the tree cannot fill 5 x 3 spots.
 */
export const buildLayout = (
  date: string,
  postId: string,
  postCreatedAtUtc: number,
  comments: readonly RawComment[],
  teasers?: Readonly<Record<string, string>>
): GameLayout | null => {
  const cleaned = cleanComments(comments);
  if (cleaned.length < LAYER_COUNT * SPOTS_PER_LAYER) return null;

  const rand = seededRandom(`${date}:${postId}`);
  const used = new Set<string>();
  const layers: DigLayer[] = [];

  for (let layer = 1; layer <= LAYER_COUNT; layer++) {
    const targetDepth = layer - 1;
    const pool: RawComment[] = [];
    // Prefer the target depth, then borrow deeper and deeper comments.
    for (let depth = targetDepth; depth <= targetDepth + LAYER_COUNT; depth++) {
      for (const comment of cleaned) {
        if (comment.depth === depth && !used.has(comment.id)) pool.push(comment);
      }
      if (pool.length >= SPOTS_PER_LAYER) break;
    }
    if (pool.length < SPOTS_PER_LAYER) {
      for (const comment of cleaned) {
        if (!used.has(comment.id)) pool.push(comment);
        if (pool.length >= SPOTS_PER_LAYER) break;
      }
    }
    if (pool.length < SPOTS_PER_LAYER) return null;

    const picked = shuffled(pool, rand)
      .slice(0, SPOTS_PER_LAYER)
      .sort((a, b) => a.createdAtUtc - b.createdAtUtc || a.id.localeCompare(b.id));

    const spots = picked.map((comment, position): DigSpot => {
      used.add(comment.id);
      const metadataClues = cluesFor(comment, postCreatedAtUtc);
      const teaser = teasers?.[comment.id];
      // An LLM teaser (content-based, generated at snapshot time) leads,
      // backed by one metadata clue. Without a teaser, metadata only.
      // Blank entries are dropped defensively: an empty clue once shipped
      // to the playtest and read as a bug, because it is one.
      const clues = (teaser ? [teaser, ...metadataClues.slice(0, 1)] : metadataClues).filter(
        (clue) => typeof clue === 'string' && clue.trim().length > 0
      );
      return {
        position,
        commentId: comment.id,
        clues,
      };
    });

    layers.push({ layer, spots: spots as DigLayer['spots'] });
  }

  return { date, layers };
};

/** Look up the comment behind a layout spot. */
export const commentForSpot = (
  layout: GameLayout,
  comments: readonly RawComment[],
  layer: number,
  position: number
): RawComment | null => {
  const digLayer = layout.layers[layer - 1];
  if (!digLayer || digLayer.layer !== layer) return null;
  const spot = digLayer.spots[position];
  if (!spot) return null;
  return comments.find((comment) => comment.id === spot.commentId) ?? null;
};

/** Reveal a whole layer after the player digs one spot in it. */
export const revealLayer = (
  layout: GameLayout,
  comments: readonly RawComment[],
  layer: number,
  chosenPosition: number
): LayerResult | null => {
  const digLayer = layout.layers[layer - 1];
  if (!digLayer || digLayer.layer !== layer) return null;

  const distribution = siteScoreDistribution(comments);
  const revealed: RevealedSpot[] = digLayer.spots.map((spot) => {
    const comment = comments.find((c) => c.id === spot.commentId) ?? null;
    return {
      position: spot.position,
      commentId: spot.commentId,
      authorName: comment?.authorName ?? '[deleted]',
      body: comment?.body ?? '',
      score: comment?.score ?? 0,
      isOP: comment?.isOP ?? false,
      points: scoreSpot(comment, layer, distribution),
      chosen: spot.position === chosenPosition,
    };
  });

  const chosen = revealed[chosenPosition];
  if (!chosen) return null;
  const chosenComment = comments.find((c) => c.id === chosen.commentId) ?? null;

  return {
    layer,
    chosenPosition,
    points: chosen.points,
    grade: gradeFor(chosenComment, chosen.points),
    revealed,
  };
};

/** Assemble the final result from per-layer results (must be layers 1..5 in order). */
export const buildPlayResult = (
  date: string,
  username: string,
  layerResults: readonly LayerResult[],
  finishedAt: number
): PlayResult => ({
  date,
  username,
  totalScore: layerResults.reduce((sum, result) => sum + result.points, 0),
  layers: [...layerResults],
  grid: layerResults.map((result) => result.grade).join(''),
  finishedAt,
});

/**
 * Rank leaderboard rows: score descending, ties broken by earlier finish.
 * Input rows carry their finish time; output is ranked 1..n.
 */
export const rankLeaderboard = (
  rows: readonly { username: string; score: number; finishedAt: number }[]
): LeaderboardEntry[] =>
  [...rows]
    .sort(
      (a, b) =>
        b.score - a.score || a.finishedAt - b.finishedAt || a.username.localeCompare(b.username)
    )
    .map((row, index) => ({ username: row.username, score: row.score, rank: index + 1 }));

/** Deterministically pick one id from a rotation list for a date (fallback site selection). */
export const pickRotationId = (date: string, ids: readonly string[]): string | null => {
  if (ids.length === 0) return null;
  return ids[hashString(date) % ids.length] ?? null;
};
