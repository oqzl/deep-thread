/**
 * Site selection config.
 *
 * Primary path (game-spec.md): the server picks a classic thread from an
 * allowlisted, text-heavy subreddit via the Reddit API (top of all time),
 * deterministically for the date.
 *
 * Fallback path: a rotation list of known real post ids. The list is
 * intentionally empty in v0 — ids must be verified real threads (rich
 * comment trees, SFW) during the Day-1 API spike before any are added.
 * While it is empty, the fallback is the clearly-marked mock snapshot.
 */

/** Text-heavy, SFW communities with deep comment trees. No NSFW, no politics. */
export const ALLOWLISTED_SUBREDDITS: readonly string[] = [
  'AskReddit',
  'todayilearned',
  'explainlikeimfive',
  'Showerthoughts',
];

/** Verified real post ids ("t3_...") for the rotation fallback. Filled during the API spike. */
export const ROTATION_POST_IDS: readonly string[] = [];

/** A candidate site post must be at least this old and at least this commented. */
export const MIN_POST_AGE_SECONDS = 3 * 365 * 24 * 3600;
export const MIN_POST_COMMENTS = 200;
