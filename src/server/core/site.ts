import { redis, reddit } from '@devvit/web/server';
import { buildLayout, cleanComments, dateKey, pickRotationId } from '../../shared/game';
import { buildMockSite } from '../../shared/mock';
import {
  ALLOWLISTED_SUBREDDITS,
  MIN_POST_AGE_SECONDS,
  MIN_POST_COMMENTS,
  ROTATION_POST_IDS,
} from '../../shared/sites';
import type { GameLayout, RawComment, SiteSnapshot } from '../../shared/types';
import { generateTeasers } from './teasers';

/**
 * Site preparation: fetch one real Reddit thread + its comment tree,
 * clean it, and snapshot it into Redis under site:{date}.
 *
 * Every failure path falls back to the clearly-marked mock snapshot so
 * the game is always playable (locally and during the API spike).
 */

export const siteKey = (date: string) => `site:${date}`;

type CommentLike = {
  id: string;
  authorName: string;
  body: string;
  createdAt: Date;
  parentId: string;
  score: number;
  removed: boolean;
  spam: boolean;
  replies: { get(count: number): Promise<CommentLike[]> };
};

type PostLike = {
  id: string;
  title: string;
  subredditName: string;
  authorName: string;
  createdAt: Date;
  score: number;
  numberOfComments: number;
  permalink: string;
  nsfw: boolean;
  comments: { get(count: number): Promise<CommentLike[]> };
};

const MAX_COMMENTS = 500;
const MAX_DEPTH = 4;
const PAGE = 60;

const collectComments = async (post: PostLike): Promise<RawComment[]> => {
  const out: RawComment[] = [];
  type QueueItem = { comment: CommentLike; depth: number; replyCount: number };
  const queue: QueueItem[] = [];

  const top = await post.comments.get(PAGE);
  // Two passes: first fetch children level by level so replyCount is known
  // before a comment is recorded.
  let level: { comment: CommentLike; depth: number }[] = top.map((comment) => ({
    comment,
    depth: 0,
  }));

  while (level.length > 0 && out.length < MAX_COMMENTS) {
    const next: { comment: CommentLike; depth: number }[] = [];
    for (const item of level) {
      let children: CommentLike[] = [];
      if (item.depth < MAX_DEPTH) {
        try {
          children = await item.comment.replies.get(PAGE);
        } catch {
          children = [];
        }
      }
      queue.push({ comment: item.comment, depth: item.depth, replyCount: children.length });
      for (const child of children) next.push({ comment: child, depth: item.depth + 1 });
      if (out.length + queue.length >= MAX_COMMENTS) break;
    }
    for (const item of queue.splice(0)) {
      out.push({
        id: item.comment.id,
        parentId: item.comment.parentId,
        authorName: item.comment.authorName,
        body: item.comment.body,
        score: item.comment.score,
        createdAtUtc: Math.floor(item.comment.createdAt.getTime() / 1000),
        depth: item.depth,
        replyCount: item.replyCount,
        isOP: item.comment.authorName === post.authorName,
        removed: item.comment.removed || item.comment.spam,
      });
    }
    level = next;
  }
  return out;
};

const snapshotFromPost = async (date: string, post: PostLike): Promise<SiteSnapshot> => {
  const raw = await collectComments(post);
  const comments = cleanComments(raw);
  return {
    date,
    source: 'reddit',
    post: {
      id: post.id,
      title: post.title,
      subredditName: post.subredditName,
      authorName: post.authorName,
      createdAtUtc: Math.floor(post.createdAt.getTime() / 1000),
      score: post.score,
      numberOfComments: post.numberOfComments,
      permalink: post.permalink,
      nsfw: post.nsfw,
    },
    comments,
  };
};

const fetchByRotationId = async (date: string): Promise<SiteSnapshot | null> => {
  const id = pickRotationId(date, ROTATION_POST_IDS);
  if (!id) return null;
  const post = (await reddit.getPostById(id as never)) as unknown as PostLike;
  return snapshotFromPost(date, post);
};

const fetchBySearch = async (date: string): Promise<SiteSnapshot | null> => {
  const nowSeconds = Math.floor(Date.now() / 1000);
  for (const subredditName of ALLOWLISTED_SUBREDDITS) {
    const listing = await reddit.getTopPosts({
      subredditName,
      timeframe: 'all',
      limit: 50,
      pageSize: 50,
    });
    const posts = (await listing.get(50)) as unknown as PostLike[];
    const candidates = posts.filter(
      (post) =>
        !post.nsfw &&
        post.numberOfComments >= MIN_POST_COMMENTS &&
        nowSeconds - Math.floor(post.createdAt.getTime() / 1000) >= MIN_POST_AGE_SECONDS
    );
    if (candidates.length === 0) continue;
    // Deterministic per date + subreddit, so the whole day digs one site.
    const index =
      Math.abs([...`${date}:${subredditName}`].reduce((a, ch) => a * 31 + ch.charCodeAt(0), 7)) %
      candidates.length;
    const post = candidates[index] as PostLike;
    return snapshotFromPost(date, post);
  }
  return null;
};

const fetchRealSite = async (date: string): Promise<SiteSnapshot> => {
  const snapshot = (await fetchByRotationId(date)) ?? (await fetchBySearch(date));
  if (!snapshot) throw new Error('No real site found');
  const layout = buildLayout(date, snapshot.post.id, snapshot.post.createdAtUtc, snapshot.comments);
  if (!layout) throw new Error('Real site comment tree too small to build 5 layers');
  return snapshot;
};

/** Get today's (or a given date's) snapshot, preparing and caching it on first use. */
export const ensureSite = async (date: string): Promise<SiteSnapshot> => {
  const cached = await redis.get(siteKey(date));
  if (cached) {
    try {
      return JSON.parse(cached) as SiteSnapshot;
    } catch {
      // Corrupt cache entry: fall through and rebuild.
    }
  }

  let snapshot: SiteSnapshot;
  try {
    snapshot = await fetchRealSite(date);
  } catch (error) {
    console.error(`Deep Thread: real site fetch failed for ${date}, using mock`, error);
    snapshot = buildMockSite(date);
  }
  if (snapshot.source === 'reddit') {
    // Optional LLM teasers (OpenAI Luna). Any failure leaves the snapshot
    // teaser-free and the game runs on metadata clues alone.
    const teasers = await generateTeasers(snapshot).catch(() => undefined);
    if (teasers) snapshot = { ...snapshot, teasers };
  }
  await redis.set(siteKey(date), JSON.stringify(snapshot));
  return snapshot;
};

/** The day's game layout for a snapshot (deterministic; recomputed, never stored). */
export const layoutForSite = (snapshot: SiteSnapshot): GameLayout | null =>
  buildLayout(
    snapshot.date,
    snapshot.post.id,
    snapshot.post.createdAtUtc,
    snapshot.comments,
    snapshot.teasers
  );

export const todayKey = (): string => dateKey(new Date());

export const yesterdayKey = (): string => {
  const now = new Date();
  return dateKey(new Date(now.getTime() - 24 * 3600 * 1000));
};
