import type {
  DigLayer,
  LayerResult,
  LeaderboardEntry,
  PlayResult,
  SiteSource,
} from './types.ts';

/** Public site info. Never contains comment bodies — those are revealed only by digging. */
export type SiteInfo = {
  date: string;
  source: SiteSource;
  subredditName: string;
  /** Year the thread was posted, e.g. 2011. */
  year: number;
  /** Title with the back half masked, as specified for the splash screen. */
  maskedTitle: string;
  /** Full permalink path on reddit.com, revealed in full only on the result screen. */
  permalink: string;
};

export type InitResponse = {
  type: 'init';
  username: string;
  site: SiteInfo | null;
  /** The day's layout with clues only (no bodies, no scores). */
  layout: DigLayer[] | null;
  /** Layers already dug in an unfinished play, so the client can resume. */
  dugLayers: LayerResult[];
  /** Set when today's play is finished. */
  result: PlayResult | null;
  leaderboard: LeaderboardEntry[];
  /** Players who have finished today's dig. */
  playerCount: number;
  /** The caller's rank today, when finished. */
  myRank: number | null;
  /** The caller's rank yesterday, when they finished yesterday's dig. */
  yesterdayRank: number | null;
  /** True only on playtest (*_dev) subreddits: the debug menu is available. */
  canDebug: boolean;
};

export type ResetResponse = {
  type: 'reset';
};

/** One dig spot's answer, shown only in the playtest debug menu. */
export type DebugSpot = {
  layer: number;
  position: number;
  score: number;
  points: number;
  isOP: boolean;
};

/** Debug snapshot for playtest installs: site internals + the day's answers. */
export type DebugResponse = {
  type: 'debug';
  date: string;
  source: SiteSource;
  postTitle: string;
  subredditName: string;
  commentCount: number;
  maxScore: number;
  spots: DebugSpot[];
  myFinished: boolean;
  myScore: number | null;
};

export type DigRequest = {
  layer: number;
  position: number;
};

export type DigResponse = {
  type: 'dig';
  layerResult: LayerResult;
  totalSoFar: number;
  finished: boolean;
  /** Present only when finished is true. */
  result: PlayResult | null;
  leaderboard: LeaderboardEntry[];
  myRank: number | null;
  playerCount: number;
};

export type ErrorResponse = {
  status: 'error';
  message: string;
};
