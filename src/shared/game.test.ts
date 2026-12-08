/* eslint-disable @typescript-eslint/no-floating-promises -- node:test's test() registers synchronously; its promise is the runner's, not the caller's */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLayout,
  buildPlayResult,
  cleanComments,
  cluesFor,
  commentForSpot,
  dateKey,
  gradeFor,
  pickRotationId,
  rankLeaderboard,
  revealLayer,
  scoreSpot,
  siteMaxScore,
  siteScoreDistribution,
} from './game.ts';
import { buildMockSite } from './mock.ts';
import type { RawComment } from './types.ts';

const POST_AT = 1_600_000_000;

const comment = (overrides: Partial<RawComment> = {}): RawComment => ({
  id: 't1_x',
  parentId: 't3_p',
  authorName: 'someone',
  body: 'a perfectly reasonable comment body',
  score: 10,
  createdAtUtc: POST_AT + 600,
  depth: 0,
  replyCount: 0,
  isOP: false,
  removed: false,
  ...overrides,
});

/** 5 depths x 6 comments, all clean. */
const tree = (): RawComment[] => {
  const out: RawComment[] = [];
  for (let depth = 0; depth < 5; depth++) {
    for (let i = 0; i < 6; i++) {
      out.push(
        comment({
          id: `t1_d${depth}_${i}`,
          depth,
          score: 10 + depth * 100 + i,
          createdAtUtc: POST_AT + 600 * (depth * 6 + i + 1),
          replyCount: i,
        })
      );
    }
  }
  return out;
};

test('dateKey is UTC YYYY-MM-DD', () => {
  assert.equal(dateKey(new Date('2026-12-01T23:30:00Z')), '2026-12-01');
  assert.equal(dateKey(new Date('2026-12-01T00:30:00+09:00')), '2026-11-30');
});

test('cleanComments drops removed, deleted, and too-short comments', () => {
  const cleaned = cleanComments([
    comment({ id: 'keep' }),
    comment({ id: 'removed', removed: true }),
    comment({ id: 'deleted-body', body: '[deleted]' }),
    comment({ id: 'removed-body', body: '[removed]' }),
    comment({ id: 'short', body: 'lol' }),
    comment({ id: 'deleted-author', authorName: '[deleted]' }),
  ]);
  assert.deepEqual(
    cleaned.map((c) => c.id),
    ['keep']
  );
});

test('scoreSpot follows the tentative spec values', () => {
  assert.equal(scoreSpot(null, 1), 0);
  assert.equal(scoreSpot(comment({ removed: true }), 1), 0);
  // karma 0 -> 0 points, layer 1 -> no depth bonus
  assert.equal(scoreSpot(comment({ score: 0 }), 1), 0);
  // karma 999 -> 12 * log10(1000) = 36 (cap), layer 1
  assert.equal(scoreSpot(comment({ score: 999 }), 1), 36);
  // huge karma stays capped; layer 5 adds (5-1)*2 = 8
  assert.equal(scoreSpot(comment({ score: 1_000_000 }), 5), 44);
  // OP bonus is +15
  assert.equal(scoreSpot(comment({ score: 0, isOP: true }), 1), 15);
  // negative karma never goes below the depth bonus
  assert.equal(scoreSpot(comment({ score: -50 }), 3), 4);
});

test('scoreSpot percentile scoring spreads a layer far apart', () => {
  // Distribution: karma 1..100, one comment each. Percentile^1.25 * 36.
  const distribution = Array.from({ length: 100 }, (_, i) => i + 1);
  assert.equal(scoreSpot(comment({ score: 100 }), 1, distribution), 36);
  assert.equal(scoreSpot(comment({ score: 90 }), 1, distribution), 31);
  assert.equal(scoreSpot(comment({ score: 50 }), 1, distribution), 15);
  assert.equal(scoreSpot(comment({ score: 10 }), 1, distribution), 2);
  assert.equal(siteMaxScore([comment({ score: 5 }), comment({ score: 42 })]), 42);
});

test('theoretical maximum is 275 points', () => {
  let max = 0;
  for (let layer = 1; layer <= 5; layer++) {
    max += scoreSpot(comment({ score: 999, isOP: true }), layer);
  }
  assert.equal(max, 275);
});

test('cluesFor derives 1-2 clues from real metadata only', () => {
  const rich = cluesFor(
    comment({ replyCount: 25, depth: 4, body: 'x'.repeat(400), createdAtUtc: POST_AT + 60 }),
    POST_AT
  );
  assert.equal(rich.length, 2);

  const plain = cluesFor(comment({ body: 'short but long enough body' }), POST_AT);
  assert.equal(plain.length, 2);

  // Deterministic: the same comment always gets the same clues.
  assert.deepEqual(cluesFor(comment({ body: 'short but long enough body' }), POST_AT), plain);
});

test('cluesFor varies across comments instead of repeating one pattern', () => {
  const pairs = new Set<string>();
  for (let i = 0; i < 30; i++) {
    const clues = cluesFor(
      comment({
        id: `t1_variety_${i}`,
        replyCount: (i * 7) % 40,
        depth: i % 5,
        body: 'z'.repeat(20 + ((i * 53) % 900)),
        createdAtUtc: POST_AT + i * 36_000,
      }),
      POST_AT
    );
    pairs.add(clues.join(' | '));
  }
  assert.ok(pairs.size >= 10, `expected varied clue pairs, got ${pairs.size}`);
});

test('cluesFor never yields a blank clue for any comment id', () => {
  // Regression: the phrase picker used a signed shift on the unsigned
  // hash, so ~half of comment ids produced an undefined (empty) clue.
  for (let i = 0; i < 300; i++) {
    const clues = cluesFor(
      comment({ id: `t1_regression_${i}`, body: 'x'.repeat(20 + i), replyCount: i % 40, depth: i % 4 }),
      POST_AT
    );
    assert.ok(clues.length >= 1);
    for (const clue of clues) {
      assert.equal(typeof clue, 'string');
      assert.ok(clue.trim().length > 0, `blank clue for id index ${i}`);
    }
  }
});

test('buildLayout puts an LLM teaser first when one exists', () => {
  const comments = tree();
  const probe = buildLayout('2026-12-02', 't3_p', POST_AT, comments);
  assert.ok(probe);
  const target = probe.layers[0]!.spots[0]!;
  const withTeaser = buildLayout('2026-12-02', 't3_p', POST_AT, comments, {
    [target.commentId]: 'A teaser written from the comment content.',
  });
  assert.ok(withTeaser);
  const spot = withTeaser.layers[0]!.spots.find((s) => s.commentId === target.commentId)!;
  assert.equal(spot.clues[0], 'A teaser written from the comment content.');
  assert.equal(spot.clues.length, 2);
});

test('buildLayout makes 5 layers x 3 spots, deterministic, positions by time not score', () => {
  const comments = tree();
  const a = buildLayout('2026-12-02', 't3_p', POST_AT, comments);
  const b = buildLayout('2026-12-02', 't3_p', POST_AT, comments);
  assert.ok(a);
  assert.deepEqual(a, b);
  assert.equal(a.layers.length, 5);

  const seen = new Set<string>();
  for (const layer of a.layers) {
    assert.equal(layer.spots.length, 3);
    const times = layer.spots.map(
      (spot) => comments.find((c) => c.id === spot.commentId)?.createdAtUtc ?? 0
    );
    assert.deepEqual(times, [...times].sort((x, y) => x - y));
    for (const spot of layer.spots) {
      assert.ok(!seen.has(spot.commentId), 'a comment is used at most once');
      seen.add(spot.commentId);
      assert.ok(spot.clues.length >= 1 && spot.clues.length <= 2);
    }
  }
  assert.equal(seen.size, 15);
});

test('buildLayout prefers the target depth for each layer', () => {
  const comments = tree();
  const layout = buildLayout('2026-12-02', 't3_p', POST_AT, comments);
  assert.ok(layout);
  for (const layer of layout.layers) {
    for (const spot of layer.spots) {
      const found = commentForSpot(layout, comments, layer.layer, spot.position);
      assert.equal(found?.depth, layer.layer - 1);
    }
  }
});

test('buildLayout returns null when the tree is too small', () => {
  assert.equal(buildLayout('2026-12-02', 't3_p', POST_AT, tree().slice(0, 10)), null);
});

test('revealLayer reveals all 3 spots and scores only the chosen one', () => {
  const comments = tree();
  const layout = buildLayout('2026-12-02', 't3_p', POST_AT, comments);
  assert.ok(layout);
  const result = revealLayer(layout, comments, 2, 1);
  assert.ok(result);
  assert.equal(result.revealed.length, 3);
  assert.equal(result.revealed.filter((r) => r.chosen).length, 1);
  const chosenComment = commentForSpot(layout, comments, 2, 1);
  assert.equal(result.points, scoreSpot(chosenComment, 2, siteScoreDistribution(comments)));
  assert.equal(result.grade, gradeFor(chosenComment, result.points));
  assert.equal(revealLayer(layout, comments, 9, 0), null);
});

test('buildPlayResult totals points and builds the emoji grid shallow-to-deep', () => {
  const comments = tree();
  const layout = buildLayout('2026-12-02', 't3_p', POST_AT, comments);
  assert.ok(layout);
  const layers = [1, 2, 3, 4, 5].map((layer) => revealLayer(layout, comments, layer, 0)!);
  const result = buildPlayResult('2026-12-02', 'digger', layers, 123);
  assert.equal(result.totalScore, layers.reduce((sum, l) => sum + l.points, 0));
  assert.equal([...result.grid].length, 5);
  assert.equal(result.grid, layers.map((l) => l.grade).join(''));
});

test('gradeFor grades fossils, gems, and blanks', () => {
  assert.equal(gradeFor(null, 0), '⬛');
  assert.equal(gradeFor(comment({ score: 0 }), 0), '⬛');
  assert.equal(gradeFor(comment({ isOP: true }), 15), '🦴');
  assert.equal(gradeFor(comment({}), 44), '💎');
  assert.equal(gradeFor(comment({}), 20), '✨');
  assert.equal(gradeFor(comment({}), 5), '🪨');
});

test('rankLeaderboard sorts by score, ties by earlier finish', () => {
  const ranked = rankLeaderboard([
    { username: 'late', score: 100, finishedAt: 200 },
    { username: 'early', score: 100, finishedAt: 100 },
    { username: 'best', score: 120, finishedAt: 300 },
    { username: 'low', score: 10, finishedAt: 50 },
  ]);
  assert.deepEqual(
    ranked.map((r) => [r.username, r.rank]),
    [
      ['best', 1],
      ['early', 2],
      ['late', 3],
      ['low', 4],
    ]
  );
});

test('pickRotationId is deterministic and null for an empty list', () => {
  assert.equal(pickRotationId('2026-12-02', []), null);
  const ids = ['t3_a', 't3_b', 't3_c'];
  assert.equal(pickRotationId('2026-12-02', ids), pickRotationId('2026-12-02', ids));
  assert.ok(ids.includes(pickRotationId('2026-12-02', ids)!));
});

test('mock site is clearly marked and fills a full game', () => {
  const site = buildMockSite('2026-12-02');
  assert.equal(site.source, 'mock');
  assert.ok(site.post.id.startsWith('t3_mock_'));
  assert.ok(site.post.title.includes('[MOCK]'));
  const layout = buildLayout(site.date, site.post.id, site.post.createdAtUtc, site.comments);
  assert.ok(layout, 'mock snapshot must be playable end to end');
  assert.equal(cleanComments(site.comments).length, site.comments.length - 2);
});
