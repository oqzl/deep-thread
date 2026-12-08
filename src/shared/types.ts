/**
 * Shared types for Deep Thread.
 *
 * A "site" is one real Reddit thread. Its comment tree is the strata:
 * layer 1 is the shallowest comments, layer 5 the deepest replies.
 */

/** A comment flattened out of a Reddit comment tree, with the metadata the game needs. */
export type RawComment = {
  /** Reddit thing id, e.g. "t1_abc123". Mock data uses "t1_mock_..." ids. */
  id: string;
  /** Parent thing id: a "t3_..." post id or a "t1_..." comment id. */
  parentId: string;
  authorName: string;
  body: string;
  /** Reddit score (karma) at snapshot time. */
  score: number;
  /** Unix seconds. */
  createdAtUtc: number;
  /** 0 = top-level comment on the post. */
  depth: number;
  /** Number of direct replies seen when the snapshot was taken. */
  replyCount: number;
  /** True when the comment author is the post author (OP). */
  isOP: boolean;
  /** True when Reddit reports the comment as removed / deleted / spam. */
  removed: boolean;
};

export type SitePost = {
  /** Reddit thing id, e.g. "t3_abc123". */
  id: string;
  title: string;
  subredditName: string;
  authorName: string;
  /** Unix seconds. */
  createdAtUtc: number;
  score: number;
  numberOfComments: number;
  /** Path on reddit.com, e.g. "/r/AskReddit/comments/...". */
  permalink: string;
  nsfw: boolean;
};

export type SiteSource = 'reddit' | 'mock';

/** Everything about one day's excavation site, as stored in Redis. */
export type SiteSnapshot = {
  /** "YYYY-MM-DD" (UTC). */
  date: string;
  source: SiteSource;
  post: SitePost;
  /** Cleaned comments (removed / too-short comments already filtered out). */
  comments: RawComment[];
  /** Optional LLM teaser clues by comment id, generated at snapshot time. */
  teasers?: Record<string, string>;
};

/** One diggable spot inside a layer. The body is only revealed after digging. */
export type DigSpot = {
  /** Position inside the layer: 0 = left, 1 = center, 2 = right. Fixed, never sorted by score. */
  position: number;
  commentId: string;
  /** 1-2 short clues derived from the comment's real metadata. */
  clues: string[];
};

export type DigLayer = {
  /** 1..5, shallow to deep. */
  layer: number;
  spots: [DigSpot, DigSpot, DigSpot];
};

/** The full, server-side layout of a day's game. Never sent to the client before digging. */
export type GameLayout = {
  date: string;
  layers: DigLayer[];
};

/** Public information about a spot, revealed once its layer has been dug. */
export type RevealedSpot = {
  position: number;
  commentId: string;
  authorName: string;
  body: string;
  score: number;
  isOP: boolean;
  /** Points this spot was worth in its layer. */
  points: number;
  /** True for the spot the player actually dug. */
  chosen: boolean;
};

export type LayerResult = {
  layer: number;
  chosenPosition: number;
  /** Points earned in this layer. */
  points: number;
  /** Emoji grade for the share grid, e.g. "💎". */
  grade: string;
  revealed: RevealedSpot[];
};

export type PlayResult = {
  date: string;
  username: string;
  totalScore: number;
  layers: LayerResult[];
  /** One emoji per layer, shallow to deep, e.g. "🪨💎🦴⬛🪙". */
  grid: string;
  /** Unix milliseconds when the play was finished. Used to break score ties. */
  finishedAt: number;
};

export type LeaderboardEntry = {
  username: string;
  score: number;
  /** 1-based rank after tie-breaking (earlier finish wins a tie). */
  rank: number;
};
