import { Hono } from 'hono';
import { ensureSite, todayKey } from '../core/site';

export const scheduler = new Hono();

/**
 * Daily site preparation (registered as a cron task in devvit.json).
 * Snapshots the day's real thread into Redis ahead of play; on any
 * failure ensureSite falls back to the mock snapshot, so this endpoint
 * only fails on Redis errors.
 */
scheduler.post('/daily-site', async (c) => {
  try {
    const date = todayKey();
    const snapshot = await ensureSite(date);
    return c.json({
      status: 'success',
      message: `Site for ${date} ready: r/${snapshot.post.subredditName} (${snapshot.source}, ${snapshot.comments.length} comments)`,
    });
  } catch (error) {
    console.error('Deep Thread scheduler failed', error);
    return c.json({ status: 'error', message: 'Failed to prepare daily site' }, 400);
  }
});
